/**
 * Actions the browser may not do itself (26 Dec 2026, docs/SECURITY_FIXES.md).
 *
 *   POST /api/actions/notify    tell a member about something that happened
 *   POST /api/actions/vote      answer a survey once
 *   POST /api/actions/claim     claim a company page
 *   POST /api/actions/tip       AI help with a draft post
 *   POST /api/actions/preview   admin: title and picture of a news link
 *   POST /api/actions/circle    feed posts from the caller's own connections
 *   POST /api/actions/testEmail admin: send a test email to yourself
 *   POST /api/actions/upgrade   admin: move old private data, once
 *
 * The browser sends only ids. The server reads the records itself, so nobody
 * can choose another person's recipient, wording, vote count or email match.
 */
import { Router, json, type Request, type Response } from "express";
import { FOUNDING_ADMIN_EMAILS } from "../lib/roles";
import { approvedCaller, rateLimiter, type Caller, type CallerDeps } from "./caller";

/** The part of the Firestore Admin SDK used here; tests supply their own. */
export type Db = {
  get: (path: string) => Promise<{ exists: boolean; data: any }>;
  set: (path: string, data: any, merge?: boolean) => Promise<void>;
  add: (collection: string, data: any) => Promise<string>;
  /** Documents where every field equals its value. */
  find: (collection: string, equals: Record<string, any>, max: number) => Promise<{ id: string; data: any }[]>;
  /** One page of a whole collection, in id order. */
  page: (collection: string, afterId: string | null, size: number) => Promise<{ id: string; data: any }[]>;
  /** The uids a person is connected to. */
  connectedTo: (uid: string) => Promise<string[]>;
  /** Newest connections-only posts by any of these people; `at` is milliseconds. */
  postsBy: (uids: string[], max: number) => Promise<{ id: string; at: number; data: any }[]>;
  /** Reads then writes that succeed or fail together. */
  transaction: <T>(fn: (t: { get: Db["get"]; set: (path: string, data: any, merge?: boolean) => void }) => Promise<T>) => Promise<T>;
  /** Several writes at once; `drop` removes fields, `remove` deletes the document. */
  batch: (writes: { path: string; set?: any; drop?: string[]; remove?: boolean }[]) => Promise<void>;
  now: () => any;
};
export type ActionDeps = CallerDeps & {
  db: Db;
  sendEmail: ((to: string, subject: string, text: string) => Promise<void>) | null;
  mailFrom?: string;
  writeTip: ((draft: string) => Promise<string>) | null;
  preview: (url: string) => Promise<any>;
};

const ID = /^[A-Za-z0-9_-]{1,200}$/;
const TIPS_A_MONTH = 10;
const short = (v: any, n: number) => { const s = String(v || "").replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
class Refused extends Error { constructor(public status: number, message: string) { super(message); } }

/** True, false, or null when the company has no website to compare with. */
export function emailMatchesWebsite(email: string, website: string): boolean | null {
  if (!String(website || "").trim()) return null;
  try {
    const host = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`).hostname.toLowerCase().replace(/^www\./, "");
    const domain = email.toLowerCase().split("@")[1] || "";
    return !!domain && domain === host;
  } catch { return null; }
}

type Alert = { id: string; to: string; title: string; message: string; type: string; link: string; metadata?: any; email?: boolean };

export function createActionsRouter(deps: ActionDeps): Router {
  const { db } = deps;
  const router = Router();
  router.use(json({ limit: "20kb" }));
  const busy = rateLimiter(60);
  const busyTips = rateLimiter(5);

  const need = (v: any) => { const s = String(v || ""); if (!ID.test(s)) throw new Refused(400, "Unknown record."); return s; };
  const read = async (path: string) => { const d = await db.get(path); if (!d.exists) throw new Refused(404, "That record no longer exists."); return d.data; };

  const route = (path: string, fn: (me: Caller, body: any) => Promise<any>, adminOnly = false) =>
    router.post(path, async (req: Request, res: Response) => {
      try {
        const me = await approvedCaller(deps, req, res);
        if (!me) return;
        if (adminOnly && !me.admin) throw new Refused(403, "Admins only.");
        if (!me.admin && busy(me.uid)) throw new Refused(429, "Too many requests. Try again in a minute.");
        res.json(await fn(me, req.body || {}));
      } catch (e: any) {
        if (e instanceof Refused) return res.status(e.status).json({ error: e.message });
        console.error(`Actions ${path}:`, e?.message || e);
        if (!res.headersSent) res.status(502).json({ error: "That did not work. Try again in a moment." });
      }
    });

  /** What each event says, and to whom, worked out from the saved records. */
  const alertFor = async (me: Caller, b: any): Promise<Alert> => {
    switch (b.event) {
      case "comment": {
        const post = need(b.postId), comment = need(b.commentId);
        const [p, c] = [await read(`posts/${post}`), await read(`posts/${post}/comments/${comment}`)];
        if (c.authorUid !== me.uid) throw new Refused(403, "Not your comment.");
        return { id: `comment_${comment}`, to: p.authorUid, title: "New comment", message: `${me.name} commented on your post: “${short(p.content, 40)}”`, type: "comment", link: `/post/${post}`, email: true };
      }
      case "reaction": {
        const post = need(b.postId), p = await read(`posts/${post}`);
        return { id: `reaction_${post}_${me.uid}`, to: p.authorUid, title: "New reaction", message: `${me.name} reacted to your post: “${short(p.content, 40)}”`, type: "reaction", link: `/post/${post}` };
      }
      case "connection": {
        const id = need(b.connectionId), c = await read(`connections/${id}`);
        const other = (c.userIds || []).find((u: string) => u !== me.uid);
        if (!(c.userIds || []).includes(me.uid) || !other) throw new Refused(403, "Not your connection.");
        if (c.status === "pending" && c.requesterId === me.uid)
          return { id: `connect_${id}`, to: other, title: "New connection request", message: `${me.name} wants to connect.`, type: "connection", link: `/profile/${me.uid}`, metadata: { connectionId: id } };
        if (c.status === "accepted" && c.requesterId === other)
          return { id: `accepted_${id}`, to: other, title: "Connection accepted", message: `${me.name} accepted your request.`, type: "connection", link: `/profile/${me.uid}` };
        throw new Refused(409, "Nothing to tell.");
      }
      case "application": {
        const id = need(b.matchId), m = await read(`job_matches/${id}`);
        if (m.userUid !== me.uid || m.status !== "applied") throw new Refused(403, "Not your application.");
        const job = await read(`jobs/${need(m.jobId)}`);
        return { id: `applied_${id}`, to: job.creatorUid, title: "New job applicant", message: `Someone applied for “${short(job.title, 100)}”.`, type: "job_application", link: "/jobs", email: true };
      }
      case "match": {
        if (!me.admin) throw new Refused(403, "Admins only.");
        const id = need(b.matchId), m = await read(`job_matches/${id}`);
        return { id: `match_${id}`, to: m.userUid, title: "New job match for you", message: `You've been matched with “${short(m.jobTitle, 100)}” at ${short(m.companyName, 100)}.`, type: "match_alert", link: "/jobs" };
      }
      case "claim": {
        if (!me.admin) throw new Refused(403, "Admins only.");
        const id = need(b.claimId), c = await read(`company_claims/${id}`);
        if (!["approved", "rejected"].includes(c.status)) throw new Refused(409, "Nothing to tell.");
        const company = await db.get(`companies/${need(c.companyId)}`);
        const name = short(company.data?.name || "the company", 120), yes = c.status === "approved";
        return { id: `claim_${id}`, to: c.userUid, title: yes ? "Company page claim approved" : "Company page claim not approved",
          message: yes ? `You now manage the ${name} page.` : `Your claim for ${name} was not approved. Contact the Tankonomics team if you think that's a mistake.`,
          type: "claim", link: `/business/${c.companyId}`, email: true };
      }
      default: throw new Refused(400, "Unknown event.");
    }
  };

  route("/notify", async (me, b) => {
    const a = await alertFor(me, b);
    if (!a.to || a.to === me.uid) return { sent: false };
    const [mine, theirs, before] = await Promise.all([db.get(`blocks/${a.to}_${me.uid}`), db.get(`blocks/${me.uid}_${a.to}`), db.get(`notifications/${a.id}`)]);
    if (mine.exists || theirs.exists || before.exists) return { sent: false };
    await db.set(`notifications/${a.id}`, {
      recipientUid: a.to, title: a.title, message: a.message, type: a.type, link: a.link,
      ...(a.metadata ? { metadata: a.metadata } : {}), read: false, createdAt: db.now(),
    });
    if (a.email && deps.sendEmail) {
      const to = (await db.get(`user_private/${a.to}`)).data?.email;
      // The alert is already saved, so a failed email is only logged.
      if (to) await deps.sendEmail(to, a.title, `${a.message}\n\nOpen Tankonomics to see it.`).catch((e) => console.error("Email not sent:", e?.message || e));
    }
    return { sent: true };
  });

  /**
   * Posts kept to the author's connections. Worked out from the live connection
   * list on every call, so ending a connection hides the posts at once.
   */
  route("/circle", async (me, b) => {
    const size = Math.min(Math.max(Number(b.size) || 20, 1), 200);
    const friends = await db.connectedTo(me.uid);
    const posts = await db.postsBy([...new Set([me.uid, ...friends])], size + 1);
    return {
      posts: posts.slice(0, size).map((p) => ({ ...p.data, id: p.id, createdAt: null, updatedAt: null, at: p.at })),
      hasMore: posts.length > size, connections: friends.length,
    };
  });

  route("/testEmail", async (me) => {
    if (!deps.sendEmail) throw new Refused(503, "Email is not switched on: RESEND_API_KEY is missing.");
    if (!me.email) throw new Refused(400, "Your account has no email address.");
    try { await deps.sendEmail(me.email, "Tankonomics test email", "Email from Tankonomics is working."); }
    catch (e: any) { throw new Refused(422, `Resend refused it: ${short(e?.message, 300)}`); }
    return { to: me.email, from: deps.mailFrom || "", testSender: /@resend\.dev/i.test(deps.mailFrom || "") };
  }, true);

  route("/vote", async (me, b) => {
    const id = need(b.surveyId), choice = b.optionIndex;
    return db.transaction(async (t) => {
      const survey = await t.get(`surveys/${id}`), vote = await t.get(`surveys/${id}/votes/${me.uid}`);
      if (!survey.exists) throw new Refused(404, "That survey no longer exists.");
      if (vote.exists) return { already: true, optionIndex: vote.data.optionIndex };
      const options = Array.isArray(survey.data.options) ? survey.data.options : [];
      if (!Number.isInteger(choice) || choice < 0 || choice >= options.length) throw new Refused(400, "Unknown answer.");
      t.set(`surveys/${id}/votes/${me.uid}`, { optionIndex: choice, voterUid: me.uid, createdAt: db.now() });
      t.set(`surveys/${id}`, {
        options: options.map((o: any, i: number) => (i === choice ? { ...o, votes: (Number(o.votes) || 0) + 1 } : o)),
        totalVotes: (Number(survey.data.totalVotes) || 0) + 1, updatedAt: db.now(),
      }, true);
      return { already: false, optionIndex: choice };
    });
  });

  route("/claim", async (me, b) => {
    const companyId = need(b.companyId), justification = String(b.justification || "").trim().slice(0, 2000);
    if (!justification) throw new Refused(400, "Tell us your role and how you can show it.");
    if (!me.emailVerified) throw new Refused(403, "Confirm your email address first, then claim the page.");
    const company = await read(`companies/${companyId}`);
    if (company.ownerUid === me.uid) throw new Refused(409, "You already manage this page.");
    const mine = await db.find("company_claims", { userUid: me.uid, companyId }, 20);
    if (mine.some((c) => c.data.status === "pending")) throw new Refused(409, "Your claim is already waiting for review.");
    const id = await db.add("company_claims", {
      companyId, userUid: me.uid, userName: me.name, userEmail: me.email, justification,
      emailDomainMatches: emailMatchesWebsite(me.email, company.website), checkedByServer: true,
      status: "pending", createdAt: db.now(),
    });
    return { id };
  });

  route("/tip", async (me, b) => {
    const draft = String(b.draft || "").trim().slice(0, 5000);
    if (!draft) throw new Refused(400, "Write a draft first.");
    if (!me.admin && !me.pro && !me.company) throw new Refused(403, "Technical Insight is for premium members and people linked to a company.");
    if (!deps.writeTip) throw new Refused(503, "Technical Insight is not switched on yet.");
    if (busyTips(me.uid)) throw new Refused(429, "Too many requests. Try again in a minute.");
    const month = new Date().toISOString().slice(0, 7), path = `user_private/${me.uid}`;
    // Counted before the call, so several clicks at once can't pass the limit.
    await db.transaction(async (t) => {
      const u = (await t.get(path)).data?.aiUsage, used = u?.month === month ? Number(u.count) || 0 : 0;
      if (!me.admin && used >= TIPS_A_MONTH) throw new Refused(429, `You've used all ${TIPS_A_MONTH} insights this month.`);
      t.set(path, { aiUsage: { month, count: used + 1 } }, true);
    });
    return { text: (await deps.writeTip(draft)).trim() };
  });

  route("/preview", async (_me, b) => {
    try { return await deps.preview(String(b.url || "")); }
    catch (e: any) { throw new Refused(422, `Could not read that page. ${short(e?.message, 160)}`); }
  }, true);

  /** Safe to run again: records already moved are left alone. */
  route("/upgrade", async () => {
    const each = async (collection: string, fn: (d: { id: string; data: any }) => Promise<any[]> | any[]) => {
      let after: string | null = null, n = 0;
      for (;;) {
        const docs = await db.page(collection, after, 200);
        const writes: any[] = [];
        for (const d of docs) { const w = await fn(d); if (w.length) { n++; writes.push(...w); } }
        for (let i = 0; i < writes.length; i += 400) await db.batch(writes.slice(i, i + 400));
        if (docs.length < 200) return n;
        after = docs[docs.length - 1].id;
      }
    };
    const OLD = ["email", "savedJobs", "aiUsage"];
    const profiles = await each("users", async ({ id, data }) => {
      const drop = OLD.filter((k) => k in data);
      // A confirmation that belongs to a company the person has since left.
      const stale = data.isVerifiedByCompany === true && data.verifiedByCompanyId && data.verifiedByCompanyId !== data.companyId;
      if (stale) drop.push("isVerifiedByCompany", "verifiedByCompanyId", "verifiedByCompanyName", "verifiedAt", "verifiedByUid");
      if (!drop.length) return [];
      const kept = (await db.get(`user_private/${id}`)).data || {};
      const moved = Object.fromEntries(OLD.filter((k) => k in data && !(k in kept)).map((k) => [k, data[k]]));
      return [...(Object.keys(moved).length ? [{ path: `user_private/${id}`, set: moved }] : []), { path: `users/${id}`, drop }];
    });
    const strip = (collection: string, field: string) => each(collection, ({ id, data }) => (field in data ? [{ path: `${collection}/${id}`, drop: [field] }] : []));
    // Older posts have no audience. Admins' and premium companies' posts stay
    // open to everyone; the rest go to the author's connections.
    const known = new Map<string, Promise<boolean>>();
    const once = (key: string, fn: () => Promise<boolean>) => known.get(key) || (known.set(key, fn()), known.get(key)!);
    const posts = await each("posts", async ({ id, data }) => {
      const path = `posts/${id}`, writes: any[] = [];
      if ("authorEmail" in data) writes.push({ path, drop: ["authorEmail"] });
      if (!["everyone", "connections"].includes(data.audience)) {
        const open = (!!data.authorUid && await once(`a:${data.authorUid}`, async () =>
            (await db.get(`admins/${data.authorUid}`)).exists ||
            FOUNDING_ADMIN_EMAILS.includes(String((await db.get(`user_private/${data.authorUid}`)).data?.email || "").toLowerCase()))) ||
          (!!data.companyId && await once(`c:${data.companyId}`, async () => {
            const c = (await db.get(`companies/${data.companyId}`)).data; return c?.status === "approved" && c?.plan === "premium"; }));
        writes.push({ path, set: { audience: open ? "everyone" : "connections" } });
      }
      return writes;
    });
    const jobs = await strip("jobs", "creatorEmail");
    const connections = await each("connections", async ({ id, data }) => {
      const uids = [...(data.userIds || [])].sort(), target = uids.join("_");
      if (uids.length !== 2 || id === target) return [];
      const there = await db.get(`connections/${target}`);
      const keep = !there.exists || (there.data.status !== "accepted" && data.status === "accepted");
      return [...(keep ? [{ path: `connections/${target}`, set: { ...data, userIds: uids } }] : []), { path: `connections/${id}`, remove: true }];
    });
    return { profiles, posts, jobs, connections };
  }, true);

  return router;
}
