/**
 * A member's own data (30 Dec 2026, docs/ACCOUNT_CONTROLS.md).
 *
 *   POST /api/account/summary   what closing the account would remove and keep
 *   POST /api/account/export    everything the member has given us
 *   POST /api/account/close     delete the account
 *
 * Open to every signed-in person, also while waiting for approval or refused.
 * Closing needs a sign-in from the last 10 minutes. Everything is looked up
 * before the first write, so a failed lookup changes nothing, and the profile
 * goes last, so a close that stops halfway can be run again.
 */
import { Router, json, type Request, type Response } from "express";
import { FOUNDING_ADMIN_EMAILS } from "../lib/roles";
import { rateLimiter, type TokenInfo } from "./caller";

export type Rec = { path: string; data: any };
export type Write = { path: string; set?: any; drop?: string[]; remove?: boolean };
export type AccountDb = {
  get: (path: string) => Promise<{ exists: boolean; data: any }>;
  /** Records in one collection where a field equals, or a list field holds, a value. */
  where: (collection: string, field: string, value: string, inList?: boolean) => Promise<Rec[]>;
  /** The same across every collection with this name, wherever it sits. */
  everywhere: (name: string, field: string, value: string, inList?: boolean) => Promise<Rec[]>;
  /** Every record directly inside a collection. */
  inside: (collection: string) => Promise<Rec[]>;
  batch: (writes: Write[]) => Promise<void>;
  now: () => any;
};
export type AccountDeps = {
  verifyToken: (token: string) => Promise<TokenInfo & { auth_time?: number }>;
  account: AccountDb;
  deleteLogin: (uid: string) => Promise<void>;
  syncSearch: ((collection: string, id: string) => Promise<void>) | null;
  sendEmail: ((to: string, subject: string, text: string) => Promise<void>) | null;
};

export const FORMER_UID = "former-member";
const FORMER_NAME = "Former member";
const FRESH_SECONDS = 10 * 60;
const KEEP_DAYS = 180;
class Refused extends Error { constructor(public status: number, message: string) { super(message); } }

const idOf = (path: string) => path.split("/").pop()!;
const parentOf = (path: string) => path.split("/").slice(0, -2).join("/");
const rootOf = (path: string) => path.split("/")[0];
const isTop = (path: string) => path.split("/").length === 2;

/** Every record about one person. Reads only. */
async function gather(db: AccountDb, uid: string) {
  const w = (collection: string, field: string, inList = false) => db.where(collection, field, uid, inList);
  const [user, priv, reactions, blueprint, blueprintPrivate] = await Promise.all(
    [`users/${uid}`, `user_private/${uid}`, `user_reactions/${uid}`, `resumes/${uid}`, `resumes/${uid}/private/details`].map((p) => db.get(p)));
  const [comments, posts, votes, groupLikes] = await Promise.all([
    db.everywhere("comments", "authorUid", uid), db.everywhere("posts", "authorUid", uid),
    db.everywhere("votes", "voterUid", uid), db.everywhere("posts", "likes", uid, true)]);
  const [topics, events, surveys, jobs, groupsMade, groupsRun, memberships, companies, claims] = await Promise.all([
    w("forum_topics", "authorUid"), w("events", "organizerUid"), w("surveys", "authorUid"), w("jobs", "creatorUid"),
    w("groups", "creatorUid"), w("groups", "admins", true), w("group_members", "userUid"), w("companies", "ownerUid"), w("company_claims", "userUid")]);
  const [connections, chats, following, followers, likesGiven, likesGot, blocksMade, blocksGot] = await Promise.all([
    w("connections", "userIds", true), w("chats", "participants", true), w("follows", "followerId"), w("follows", "targetId"),
    w("likes", "likerId"), w("likes", "targetId"), w("blocks", "blockerUid"), w("blocks", "blockedUid")]);
  const [endorsed, endorsements, recommended, recommendations, products, reminders, attending, applications, applicants, viewed, viewers, alerts, reports, reported] = await Promise.all([
    w("endorsements", "endorserUid"), w("endorsements", "targetUid"), w("recommendations", "recommenderUid"), w("recommendations", "targetUid"),
    w("product_recommendations", "userUid"), w("event_reminders", "userUid"), w("event_attendees", "userUid"),
    w("job_matches", "userUid"), w("job_matches", "companyOwnerUid"), w("profile_views", "viewerUid"), w("profile_views", "viewedUid"),
    w("notifications", "recipientUid"), w("reports", "reporterUid"), w("reports", "targetUid")]);
  return {
    user, priv, reactions, blueprint, blueprintPrivate, comments, posts, votes, groupLikes, topics, events, surveys, jobs, groupsMade, groupsRun,
    memberships, companies, claims, connections, chats, following, followers, likesGiven, likesGot, blocksMade, blocksGot, endorsed, endorsements,
    recommended, recommendations, products, reminders, attending, applications, applicants, viewed, viewers, alerts, reports, reported,
  };
}
type Found = Awaited<ReturnType<typeof gather>>;

/** Posts made for a company stay on its page, without the person's name. */
const ownPosts = (f: Found) => f.posts.filter((p) => !p.data.companyId);
const companyPosts = (f: Found) => f.posts.filter((p) => !!p.data.companyId);

/** The writes that close an account: other people's records first, the profile last. */
async function closing(db: AccountDb, uid: string, f: Found): Promise<{ writes: Write[]; last: Write[]; search: [string, string][] }> {
  const remove = new Set<string>(), sets = new Map<string, any>(), drops = new Map<string, Set<string>>();
  const set = (path: string, data: any) => sets.set(path, { ...sets.get(path), ...data });
  const drop = (path: string, ...keys: string[]) => drops.set(path, new Set([...(drops.get(path) || []), ...keys]));
  const search: [string, string][] = [];
  const names = new Set([f.user.data.displayName, f.blueprint.data?.fullName].filter(Boolean));

  // Kept, without the person: what a company or a discussion still needs.
  const anonymise = (r: Rec, uidField: string) => {
    set(r.path, { [uidField]: FORMER_UID });
    for (const k of ["authorName", "organizerName", "creatorName"])
      if (k in r.data && r.data[k] !== r.data.companyName) set(r.path, { [k]: FORMER_NAME });
    const personal = ["authorEmail", "creatorEmail", "organizerEmail", "organizerPhoto", ...(r.data.companyId ? [] : ["authorPhoto", "authorJobTitle"])];
    const there = personal.filter((k) => k in r.data);
    if (there.length) drop(r.path, ...there);
    if (isTop(r.path)) search.push([rootOf(r.path), idOf(r.path)]);
  };
  companyPosts(f).forEach((r) => anonymise(r, "authorUid"));
  f.topics.forEach((r) => anonymise(r, "authorUid"));
  f.surveys.forEach((r) => anonymise(r, "authorUid"));
  f.events.forEach((r) => anonymise(r, "organizerUid"));
  f.groupsMade.forEach((r) => anonymise(r, "creatorUid"));
  f.jobs.forEach((r) => { anonymise(r, "creatorUid"); set(r.path, { status: "closed", updatedAt: db.now() }); });
  f.groupsRun.forEach((r) => set(r.path, { admins: (r.data.admins || []).filter((a: string) => a !== uid) }));
  f.groupLikes.forEach((r) => set(r.path, { likes: (r.data.likes || []).filter((a: string) => a !== uid) }));
  f.applicants.forEach((r) => set(r.path, { companyOwnerUid: FORMER_UID }));
  f.reports.forEach((r) => { set(r.path, { reporterUid: FORMER_UID }); if ("reporterName" in r.data) drop(r.path, "reporterName"); });
  f.reported.forEach((r) => { set(r.path, { targetUid: FORMER_UID, ...(r.data.targetPath === `users/${uid}` ? { targetPath: "", targetId: "" } : {}) }); const k = ["targetName", "targetText"].filter((x) => x in r.data); if (k.length) drop(r.path, ...k); });
  f.companies.forEach((r) => set(r.path, { ownerUid: "", isClaimed: false, ownerSource: null, assignedBy: null, assignedAt: null, updatedAt: db.now() }));

  // Removed.
  const all = (list: Rec[]) => list.forEach((r) => remove.add(r.path));
  [f.comments, f.votes, f.claims, f.memberships, f.connections, f.following, f.followers, f.likesGiven, f.likesGot, f.blocksMade, f.blocksGot, f.endorsed,
    f.endorsements, f.recommended, f.recommendations, f.products, f.reminders, f.attending, f.applications, f.viewed, f.viewers, f.alerts].forEach(all);
  for (const p of ownPosts(f)) {
    remove.add(p.path);
    all(await db.inside(`${p.path}/comments`));
    if (isTop(p.path)) search.push(["posts", idOf(p.path)]);
  }
  // Alerts that told other people about this person, by the ids actionsApi.ts gives them.
  f.comments.forEach((c) => remove.add(`notifications/comment_${idOf(c.path)}`));
  f.connections.forEach((c) => { remove.add(`notifications/connect_${idOf(c.path)}`); remove.add(`notifications/accepted_${idOf(c.path)}`); });
  f.applications.forEach((c) => remove.add(`notifications/applied_${idOf(c.path)}`));
  Object.keys(f.reactions.data?.items || {}).filter((k) => k.startsWith("posts_")).forEach((k) => remove.add(`notifications/reaction_${k.slice(6)}_${uid}`));

  // Totals beside what was removed, and comments that quote this person.
  const minus = async (path: string, field: string, n: number) => {
    const d = await db.get(path);
    if (d.exists) set(path, { [field]: Math.max(0, (Number(d.data[field]) || 0) - n) });
  };
  const perParent = new Map<string, Rec[]>();
  for (const c of f.comments) { const p = parentOf(c.path); if (!remove.has(p)) perParent.set(p, [...(perParent.get(p) || []), c]); }
  for (const [parent, mine] of perParent) {
    await minus(parent, rootOf(parent) === "forum_topics" ? "replyCount" : "commentsCount", mine.length);
    const said = new Set(mine.map((c) => c.data.content));
    for (const c of await db.inside(`${parent}/comments`))
      if (!remove.has(c.path) && c.data.quote && said.has(c.data.quote.content) && names.has(c.data.quote.authorName)) drop(c.path, "quote");
  }
  for (const m of f.memberships) if (m.data.role !== "pending" && m.data.status !== "pending" && m.data.groupId) await minus(`groups/${m.data.groupId}`, "memberCount", 1);

  const writes: Write[] = [
    ...[...sets].filter(([p]) => !remove.has(p)).map(([path, s]) => ({ path, set: s })),
    ...[...drops].filter(([p]) => !remove.has(p)).map(([path, k]) => ({ path, drop: [...k] })),
    ...[...remove].map((path) => ({ path, remove: true })),
  ];
  const last = [`resumes/${uid}/private/details`, `resumes/${uid}`, `user_reactions/${uid}`, `user_private/${uid}`, `users/${uid}`].map((path) => ({ path, remove: true }));
  return { writes, last, search };
}

/** Dates as text, so the browser can put them in a spreadsheet. */
function plain(v: any): any {
  if (v && typeof v.toDate === "function") return v.toDate().toISOString();
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  return v;
}
/** Notes by our team, and who handled something, are not the member's data. */
const OURS = ["adminNote", "adminUid", "score", "resolvedBy", "note", "assignedBy", "checkedByServer", "decidedBy", "targetUid", "targetName", "targetText", "warned", "late"];
const rows = (list: Rec[]) => list.map((r) => plain(Object.fromEntries(Object.entries(r.data).filter(([k]) => !OURS.includes(k)))));

export function createAccountRouter(deps: AccountDeps): Router {
  const db = deps.account, router = Router();
  router.use(json({ limit: "5kb" }));
  const busy = rateLimiter(20);

  const route = (path: string, fn: (me: TokenInfo & { auth_time?: number }) => Promise<any>) =>
    router.post(path, async (req: Request, res: Response) => {
      res.set("Cache-Control", "no-store");
      try {
        let me: TokenInfo & { auth_time?: number };
        try { me = await deps.verifyToken((req.headers.authorization || "").replace(/^Bearer\s+/i, "")); } catch { throw new Refused(401, "Sign in first."); }
        if (busy(me.uid)) throw new Refused(429, "Too many requests. Try again in a minute.");
        res.json(await fn(me));
      } catch (e: any) {
        if (e instanceof Refused) return res.status(e.status).json({ error: e.message });
        console.error(`Account ${path}:`, e?.message || e);
        // 9 is FAILED_PRECONDITION: the lookups in firestore.indexes.json are not deployed.
        if (e?.code === 9) return res.status(503).json({ error: "This isn't switched on yet. Nothing was changed. Contact the Tankonomics team." });
        res.status(502).json({ error: "That did not work. Try again in a moment." });
      }
    });

  const isAdmin = async (me: TokenInfo) =>
    (await db.get(`admins/${me.uid}`)).exists || (me.email_verified === true && FOUNDING_ADMIN_EMAILS.includes(String(me.email || "").toLowerCase()));

  route("/summary", async (me) => {
    const f = await gather(db, me.uid);
    return {
      admin: await isAdmin(me),
      posts: ownPosts(f).length, comments: f.comments.length, connections: f.connections.length, applications: f.applications.length,
      blueprint: f.blueprint.exists, jobs: f.jobs.filter((j) => j.data.status !== "closed").length, chats: f.chats.length,
      companies: f.companies.map((c) => String(c.data.name || "your company")),
      companyItems: companyPosts(f).length + f.topics.length + f.events.length + f.surveys.length,
      // Pictures that stay in use after the account is gone.
      keepImages: [...companyPosts(f), ...f.topics, ...f.events, ...f.surveys, ...f.groupsMade]
        .flatMap((r) => ["image", "imageUrl", "logoUrl", "iconUrl", "coverUrl", "authorPhoto", "companyLogo"].map((k) => r.data[k])).filter((u) => typeof u === "string" && u.startsWith("https://")),
    };
  });

  route("/export", async (me) => {
    const f = await gather(db, me.uid);
    const sent = (await Promise.all(f.chats.map(async (c) => (await db.inside(`${c.path}/messages`)).filter((m) => m.data.senderId === me.uid)))).flat();
    const one = (d: { exists: boolean; data: any }) => (d.exists ? rows([{ path: "", data: d.data }]) : []);
    return {
      sheets: {
        Profile: one(f.user), Private: one(f.priv), Blueprint: one(f.blueprint), "Blueprint private": one(f.blueprintPrivate),
        Posts: rows(f.posts), Comments: rows(f.comments), "Messages sent": rows(sent), "Forum topics": rows(f.topics),
        Reactions: Object.entries(f.reactions.data?.items || {}).map(([item, reaction]) => ({ item, reaction })),
        Connections: rows(f.connections), Following: rows(f.following), Followers: rows(f.followers), Likes: rows(f.likesGiven), Blocked: rows(f.blocksMade),
        Groups: rows(f.memberships), "Survey answers": rows(f.votes), "Events attending": rows(f.attending), "Event reminders": rows(f.reminders),
        Applications: rows(f.applications), "Jobs posted": rows(f.jobs), "Events posted": rows(f.events), "Surveys posted": rows(f.surveys),
        "Endorsements given": rows(f.endorsed), "Endorsements received": rows(f.endorsements),
        "Recommendations given": rows(f.recommended), "Recommendations received": rows(f.recommendations), "Product recommendations": rows(f.products),
        "Profiles viewed": rows(f.viewed), "Profile viewers": rows(f.viewers), Alerts: rows(f.alerts), "Reports made": rows(f.reports), "Company claims": rows(f.claims),
      },
    };
  });

  route("/close", async (me) => {
    if (await isAdmin(me)) throw new Refused(403, "Administrators can't delete their own account. Ask another administrator to remove your admin role first.");
    if (!me.auth_time || Date.now() / 1000 - me.auth_time > FRESH_SECONDS) throw new Refused(401, "Sign in again, then delete the account.");
    const f = await gather(db, me.uid);
    const { writes, last, search } = await closing(db, me.uid, f);
    // Indian rules ask for the sign-up details to be kept for 180 days. Only
    // admins can read them, and the database deletes them on keepUntil.
    const kept = (await db.get(`closed_accounts/${me.uid}`)).data || {};
    await db.batch([{ path: `closed_accounts/${me.uid}`, set: {
      name: f.user.data.displayName || kept.name || "", email: me.email || kept.email || "", joinedAt: f.user.data.createdAt || kept.joinedAt || null,
      closedAt: db.now(), keepUntil: new Date(Date.now() + KEEP_DAYS * 86_400_000),
    } }]);
    for (let i = 0; i < writes.length; i += 400) await db.batch(writes.slice(i, i + 400));
    await db.batch(last);
    // From here the data is gone. The rest can fail without bringing any back.
    if (deps.syncSearch) for (const [c, id] of search) await deps.syncSearch(c, id).catch((e) => console.error("Search not updated:", c, id, e?.message || e));
    let loginDeleted = true;
    try { await deps.deleteLogin(me.uid); } catch (e: any) { loginDeleted = e?.code === "auth/user-not-found"; if (!loginDeleted) console.error("Sign-in not deleted by the server:", e?.message || e); }
    if (deps.sendEmail && me.email) await deps.sendEmail(me.email, "Your Tankonomics account has been deleted",
      "Your Tankonomics account and profile have been deleted, as you asked.\n\nIf you didn't ask for this, contact the Tankonomics team.").catch((e) => console.error("Email not sent:", e?.message || e));
    return { closed: true, loginDeleted };
  });

  return router;
}
