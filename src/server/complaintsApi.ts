/**
 * Complaints and removals (30 Dec 2026, docs/COMPLAINTS.md).
 *
 *   POST /api/complaints/report   a member reports something
 *   POST /api/complaints/log      admin: a complaint that came by email or phone
 *   POST /api/complaints/decide   admin: keep it, remove it, suspend the member, or settle it
 *   POST /api/complaints/remove   admin or group admin: remove content without a complaint
 *   POST /api/complaints/restore  admin: put removed content back
 *   GET  /api/complaints/tick     warn administrators about deadlines; safe for anyone to call
 *
 * The time limits come from the Indian IT Rules as amended in February 2026.
 * Removed content is copied to removed_content before it is deleted. The
 * database deletes the copy on keepUntil, 180 days later.
 */
import { Router, json, type Request, type Response } from "express";
import { FOUNDING_ADMIN_EMAILS } from "../lib/roles";
import { COMPLAINT_KINDS, DEFAULT_KIND, dueText, millis, type ComplaintKind } from "../lib/complaints";
import type { AccountDb, Rec, Write } from "./accountApi";
import { approvedCaller, rateLimiter, type Caller, type CallerDeps } from "./caller";

export type HiddenImage = { from: string; to: string; token: string };
export type ComplaintDeps = CallerDeps & {
  account: AccountDb;
  db: { add: (collection: string, data: any) => Promise<string>; transaction: <T>(fn: (t: { get: AccountDb["get"]; set: (path: string, data: any, merge?: boolean) => void }) => Promise<T>) => Promise<T> };
  sendEmail: ((to: string, subject: string, text: string) => Promise<void>) | null;
  syncSearch: ((collection: string, id: string) => Promise<void>) | null;
  /** Take an uploaded picture off its public address, or put it back. */
  images: { hide: (url: string, id: string) => Promise<HiddenImage | null>; show: (h: HiddenImage) => Promise<void>; clean: () => Promise<void> };
};

const KEEP_MS = 180 * 86_400_000;
const NAMES: Record<string, string> = { post: "post", comment: "comment", topic: "forum topic", profile: "profile", news: "news item", job: "job", event: "event", survey: "survey", company: "company page", group: "group" };
/** Things that can be removed here. Company pages, groups and news have their own Admin tools. */
const REMOVABLE = ["post", "comment", "topic", "job", "event", "survey"];
class Refused extends Error { constructor(public status: number, message: string) { super(message); } }

const TYPES: [RegExp, string][] = [
  [/^posts\/[\w-]+$/, "post"], [/^groups\/[\w-]+\/posts\/[\w-]+$/, "post"], [/^forum_topics\/[\w-]+$/, "topic"],
  [/^(posts|news|forum_topics)\/[\w-]+\/comments\/[\w-]+$/, "comment"], [/^groups\/[\w-]+\/posts\/[\w-]+\/comments\/[\w-]+$/, "comment"],
  [/^users\/[\w-]+$/, "profile"], [/^news\/[\w-]+$/, "news"], [/^jobs\/[\w-]+$/, "job"], [/^events\/[\w-]+$/, "event"], [/^surveys\/[\w-]+$/, "survey"],
  [/^companies\/[\w-]+$/, "company"], [/^groups\/[\w-]+$/, "group"],
];
export const typeOf = (path: string) => (path.length < 600 && TYPES.find(([r]) => r.test(path))?.[1]) || "";

/** The record behind a Tankonomics address, or "" when it isn't one. */
export function pathFromLink(link: string): string {
  let p: string;
  try { p = new URL(link, "https://x.test").pathname.replace(/\/$/, ""); } catch { return ""; }
  const m = p.match(/^\/(post|forums|news|profile|business|events)\/([\w-]+)$/), g = p.match(/^\/groups\/([\w-]+)(?:\/posts\/([\w-]+))?$/);
  if (g) return g[2] ? `groups/${g[1]}/posts/${g[2]}` : `groups/${g[1]}`;
  return m ? `${({ post: "posts", forums: "forum_topics", news: "news", profile: "users", business: "companies", events: "events" } as any)[m[1]]}/${m[2]}` : "";
}

const idOf = (path: string) => path.split("/").pop()!;
const parentOf = (path: string) => path.split("/").slice(0, -2).join("/");
const short = (v: any, n: number) => { const s = String(v || "").replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const authorOf = (path: string, d: any) => String(d.authorUid || d.creatorUid || d.organizerUid || (path.startsWith("users/") ? idOf(path) : "") || "");
const nameOf = (d: any) => String(d.authorName || d.displayName || d.companyName || d.name || "");
const textOf = (d: any) => short(d.title || d.question || d.content || d.bio || d.name || d.displayName, 300);

export function createComplaintsRouter(deps: ComplaintDeps): Router {
  const { account, db } = deps, router = Router();
  router.use(json({ limit: "20kb" }));
  const busy = rateLimiter(10);

  const route = (path: string, fn: (me: Caller, body: any) => Promise<any>, adminOnly = true) =>
    router.post(path, async (req: Request, res: Response) => {
      try {
        const me = await approvedCaller(deps, req, res);
        if (!me) return;
        if (adminOnly && !me.admin) throw new Refused(403, "Admins only.");
        if (!me.admin && busy(me.uid)) throw new Refused(429, "Too many requests. Try again in a minute.");
        res.json(await fn(me, req.body || {}));
      } catch (e: any) {
        if (e instanceof Refused) return res.status(e.status).json({ error: e.message });
        console.error(`Complaints ${path}:`, e?.message || e);
        if (!res.headersSent) res.status(502).json({ error: "That did not work. Try again in a moment." });
      }
    });

  const mail = async (to: string, subject: string, text: string) => {
    if (to && deps.sendEmail) await deps.sendEmail(to, subject, text).catch((e) => console.error("Email not sent:", e?.message || e));
  };
  const emailOf = async (uid: string) => String((await account.get(`user_private/${uid}`)).data?.email || "");
  const alert = async (id: string, to: string, title: string, message: string, link: string, email = true) => {
    // Set, not added, so running it again can't send a second alert.
    await account.batch([{ path: `notifications/${id}`, set: { recipientUid: to, title, message, type: "complaint", link, read: false, createdAt: account.now() } }]);
    if (email) await mail(await emailOf(to), title, `${message}\n\nOpen Tankonomics to see it.`);
  };
  const alertAdmins = async (id: string, title: string, message: string, email: boolean) => {
    for (const a of await account.inside("admins")) await alert(`${id}_${idOf(a.path)}`, idOf(a.path), title, message, "/admin?tab=moderation", email);
  };

  const kindOf = (v: any): ComplaintKind => { if (!(v in COMPLAINT_KINDS)) throw new Refused(400, "Say what the problem is."); return v; };
  const words = (v: any, what: string) => { const s = String(v || "").trim().slice(0, 2000); if (!s) throw new Refused(400, what); return s; };
  const reference = () => `C-${Array.from({ length: 6 }, () => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 31)]).join("")}`;

  /** What was reported, as it stood, so the complaint still makes sense after the content is gone. */
  const target = async (path: string) => {
    const d = await account.get(path);
    if (!d.exists) throw new Refused(404, "That has already been removed.");
    return { targetPath: path, targetId: idOf(path), targetType: typeOf(path), targetUid: authorOf(path, d.data), targetName: short(nameOf(d.data), 200), targetText: textOf(d.data) };
  };
  const open = async (kind: ComplaintKind, received: number, more: any) => {
    const due = received + COMPLAINT_KINDS[kind].hours * 3_600_000, ref = reference();
    const id = await db.add("reports", { ...more, kind, ref, status: "pending", receivedAt: new Date(received), dueAt: new Date(due), warned: 0, createdAt: account.now() });
    await alertAdmins(`report_${id}`, `New complaint ${ref}`, `${COMPLAINT_KINDS[kind].label}. Settle it by ${dueText(due)}.`, kind !== "other");
    return { id, ref, due };
  };

  route("/report", async (me, b) => {
    const path = String(b.path || ""), kind = kindOf(b.kind);
    if (!typeOf(path)) throw new Refused(400, "Unknown record.");
    const reason = words(b.reason, "Tell us what is wrong."), about = await target(path);
    const mine = await account.where("reports", "reporterUid", me.uid);
    if (mine.some((r) => r.data.targetPath === path && r.data.status === "pending" && r.data.kind === kind)) throw new Refused(409, "You've already reported this. We're looking at it.");
    const { id, ref, due } = await open(kind, Date.now(), { ...about, reason, reporterUid: me.uid, reporterName: me.name });
    await alert(`report_got_${id}`, me.uid, `We've received your complaint ${ref}`, `We'll settle it by ${dueText(due)}.`, "/privacy#grievance");
    return { ref, due };
  }, false);

  route("/log", async (_me, b) => {
    const kind = kindOf(b.kind), reason = words(b.reason, "Write what the complaint says."), link = String(b.link || "").trim().slice(0, 500);
    const email = String(b.email || "").trim().slice(0, 200), received = Number(b.receivedAt) || Date.now();
    if (email && !/^\S+@\S+\.\S+$/.test(email)) throw new Refused(400, "That email address doesn't look right.");
    if (received > Date.now() + 60_000 || received < Date.now() - 365 * 86_400_000) throw new Refused(400, "Check when the complaint arrived.");
    const path = pathFromLink(link);
    const about = path && (await account.get(path)).exists ? await target(path) : { targetPath: "", targetId: "", targetType: "", targetUid: "", targetName: "", targetText: "" };
    const { ref, due } = await open(kind, received, { ...about, link, reason, reporterUid: "", reporterName: short(b.name, 120) || "Someone outside Tankonomics", reporterEmail: email });
    await mail(email, `We've received your complaint ${ref}`, `Thank you for writing to Tankonomics. Your complaint has the reference ${ref}. We'll settle it by ${dueText(due)}.`);
    return { ref, due };
  });

  /** Copy, then delete. Returns false when it was already gone. */
  const remove = async (path: string, me: Caller, reason: string, reportId = "") => {
    const type = typeOf(path);
    if (!REMOVABLE.includes(type)) throw new Refused(400, `Remove this ${NAMES[type] || "item"} from its own page in Admin.`);
    const d = await account.get(path);
    if (!d.exists) return { removed: false, imageLeft: false };
    const comments: Rec[] = type === "comment" ? [] : await account.inside(`${path}/comments`);
    const id = `${path.replace(/\//g, "_")}_${Date.now()}`, keepUntil = new Date(Date.now() + KEEP_MS), author = authorOf(path, d.data);
    const url = [d.data.image, d.data.imageUrl].find((u) => typeof u === "string" && /firebasestorage/.test(u));
    let hidden: HiddenImage | null = null, imageLeft = false;
    if (url) { try { hidden = await deps.images.hide(url, id); } catch (e: any) { console.error("Picture not hidden:", e?.message || e); } imageLeft = !hidden; }
    const copies: Write[] = [
      { path: `removed_content/${id}`, set: { path, type, data: d.data, text: textOf(d.data), authorUid: author, authorName: nameOf(d.data), reason, reportId, comments: comments.length, hidden, removedBy: me.uid, removedAt: account.now(), keepUntil } },
      ...comments.map((c) => ({ path: `removed_content/${id}__${idOf(c.path)}`, set: { path: c.path, type: "comment", parent: id, data: c.data, keepUntil } })),
    ];
    // Every copy is saved before anything is deleted.
    for (let i = 0; i < copies.length; i += 100) await account.batch(copies.slice(i, i + 100));
    const gone: Write[] = [...comments.map((c) => ({ path: c.path, remove: true })), { path, remove: true }];
    for (let i = 0; i < gone.length; i += 400) await account.batch(gone.slice(i, i + 400));
    if (type === "comment") await recount(path, -1);
    await sync(path);
    if (author && author !== me.uid && (await account.get(`users/${author}`)).exists)
      await alert(`removed_${id}`, author, `Your ${NAMES[type]} was removed`, `“${short(textOf(d.data), 60)}” was removed. Reason: ${short(reason, 300)} If you think this is wrong, write to our Grievance Officer.`, "/terms#rules");
    return { removed: true, imageLeft };
  };
  const recount = async (path: string, by: number) => {
    const parent = parentOf(path), field = parent.startsWith("forum_topics/") ? "replyCount" : "commentsCount", d = await account.get(parent);
    if (d.exists) await account.batch([{ path: parent, set: { [field]: Math.max(0, (Number(d.data[field]) || 0) + by) } }]);
  };
  const sync = async (path: string) => {
    if (deps.syncSearch && path.split("/").length === 2) await deps.syncSearch(path.split("/")[0], idOf(path)).catch((e) => console.error("Search not updated:", e?.message || e));
  };

  route("/remove", async (me, b) => {
    const path = String(b.path || ""), group = path.match(/^groups\/([\w-]+)\/posts\//)?.[1];
    if (!me.admin) {
      const g = group ? (await account.get(`groups/${group}`)).data : null;
      const role = group ? (await account.get(`group_members/${group}_${me.uid}`)).data : null;
      if (!g || !(g.creatorUid === me.uid || (g.admins || []).includes(me.uid) || role?.role === "admin" || role?.role === "creator")) throw new Refused(403, "Only an administrator can remove this.");
    }
    return remove(path, me, words(b.reason, "Say why you're removing it. The author will see it."));
  }, false);

  route("/decide", async (me, b) => {
    const id = String(b.reportId || ""), action = String(b.action || "");
    if (!/^[\w-]{1,200}$/.test(id)) throw new Refused(400, "Unknown complaint.");
    if (!["keep", "remove", "suspend", "settle"].includes(action)) throw new Refused(400, "Choose what to do.");
    const note = words(b.note, "Write a short reason. The people involved will see it.");
    const r = await account.get(`reports/${id}`);
    if (!r.exists) throw new Refused(404, "That complaint no longer exists.");
    if (r.data.status !== "pending") throw new Refused(409, "Someone has already settled this complaint.");
    const path = String(r.data.targetPath || "");
    let result = { removed: false, imageLeft: false };
    if (action === "remove") {
      if (!typeOf(path)) throw new Refused(400, "This complaint doesn't say where the content is. Remove it on its page, then choose Settled another way.");
      result = await remove(path, me, note, id);
    }
    if (action === "suspend") {
      const uid = r.data.targetUid || (path.startsWith("users/") ? idOf(path) : "");
      const u = uid ? await account.get(`users/${uid}`) : null;
      if (!u?.exists) throw new Refused(404, "That member no longer has an account.");
      const email = await emailOf(uid);
      if (uid === me.uid || (await account.get(`admins/${uid}`)).exists || FOUNDING_ADMIN_EMAILS.includes(email.toLowerCase())) throw new Refused(403, "An administrator can't be suspended here.");
      await account.batch([{ path: `users/${uid}`, set: { status: "rejected", suspendedAt: account.now(), updatedAt: account.now() } }]);
      await mail(email, "Your Tankonomics account has been suspended", `Reason: ${note}\n\nIf you think this is wrong, write to our Grievance Officer.`);
    }
    const outcome = action === "keep" ? "We looked at it and are leaving it up." : action === "remove" ? "We removed it." : action === "suspend" ? "We suspended the member's account." : "We've dealt with it.";
    // Other open complaints about the same thing are settled by a removal too.
    const same = action === "remove" ? (await account.where("reports", "targetPath", path)).filter((x) => x.data.status === "pending" && idOf(x.path) !== id) : [];
    for (const x of [{ path: `reports/${id}`, data: r.data }, ...same]) {
      await account.batch([{ path: x.path, set: { status: action === "keep" ? "dismissed" : "resolved", decision: action, decisionNote: note, decidedBy: me.uid, decidedAt: account.now(), late: !!x.data.dueAt && Date.now() > millis(x.data.dueAt), updatedAt: account.now() } }]);
      const title = `Your complaint ${x.data.ref || ""} is settled`.replace("  ", " "), text = `${outcome} ${note}`;
      if (x.data.reporterUid && (await account.get(`users/${x.data.reporterUid}`)).exists) await alert(`report_done_${idOf(x.path)}`, x.data.reporterUid, title, text, "/privacy#grievance");
      else if (x.data.reporterEmail) await mail(x.data.reporterEmail, title, `${text}\n\nIf you disagree, reply to our Grievance Officer.`);
    }
    return { ...result, settled: 1 + same.length };
  });

  route("/restore", async (me, b) => {
    const id = String(b.id || "");
    if (!/^[\w-]{1,700}$/.test(id)) throw new Refused(400, "Unknown record.");
    const kept = await account.get(`removed_content/${id}`);
    if (!kept.exists || kept.data.parent) throw new Refused(404, "The copy no longer exists.");
    const { path, data, hidden, type } = kept.data;
    if ((await account.get(path)).exists) throw new Refused(409, "It is already back.");
    if (type === "comment" && !(await account.get(parentOf(path))).exists) throw new Refused(409, "What it was a comment on is gone, so it can't be put back.");
    if (kept.data.authorUid && !(await account.get(`users/${kept.data.authorUid}`)).exists) throw new Refused(409, "Its author has deleted their account, so it can't be put back.");
    const comments = await account.where("removed_content", "parent", id);
    if (hidden) await deps.images.show(hidden);
    await account.batch([{ path, set: data }]);
    const writes: Write[] = [];
    for (const c of comments) {
      // Someone who has left since then stays gone.
      if (!c.data.data.authorUid || (await account.get(`users/${c.data.data.authorUid}`)).exists) writes.push({ path: c.data.path, set: c.data.data });
      writes.push({ path: c.path, remove: true });
    }
    writes.push({ path: `removed_content/${id}`, remove: true });
    for (let i = 0; i < writes.length; i += 400) await account.batch(writes.slice(i, i + 400));
    if (type === "comment") await recount(path, 1);
    await sync(path);
    if (kept.data.authorUid && kept.data.authorUid !== me.uid) await alert(`restored_${id}`, kept.data.authorUid, `Your ${NAMES[type]} is back`, `We looked at it again and put “${short(kept.data.text, 60)}” back.`, "/");
    return { restored: true };
  });

  /** Warn at a quarter of the time left, and again when it runs out. */
  const checkDeadlines = async () => {
    for (const r of await account.where("reports", "status", "pending")) {
      const id = idOf(r.path);
      if (!r.data.dueAt) {
        // Reports from before this release get the general limit.
        const from = millis(r.data.createdAt) || Date.now();
        await account.batch([{ path: r.path, set: { kind: DEFAULT_KIND, receivedAt: new Date(from), dueAt: new Date(from + COMPLAINT_KINDS[DEFAULT_KIND].hours * 3_600_000), warned: 0, ref: r.data.ref || reference() } }]);
        continue;
      }
      const due = millis(r.data.dueAt), left = due - Date.now(), whole = COMPLAINT_KINDS[(r.data.kind as ComplaintKind) || DEFAULT_KIND].hours * 3_600_000;
      const stage = left <= 0 ? 2 : left <= whole / 4 ? 1 : 0;
      if (stage <= (r.data.warned || 0)) continue;
      // Only one server gets to send each warning.
      const first = await db.transaction(async (t) => {
        const now = (await t.get(r.path)).data;
        if (now.status !== "pending" || (now.warned || 0) >= stage) return false;
        t.set(r.path, { warned: stage }, true); return true;
      });
      if (first) await alertAdmins(`report_due${stage}_${id}`, stage === 2 ? `Complaint ${r.data.ref} is overdue` : `Complaint ${r.data.ref} is due soon`,
        stage === 2 ? `It was due by ${dueText(due)}. Settle it now.` : `Settle it by ${dueText(due)}.`, true);
    }
  };
  let last = 0, cleaned = 0, running: Promise<void> | null = null;
  router.get("/tick", async (_req, res) => {
    res.set("Cache-Control", "no-store");
    if (!running && Date.now() - last > 60_000) {
      last = Date.now();
      running = checkDeadlines().then(async () => {
        if (Date.now() - cleaned > 86_400_000) { cleaned = Date.now(); await deps.images.clean().catch((e) => console.error("Old pictures not cleaned:", e?.message || e)); }
      }).catch((e) => console.error("Deadlines not checked:", e?.message || e)).finally(() => { running = null; });
    }
    await running;
    res.json({ ok: true });
  });
  return router;
}
