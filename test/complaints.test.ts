/** Complaints, removals and deadlines, with a stand-in database. */
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { Server } from "node:http";
import { createComplaintsRouter, pathFromLink, typeOf } from "../src/server/complaintsApi";
import type { AccountDb } from "../src/server/accountApi";
import { COMPLAINT_KINDS, dueText, span } from "../src/lib/complaints";
import { PRIVACY } from "../src/lib/legal";

const H = 3_600_000;
let docs = new Map<string, any>(), mail: string[][] = [], n = 0, hideFails = false, shown = 0, failDelete = false, lock: Promise<any> = Promise.resolve();
const get: AccountDb["get"] = async (p) => ({ exists: docs.has(p), data: structuredClone(docs.get(p) || {}) });
const put = (p: string, d: any, merge?: boolean) => { docs.set(p, merge === false ? structuredClone(d) : { ...docs.get(p), ...structuredClone(d) }); };
const inside = (c: string) => [...docs].filter(([p]) => p.startsWith(c + "/") && p.split("/").length === c.split("/").length + 1).map(([path, data]) => ({ path, data: structuredClone(data) }));
const account: AccountDb = {
  get, inside: async (c) => inside(c), everywhere: async () => [], where: async (c, f, v) => inside(c).filter((r) => r.data[f] === v),
  batch: async (ws) => { if (failDelete && ws.some((w) => w.remove)) throw new Error("down"); for (const w of ws) { if (w.remove) docs.delete(w.path); else put(w.path, w.set); } }, now: () => new Date(),
};
let server: Server, base = "", app: express.Express;
const router = () => createComplaintsRouter({
  account, db: { add: async (c, d) => { const id = `new${++n}`; put(`${c}/${id}`, d); return id; }, transaction: (fn) => (lock = lock.catch(() => {}).then(() => fn({ get, set: put }))) },
  getDoc: (c, id) => get(`${c}/${id}`), verifyToken: async (t) => { if (!t) throw new Error("no"); return { uid: t, email: t === "boss" ? "esraigroup@gmail.com" : `${t}@x.com`, email_verified: true }; },
  sendEmail: async (...a) => { mail.push(a); }, syncSearch: async () => {},
  images: { hide: async (_u, id) => { if (hideFails) throw new Error("no permission"); return { from: "users/bob/a", to: `removed/${id}`, token: "t" }; }, show: async () => { shown++; }, clean: async () => {} },
});
before(async () => { app = express(); let r = router(); app.use("/a", (q, s, x) => r(q, s, x)); (app as any).fresh = () => { r = router(); }; await new Promise<void>((ok) => { server = app.listen(0, ok); }); base = `http://127.0.0.1:${(server.address() as any).port}/a`; });
after(() => server.close());
beforeEach(() => {
  mail = []; hideFails = false; shown = 0; failDelete = false; (app as any).fresh();
  docs = new Map(Object.entries(structuredClone({
    "users/ann": { displayName: "Ann" }, "users/bob": { displayName: "Bob" }, "users/cat": { displayName: "Cat" }, "users/boss": { displayName: "Boss" }, "users/wait": { status: "pending" },
    "admins/boss": {}, "admins/second": {}, "users/second": { displayName: "Second" }, "user_private/boss": { email: "boss@x.com" }, "user_private/bob": { email: "bob@x.com" }, "user_private/ann": { email: "ann@x.com" },
    "posts/p": { authorUid: "bob", authorName: "Bob", content: "Bad words", image: "https://firebasestorage.googleapis.com/v0/b/x/o/users%2Fbob%2Fa?alt=media", commentsCount: 2 }, "posts/p/comments/c1": { authorUid: "ann", content: "one" }, "posts/p/comments/c2": { authorUid: "cat", content: "two" },
    "groups/g": { name: "G", creatorUid: "cat", admins: [] }, "groups/g/posts/gp": { authorUid: "bob", content: "in group" }, "jobs/j": { title: "Pay me first", creatorUid: "bob" }, "companies/co": { name: "Co" },
  })));
});
const call = async (path: string, who: string, body: any = {}) => { const r = await fetch(`${base}/${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...(who ? { Authorization: `Bearer ${who}` } : {}) }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() as any }; };
const report = async (kind = "unlawful", path = "posts/p", who = "ann") => { const r = await call("report", who, { path, kind, reason: "It is a threat" }); assert.equal(r.status, 200, JSON.stringify(r.body)); return `new${n}`; };

test("each kind of complaint gets the right deadline, a reference, and alerts at once", async () => {
  for (const [kind, hours] of [["image", 2], ["unlawful", 36], ["other", 168]] as const) {
    const id = await report(kind), r = docs.get(`reports/${id}`);
    assert.equal(Math.round((+r.dueAt - Date.now()) / H), hours); assert.match(r.ref, /^C-\w{6}$/); assert.equal(r.targetUid, "bob"); assert.equal(r.targetText, "Bad words");
    assert.ok(docs.get(`notifications/report_got_${id}`).message.includes("settle it by")); assert.ok(docs.has(`notifications/report_${id}_boss`) && docs.has(`notifications/report_${id}_second`));
    assert.equal(docs.get(`notifications/report_got_${id}`).recipientUid, "ann");
  }
});

test("the time limits match what the Privacy Policy promises", () => {
  const text = JSON.stringify(PRIVACY.sections.find((s) => s.id === "grievance"));
  for (const t of ["within 24 hours", "within 7 days", "within 36 hours", "within 2 hours"]) assert.ok(text.includes(t), t);
  assert.deepEqual(Object.values(COMPLAINT_KINDS).map((k) => k.hours), [2, 36, 168]);
});

test("bad, repeated and unapproved reports are refused", async () => {
  await report(); assert.equal((await call("report", "ann", { path: "posts/p", kind: "unlawful", reason: "again" })).status, 409);
  for (const b of [{ path: "admins/boss", kind: "other", reason: "x" }, { path: "user_private/bob", kind: "other", reason: "x" }, { path: "posts/../x", kind: "other", reason: "x" }, { path: "posts/p", kind: "zzz", reason: "x" }, { path: "posts/p", kind: "other", reason: " " }]) assert.equal((await call("report", "ann", b)).status, 400, JSON.stringify(b));
  assert.equal((await call("report", "ann", { path: "posts/none", kind: "other", reason: "x" })).status, 404); assert.equal((await call("report", "", {})).status, 401); assert.equal((await call("report", "wait", {})).status, 403);
  for (const p of ["log", "decide", "restore"]) assert.equal((await call(p, "ann", {})).status, 403, p);
});

test("removing keeps a 180-day copy, tells both people and settles every open complaint about it", async () => {
  const a = await report(), b = await report("other", "posts/p", "cat");
  const r = await call("decide", "boss", { reportId: a, action: "remove", note: "Threats are not allowed." });
  assert.deepEqual(r.body, { removed: true, imageLeft: false, settled: 2 });
  assert.ok(!docs.has("posts/p") && !docs.has("posts/p/comments/c1"));
  const copies = inside("removed_content"), main = copies.find((c) => !c.data.parent)!;
  assert.equal(copies.length, 3); assert.equal(main.data.data.content, "Bad words"); assert.equal(main.data.reportId, a); for (const c of copies) assert.equal(Math.round((+c.data.keepUntil - Date.now()) / 86_400_000), 180);
  const toBob = inside("notifications").find((x) => x.data.recipientUid === "bob")!; assert.match(toBob.data.message, /Threats are not allowed/); assert.doesNotMatch(JSON.stringify(toBob), /Ann|Cat|"ann"/, "the author isn't told who complained");
  assert.match(docs.get(`notifications/report_done_${a}`).message, /We removed it/); assert.equal(docs.get(`notifications/report_done_${b}`).recipientUid, "cat");
  assert.deepEqual([docs.get(`reports/${a}`).status, docs.get(`reports/${a}`).late, docs.get(`reports/${b}`).status], ["resolved", false, "resolved"]);
  assert.equal((await call("decide", "boss", { reportId: a, action: "keep", note: "x" })).status, 409);
});

test("nothing is lost if the delete fails after the copy, and a picture that can't be hidden is reported", async () => {
  const a = await report(); failDelete = true; assert.equal((await call("decide", "boss", { reportId: a, action: "remove", note: "x" })).status, 502);
  assert.ok(docs.has("posts/p")); assert.equal(docs.get(`reports/${a}`).status, "pending");
  failDelete = false; hideFails = true; assert.equal((await call("decide", "boss", { reportId: a, action: "remove", note: "x" })).body.imageLeft, true); assert.ok(!docs.has("posts/p"));
});

test("removed content can be put back with its comments, picture and author's alert", async () => {
  await call("remove", "boss", { path: "posts/p", reason: "mistake" }); docs.delete("users/cat");
  const id = inside("removed_content").find((c) => !c.data.parent)!.path.split("/")[1];
  assert.equal((await call("restore", "boss", { id })).status, 200);
  assert.equal(docs.get("posts/p").content, "Bad words"); assert.ok(docs.has("posts/p/comments/c1")); assert.ok(!docs.has("posts/p/comments/c2"), "someone who left stays gone"); assert.equal(inside("removed_content").length, 0); assert.equal(shown, 1);
  await call("remove", "boss", { path: "posts/p/comments/c1", reason: "x" }); assert.equal(docs.get("posts/p").commentsCount, 1);
  await call("remove", "boss", { path: "posts/p", reason: "x" }); docs.delete("users/bob"); const again = inside("removed_content").find((c) => c.data.type === "post")!.path.split("/")[1]; assert.equal((await call("restore", "boss", { id: again })).status, 409);
});

test("group admins can remove posts in their own group only", async () => {
  assert.equal((await call("remove", "ann", { path: "groups/g/posts/gp", reason: "x" })).status, 403); assert.equal((await call("remove", "cat", { path: "posts/p", reason: "x" })).status, 403);
  assert.equal((await call("remove", "cat", { path: "groups/g/posts/gp", reason: "" })).status, 400); assert.equal((await call("remove", "cat", { path: "groups/g/posts/gp", reason: "off topic" })).body.removed, true);
  assert.equal((await call("remove", "boss", { path: "companies/co", reason: "x" })).status, 400);
});

test("suspending locks the member out and emails the reason, but never an administrator", async () => {
  const a = await report("image", "users/bob"); assert.equal((await call("decide", "boss", { reportId: a, action: "suspend", note: "Fake profile." })).status, 200);
  assert.equal(docs.get("users/bob").status, "rejected"); assert.ok(docs.get("users/bob").suspendedAt); assert.ok(mail.some(([to, , t]) => to === "bob@x.com" && /Fake profile/.test(t))); assert.equal((await call("report", "bob", { path: "posts/p", kind: "other", reason: "x" })).status, 403);
  const b = await report("other", "users/second"); assert.equal((await call("decide", "boss", { reportId: b, action: "suspend", note: "x" })).status, 403);
});

test("complaints from outside are logged from when they arrived and answered by email", async () => {
  const at = Date.now() - 30 * H, r = await call("log", "boss", { kind: "unlawful", reason: "My drawing", link: "https://tankonomics.com/post/p", name: "Zed", email: "zed@out.com", receivedAt: at });
  assert.equal(r.status, 200); const d = docs.get(`reports/new${n}`); assert.equal(+d.dueAt, at + 36 * H); assert.equal(d.targetPath, "posts/p"); assert.ok(mail.some(([to]) => to === "zed@out.com"));
  mail = []; await call("decide", "boss", { reportId: `new${n}`, action: "keep", note: "It is yours to share." }); assert.ok(mail.some(([to, , t]) => to === "zed@out.com" && /leaving it up/.test(t)));
  assert.equal((await call("log", "boss", { kind: "other", reason: "x", email: "nope" })).status, 400); assert.equal((await call("log", "boss", { kind: "other", reason: "x", receivedAt: Date.now() + 9 * H })).status, 400);
});

test("administrators are warned once when time is short and once when it runs out", async () => {
  const tick = async () => { (app as any).fresh(); assert.equal((await fetch(`${base}/tick`)).status, 200); };
  const a = await report("unlawful"); await tick(); assert.equal(docs.get(`reports/${a}`).warned, 0);
  put(`reports/${a}`, { dueAt: new Date(Date.now() + 8 * H) }); mail = []; await tick(); await tick(); assert.ok(docs.has(`notifications/report_due1_${a}_boss`)); assert.equal(mail.length, 1);
  put(`reports/${a}`, { dueAt: new Date(Date.now() - 1) }); mail = []; await Promise.all([tick(), tick()]); await tick(); assert.match(docs.get(`notifications/report_due2_${a}_boss`).title, /overdue/); assert.equal(mail.length, 1);
  await call("decide", "boss", { reportId: a, action: "keep", note: "x" }); assert.equal(docs.get(`reports/${a}`).late, true);
  put("reports/old", { status: "pending", createdAt: new Date(Date.now() - 24 * H) }); await tick(); assert.equal(Math.round((+docs.get("reports/old").dueAt - Date.now()) / H), 144);
});

test("addresses and times read correctly", () => {
  assert.equal(pathFromLink("https://tankonomics.com/groups/g/posts/x/"), "groups/g/posts/x"); assert.equal(pathFromLink("/business/a-b?x=1"), "companies/a-b"); assert.equal(pathFromLink("https://other.com/a/b/c"), ""); assert.equal(typeOf("user_private/x"), ""); assert.equal(typeOf("posts/x/comments/y"), "comment");
  assert.match(dueText(Date.UTC(2026, 11, 30, 11, 45)), /30 December, 5:15\s?pm \(India time\)/i); assert.equal(span(80 * 60_000), "1 h 20 min"); assert.equal(span(-3 * 86_400_000), "3 days"); assert.equal(span(5 * 60_000), "5 min");
});
