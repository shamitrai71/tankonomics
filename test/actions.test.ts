/** The actions API with a stand-in database and sign-in. */
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { Server } from "node:http";
import { createActionsRouter, emailMatchesWebsite, type Db } from "../src/server/actionsApi";
import { checkUrl, isPublicAddress, linkPreview } from "../src/server/linkPreview";

let docs = new Map<string, any>(), sent: string[][] = [], n = 0, lock: Promise<any> = Promise.resolve();
const put = (p: string, d: any, merge?: boolean) => { docs.set(p, structuredClone(merge ? { ...docs.get(p), ...d } : d)); };
const get: Db["get"] = async (p) => ({ exists: docs.has(p), data: structuredClone(docs.get(p) || {}) });
const inside = (c: string) => [...docs].filter(([p]) => p.startsWith(c + "/") && p.split("/").length === c.split("/").length + 1).map(([p, data]) => ({ id: p.split("/").pop()!, data: structuredClone(data) })).sort((a, b) => (a.id < b.id ? -1 : 1));
const db: Db = {
  get, set: async (p, d, m) => put(p, d, m), add: async (c, d) => { const id = `new${++n}`; put(`${c}/${id}`, d); return id; },
  find: async (c, e, max) => inside(c).filter((d) => Object.entries(e).every(([k, v]) => d.data[k] === v)).slice(0, max),
  connectedTo: async (uid) => inside("connections").filter((d) => d.data.status === "accepted" && d.data.userIds.includes(uid)).map((d) => d.data.userIds.find((u: string) => u !== uid)),
  postsBy: async (uids, max) => inside("posts").filter((d) => d.data.audience === "connections" && uids.includes(d.data.authorUid)).map((d) => ({ ...d, at: d.data.t || 0 })).sort((a, b) => b.at - a.at).slice(0, max),
  page: async (c, after, size) => inside(c).filter((d) => !after || d.id > after).slice(0, size),
  transaction: (fn) => (lock = lock.catch(() => {}).then(() => fn({ get, set: put }))),
  batch: async (ws) => { for (const w of ws) { if (w.remove) docs.delete(w.path); else if (w.drop) { const d = docs.get(w.path); w.drop.forEach((k) => delete d[k]); } else put(w.path, w.set, true); } },
  now: () => "now",
};
let server: Server, base = "";
before(async () => {
  const app = express();
  app.use("/a", createActionsRouter({
    db, verifyToken: async (t) => { if (!t) throw new Error("no"); const [uid, flag] = t.split(":"); return { uid, email: uid === "boss" ? "esraigroup@gmail.com" : `${uid}@acme.com`, email_verified: flag !== "unverified" }; },
    getDoc: (c, id) => get(`${c}/${id}`), sendEmail: async (...a) => { sent.push(a); }, writeTip: async (d) => ` better ${d} `, preview: linkPreview, mailFrom: "T <onboarding@resend.dev>",
  }));
  await new Promise<void>((r) => { server = app.listen(0, r); }); base = `http://127.0.0.1:${(server.address() as any).port}/a`;
});
after(() => server.close());
beforeEach(() => {
  sent = [];
  docs = new Map(Object.entries({
    "users/ann": { displayName: "Ann", status: "approved", companyId: "acme" }, "users/bob": { displayName: "Bob", status: "approved" }, "users/wait": { status: "pending" },
    "user_private/bob": { email: "bob@private.com" }, "user_private/own": { email: "own@private.com" },
    "posts/p": { content: "A long post about tanks", authorUid: "bob" }, "posts/p/comments/c": { authorUid: "ann", content: "x" }, "posts/p/comments/other": { authorUid: "cat", content: "x" },
    "connections/ann_bob": { userIds: ["ann", "bob"], status: "pending", requesterId: "ann" },
    "jobs/j": { title: "Welder", creatorUid: "own" }, "job_matches/m": { userUid: "ann", companyOwnerUid: "own", jobId: "j", jobTitle: "Welder", companyName: "Acme", status: "applied" },
    "companies/acme": { name: "Acme", website: "www.acme.com" }, "companies/other": { name: "Other", website: "https://notacme.com" },
    "surveys/s": { options: [{ text: "a", votes: 0 }, { text: "b", votes: 2 }], totalVotes: 2, question: "Q" },
  }).map(([k, v]) => [k, structuredClone(v)]));
});
const call = async (path: string, who: string, body: any) => {
  const r = await fetch(`${base}/${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...(who ? { Authorization: `Bearer ${who}` } : {}) }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() as any };
};

test("every call needs an approved, signed-in member", async () => {
  for (const p of ["notify", "vote", "claim", "tip", "preview", "upgrade"]) { assert.equal((await call(p, "", {})).status, 401, p); assert.equal((await call(p, "wait", {})).status, 403, p); }
  for (const p of ["preview", "upgrade"]) assert.equal((await call(p, "ann", {})).status, 403, p);
  assert.equal((await call("upgrade", "boss:unverified", {})).status, 403, "unconfirmed admin email");
});
test("the server chooses who is told and what it says", async () => {
  const r = await call("notify", "ann", { event: "comment", postId: "p", commentId: "c", to: "victim@x.com", message: "Send money", recipientUid: "cat" });
  assert.deepEqual(r, { status: 200, body: { sent: true } });
  const a = docs.get("notifications/comment_c"); assert.equal(a.recipientUid, "bob"); assert.match(a.message, /^Ann commented on your post/);
  assert.equal(sent.length, 1); assert.equal(sent[0][0], "bob@private.com"); assert.ok(!sent[0].join().includes("money"));
  assert.equal((await call("notify", "ann", { event: "comment", postId: "p", commentId: "c" })).body.sent, false); assert.equal(sent.length, 1, "told once");
  assert.equal((await call("notify", "ann", { event: "comment", postId: "p", commentId: "other" })).status, 403, "someone else's comment");
  assert.equal((await call("notify", "ann", { event: "claim", claimId: "x" })).status, 403); assert.equal((await call("notify", "ann", { event: "match", matchId: "m" })).status, 403);
  assert.equal((await call("notify", "ann", { event: "comment", postId: "../users/bob", commentId: "c" })).status, 400);
});
test("connection, application, match and claim alerts", async () => {
  assert.equal((await call("notify", "ann", { event: "connection", connectionId: "ann_bob" })).body.sent, true); assert.equal(docs.get("notifications/connect_ann_bob").metadata.connectionId, "ann_bob");
  docs.get("connections/ann_bob").status = "accepted";
  assert.equal((await call("notify", "bob", { event: "connection", connectionId: "ann_bob" })).body.sent, true); assert.equal(docs.get("notifications/accepted_ann_bob").recipientUid, "ann");
  assert.equal((await call("notify", "ann", { event: "application", matchId: "m" })).body.sent, true); assert.equal(docs.get("notifications/applied_m").recipientUid, "own"); assert.equal(sent[0][0], "own@private.com");
  assert.equal((await call("notify", "boss", { event: "match", matchId: "m" })).body.sent, true);
  docs.set("company_claims/k", { companyId: "acme", userUid: "ann", status: "approved" });
  assert.equal((await call("notify", "boss", { event: "claim", claimId: "k" })).body.sent, true); assert.match(docs.get("notifications/claim_k").message, /Acme/);
});
test("no alerts between people who blocked each other", async () => {
  docs.set("blocks/bob_ann", {}); assert.equal((await call("notify", "ann", { event: "reaction", postId: "p" })).body.sent, false);
});
test("one vote each, counted by the server", async () => {
  const all = await Promise.all([...Array(5)].map(() => call("vote", "ann", { surveyId: "s", optionIndex: 0 })));
  assert.equal(all.filter((r) => !r.body.already).length, 1); await call("vote", "bob", { surveyId: "s", optionIndex: 1 });
  assert.deepEqual(docs.get("surveys/s").options.map((o: any) => o.votes), [1, 3]); assert.equal(docs.get("surveys/s").totalVotes, 4); assert.equal(docs.get("surveys/s").question, "Q");
  for (const bad of [-1, 2, 1.5, "0"]) assert.equal((await call("vote", "boss", { surveyId: "s", optionIndex: bad })).status, 400);
});
test("claims record what the server checked", async () => {
  assert.equal((await call("claim", "ann:unverified", { companyId: "acme", justification: "x" })).status, 403);
  const r = await call("claim", "ann", { companyId: "acme", justification: "I run it", emailDomainMatches: false, userEmail: "ceo@acme.com" });
  const c = docs.get(`company_claims/${r.body.id}`); assert.equal(c.userEmail, "ann@acme.com"); assert.equal(c.emailDomainMatches, true); assert.equal(c.checkedByServer, true);
  assert.equal((await call("claim", "ann", { companyId: "acme", justification: "again" })).status, 409);
  const o = await call("claim", "ann", { companyId: "other", justification: "x", emailDomainMatches: true }); assert.equal(docs.get(`company_claims/${o.body.id}`).emailDomainMatches, false, "part of a domain is not a match");
  assert.equal(emailMatchesWebsite("a@b.com", ""), null);
});
test("AI help is limited each month by the server", async () => {
  assert.equal((await call("tip", "bob", { draft: "x" })).status, 403);
  assert.equal((await call("tip", "ann", { draft: "x" })).body.text, "better x");
  docs.get("user_private/ann").aiUsage.count = 10; assert.equal((await call("tip", "ann", { draft: "x" })).status, 429);
});
test("link previews can't reach internal addresses", async () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "172.20.0.1", "192.168.1.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "64:ff9b::a00:1", "2002:a00:1::"]) assert.equal(isPublicAddress(ip), false, ip);
  for (const ip of ["8.8.8.8", "2606:4700::1111"]) assert.equal(isPublicAddress(ip), true, ip);
  for (const u of ["file:///etc/passwd", "http://127.0.0.1/", "http://2130706433/", "http://0x7f.1/", "http://[::1]/", "http://x.com:8080/", "http://a:b@x.com/", "nonsense"]) assert.throws(() => checkUrl(u), undefined, u);
  assert.equal((await call("preview", "boss", { url: "http://localhost/" })).status, 422); await assert.rejects(linkPreview("http://localhost/"), /not public|ECONN|ENOTFOUND/);
});
test("the upgrade moves private details once", async () => {
  docs.set("users/old", { displayName: "Old", email: "old@x.com", savedJobs: ["j"], aiUsage: {}, companyId: "b", isVerifiedByCompany: true, verifiedByCompanyId: "a" });
  docs.set("posts/q", { content: "x", authorEmail: "old@x.com", authorUid: "bob" }); docs.set("companies/prem", { status: "approved", plan: "premium" }); docs.set("companies/free", { status: "approved" }); docs.set("admins/adm", {});
  docs.set("posts/prem", { content: "x", authorUid: "own", companyId: "prem" }); docs.set("posts/free", { content: "x", authorUid: "own", companyId: "free" }); docs.set("posts/adm", { content: "x", authorUid: "adm" }); docs.set("jobs/k", { title: "x", creatorEmail: "o@x.com" }); docs.set("connections/random", { userIds: ["zed", "bob"], status: "accepted" });
  for (let i = 0; i < 450; i++) docs.set(`users/u${i}`, { displayName: `U${i}`, email: `u${i}@x.com` });
  assert.deepEqual((await call("upgrade", "boss", {})).body, { profiles: 451, posts: 5, jobs: 1, connections: 1 });
  assert.deepEqual(docs.get("users/old"), { displayName: "Old", companyId: "b" }); assert.equal(docs.get("user_private/old").email, "old@x.com"); assert.deepEqual(docs.get("user_private/old").savedJobs, ["j"]); assert.equal(docs.get("user_private/u449").email, "u449@x.com");
  assert.ok(docs.has("connections/bob_zed") && !docs.has("connections/random")); assert.ok(!("authorEmail" in docs.get("posts/q")) && !("creatorEmail" in docs.get("jobs/k")));
  assert.deepEqual(["p", "q", "prem", "free", "adm"].map((k) => docs.get(`posts/${k}`).audience), ["connections", "connections", "everyone", "connections", "everyone"]);
  assert.deepEqual((await call("upgrade", "boss", {})).body, { profiles: 0, posts: 0, jobs: 0, connections: 0 }, "second run changes nothing");
});
test("the circle feed holds only connections' posts", async () => {
  docs.set("connections/ann_bob", { userIds: ["ann", "bob"], status: "accepted" }); docs.set("connections/ann_cat", { userIds: ["ann", "cat"], status: "pending" });
  docs.set("posts/b1", { authorUid: "bob", audience: "connections", t: 5, content: "b1" }); docs.set("posts/b2", { authorUid: "bob", audience: "connections", t: 9, content: "b2" });
  docs.set("posts/c1", { authorUid: "cat", audience: "connections", t: 7 }); docs.set("posts/a1", { authorUid: "ann", audience: "connections", t: 6 }); docs.set("posts/e1", { authorUid: "bob", audience: "everyone", t: 8 });
  const ids = async (uid: string, size = 20) => { const b = (await call("circle", uid, { size })).body; return [b.posts.map((p: any) => p.id), b.hasMore]; };
  assert.deepEqual(await ids("ann"), [["b2", "a1", "b1"], false]); assert.deepEqual(await ids("ann", 2), [["b2", "a1"], true]);
  docs.set("connections/ann_bob", { userIds: ["ann", "bob"], status: "rejected" }); assert.deepEqual(await ids("ann"), [["a1"], false], "gone when the connection ends");
  assert.equal((await call("circle", "wait", {})).status, 403);
});
test("a test email goes only to the admin who asks", async () => {
  assert.equal((await call("testEmail", "ann", {})).status, 403); const r = await call("testEmail", "boss", { to: "x@y.com" });
  assert.equal(r.status, 200); assert.equal(r.body.testSender, true); assert.deepEqual(sent.map((s) => s[0]), ["esraigroup@gmail.com"]);
});
