/** Download my data and delete my account, with a stand-in database. */
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import express from "express";
import type { Server } from "node:http";
import { createAccountRouter, FORMER_UID, type AccountDb, type Rec } from "../src/server/accountApi";

let docs = new Map<string, any>(), deleted: string[] = [], synced: string[] = [], mail: string[] = [], failOn = "", loginFails = false;
const recs = (ok: (p: string[]) => boolean, f: string, v: string, l?: boolean): Rec[] => [...docs].filter(([p, d]) => ok(p.split("/")) && (l ? (d[f] || []).includes?.(v) : d[f] === v)).map(([path, data]) => ({ path, data: structuredClone(data) }));
const account: AccountDb = {
  get: async (p) => ({ exists: docs.has(p), data: structuredClone(docs.get(p) || {}) }),
  where: async (c, f, v, l) => { if (failOn === c) throw new Error("lookup failed"); return recs((p) => p.length === 2 && p[0] === c, f, v, l); },
  everywhere: async (n, f, v, l) => { if (failOn === n + "*") throw Object.assign(new Error("needs an index"), { code: 9 }); return recs((p) => p.length % 2 === 0 && p[p.length - 2] === n, f, v, l); },
  inside: async (c) => [...docs].filter(([p]) => p.startsWith(c + "/") && p.split("/").length === c.split("/").length + 1).map(([path, data]) => ({ path, data: structuredClone(data) })),
  batch: async (ws) => {
    assert.ok(ws.length <= 500, "one batch holds at most 500 writes");
    for (const w of ws) {
      if (w.remove) docs.delete(w.path);
      else if (w.drop) { const d = docs.get(w.path); assert.ok(d, `field removed from a missing record: ${w.path}`); w.drop.forEach((k) => delete d[k]); }
      else docs.set(w.path, { ...docs.get(w.path), ...w.set });
    }
  },
  now: () => "now",
};
const nowS = () => Math.floor(Date.now() / 1000);
let server: Server, base = "";
before(async () => {
  const app = express();
  app.use("/a", createAccountRouter({
    account, syncSearch: async (c, id) => { synced.push(`${c}/${id}`); }, sendEmail: async (to) => { mail.push(to); },
    deleteLogin: async (uid) => { if (loginFails) throw new Error("no permission"); deleted.push(uid); },
    verifyToken: async (t) => { if (!t) throw new Error("no"); const [uid, age] = t.split(":"); return { uid, email: uid.startsWith("boss") ? "esraigroup@gmail.com" : `${uid}@acme.com`, email_verified: true, auth_time: nowS() - Number(age || 0) }; },
  }));
  await new Promise<void>((r) => { server = app.listen(0, r); }); base = `http://127.0.0.1:${(server.address() as any).port}/a`;
});
after(() => server.close());

/** ann uses everything the app offers; bob is somebody else. */
const world = (u: string): Record<string, any> => ({
  [`users/${u}`]: { displayName: "Ann Rao", createdAt: "2026-12-01" }, "users/bob": { displayName: "Bob" },
  [`user_private/${u}`]: { email: `${u}@acme.com`, savedJobs: ["j9"] }, [`user_reactions/${u}`]: { items: { posts_pb: "like", news_n: "like" } },
  [`resumes/${u}`]: { userUid: u, fullName: "Ann Rao" }, [`resumes/${u}/private/details`]: { mobile: "123" },
  "posts/pa": { authorUid: u, authorName: "Ann Rao", content: "mine", image: "https://x/a.jpg" }, "posts/pa/comments/cb": { authorUid: "bob", content: "on hers" },
  "posts/pc": { authorUid: u, authorName: "Acme", companyId: "acme", companyName: "Acme", authorPhoto: "logo", image: "https://x/keep.jpg", content: "company" },
  "posts/pb": { authorUid: "bob", content: "his", commentsCount: 3 }, "posts/pb/comments/ca": { authorUid: u, content: "hello" },
  "posts/pb/comments/cq": { authorUid: "bob", content: "re", quote: { authorName: "Ann Rao", content: "hello" } }, "posts/pb/comments/cz": { authorUid: "bob", content: "re", quote: { authorName: "Zed", content: "hello" } },
  "news/n": { title: "N", commentsCount: 1 }, "news/n/comments/x": { authorUid: u, content: "news" },
  "forum_topics/t": { title: "T", authorUid: "bob", replyCount: 2 }, "forum_topics/t/comments/r": { authorUid: u, content: "reply" },
  "forum_topics/mine": { title: "M", authorUid: u, authorName: "Acme", companyId: "acme", companyName: "Acme" },
  "groups/g": { name: "G", creatorUid: u, creatorName: "Ann Rao", admins: [u, "bob"], memberCount: 2 }, "groups/g/posts/gp": { authorUid: u, content: "g" }, "groups/g/posts/gb": { authorUid: "bob", likes: [u, "bob"], commentsCount: 1 }, "groups/g/posts/gb/comments/gc": { authorUid: u, content: "gc" },
  [`group_members/g_${u}`]: { groupId: "g", userUid: u, userName: "Ann Rao", role: "creator" }, "group_members/g_bob": { groupId: "g", userUid: "bob", role: "member" },
  "surveys/s": { question: "Q", authorUid: "bob", totalVotes: 5 }, [`surveys/s/votes/${u}`]: { voterUid: u, optionIndex: 0 },
  "events/e": { title: "E", organizerUid: u, companyId: "acme" }, "jobs/j": { title: "J", creatorUid: u, status: "open" },
  "job_matches/m1": { userUid: u, companyOwnerUid: "bob", userName: "Ann Rao", adminNote: "secret note" }, "job_matches/m2": { userUid: "bob", companyOwnerUid: u },
  "companies/acme": { name: "Acme", ownerUid: u, isClaimed: true, status: "approved" }, "company_claims/c": { userUid: u, userEmail: `${u}@acme.com` },
  [`connections/${u}_bob`]: { userIds: [u, "bob"], status: "accepted" }, [`chats/${u}_bob`]: { participants: [u, "bob"] }, [`chats/${u}_bob/messages/1`]: { senderId: u, content: "from ann" }, [`chats/${u}_bob/messages/2`]: { senderId: "bob", content: "from bob" },
  "follows/1": { followerId: u, targetId: "bob" }, "follows/2": { followerId: "bob", targetId: u }, "likes/1": { likerId: u, targetId: "acme" }, "likes/2": { likerId: "bob", targetId: u },
  "blocks/1": { blockerUid: u, blockedUid: "zed" }, "blocks/2": { blockerUid: "zed", blockedUid: u }, "endorsements/1": { endorserUid: u, targetUid: "bob" }, "endorsements/2": { endorserUid: "bob", targetUid: u },
  "recommendations/1": { recommenderUid: u, targetUid: "bob" }, "recommendations/2": { recommenderUid: "bob", targetUid: u }, "product_recommendations/1": { userUid: u },
  "event_reminders/1": { userUid: u }, "event_attendees/1": { userUid: u, userName: "Ann Rao" }, "profile_views/1": { viewerUid: u, viewedUid: "bob" }, "profile_views/2": { viewerUid: "bob", viewedUid: u },
  "notifications/mine": { recipientUid: u }, "notifications/comment_ca": { recipientUid: "bob", message: "Ann Rao commented" }, [`notifications/reaction_pb_${u}`]: { recipientUid: "bob", message: "Ann Rao reacted" }, [`notifications/connect_${u}_bob`]: { recipientUid: "bob", message: "Ann Rao wants to connect" }, "notifications/other": { recipientUid: "bob", message: "x" },
  "reports/1": { reporterUid: u, reporterName: "Ann Rao", reason: "spam" }, "reports/2": { reporterUid: "bob", targetUid: u, targetName: "Ann Rao", targetText: "Ann Rao", targetPath: `users/${u}`, targetId: u, reason: "rude" },
});
let u = "", k = 0;
beforeEach(() => { u = `ann${++k}`; docs = new Map(Object.entries(structuredClone(world(u)))); deleted = []; synced = []; mail = []; failOn = ""; loginFails = false; });
const call = async (path: string, who: string) => { const r = await fetch(`${base}/${path}`, { method: "POST", headers: who ? { Authorization: `Bearer ${who}` } : {} }); return { status: r.status, body: await r.json() as any }; };

test("closing an account leaves no trace of the person outside the 180-day record and messages", async () => {
  const r = await call("close", u);
  assert.deepEqual([r.status, r.body], [200, { closed: true, loginDeleted: true }]);
  const kept = docs.get(`closed_accounts/${u}`);
  assert.equal(kept.email, `${u}@acme.com`); assert.equal(kept.name, "Ann Rao"); assert.equal(Math.round((kept.keepUntil - Date.now()) / 86_400_000), 180);
  const left = [...docs].filter(([p]) => !p.startsWith("closed_accounts/") && !p.startsWith("chats/"));
  for (const [p, d] of left) assert.ok(!(p + JSON.stringify(d)).match(new RegExp(`${u}|Ann Rao`)), `still there: ${p} ${JSON.stringify(d)}`);
  assert.ok(docs.has(`chats/${u}_bob/messages/1`), "the other person keeps the messages");
  assert.deepEqual(deleted, [u]); assert.deepEqual(mail, [`${u}@acme.com`]);
});

test("other people's records stay, with correct totals", async () => {
  await call("close", u);
  for (const p of ["users/bob", "posts/pb/comments/cq", "group_members/g_bob", "groups/g/posts/gb", "job_matches/m2", "notifications/other", "surveys/s"]) assert.ok(docs.has(p), p);
  assert.equal(docs.get("posts/pb").commentsCount, 2); assert.equal(docs.get("news/n").commentsCount, 0); assert.equal(docs.get("forum_topics/t").replyCount, 1);
  assert.equal(docs.get("groups/g/posts/gb").commentsCount, 0); assert.deepEqual(docs.get("groups/g/posts/gb").likes, ["bob"]);
  assert.equal(docs.get("groups/g").memberCount, 1); assert.deepEqual(docs.get("groups/g").admins, ["bob"]); assert.equal(docs.get("surveys/s").totalVotes, 5);
  assert.equal(docs.get("posts/pb/comments/cq").quote, undefined); assert.ok(docs.get("posts/pb/comments/cz").quote, "someone else's quote stays");
  assert.ok(!docs.has("posts/pa/comments/cb"), "comments go with the deleted post");
});

test("what a company needs stays, without the person", async () => {
  await call("close", u);
  assert.deepEqual(docs.get("posts/pc"), { authorUid: FORMER_UID, authorName: "Acme", companyId: "acme", companyName: "Acme", authorPhoto: "logo", image: "https://x/keep.jpg", content: "company" });
  assert.equal(docs.get("forum_topics/mine").authorName, "Acme"); assert.equal(docs.get("events/e").organizerUid, FORMER_UID);
  assert.equal(docs.get("jobs/j").status, "closed"); assert.equal(docs.get("companies/acme").ownerUid, ""); assert.equal(docs.get("companies/acme").isClaimed, false); assert.equal(docs.get("companies/acme").status, "approved");
  assert.ok(synced.includes("posts/pa") && synced.includes("posts/pc") && synced.includes("jobs/j"), "search is brought up to date");
});

test("nothing changes when a lookup fails, and a second try works", async () => {
  const before = JSON.stringify([...docs]);
  failOn = "votes*"; const a = await call("close", u); assert.equal(a.status, 503); assert.match(a.body.error, /Nothing was changed/);
  failOn = "jobs"; assert.equal((await call("close", u)).status, 502);
  assert.equal(JSON.stringify([...docs]), before); assert.deepEqual(deleted, []);
  failOn = ""; assert.equal((await call("close", u)).status, 200);
});

test("closing needs a recent sign-in, and administrators can't close their own account", async () => {
  assert.equal((await call("close", "")).status, 401); assert.equal((await call("close", `${u}:900`)).status, 401);
  assert.equal((await call("close", "boss1")).status, 403); docs.set(`admins/${u}`, {}); assert.equal((await call("close", u)).status, 403);
  assert.ok(docs.has(`users/${u}`)); assert.deepEqual(deleted, []);
});

test("if the server may not delete the sign-in, the browser is told to", async () => {
  loginFails = true; assert.deepEqual((await call("close", u)).body, { closed: true, loginDeleted: false }); assert.ok(!docs.has(`users/${u}`));
});

test("a member with thousands of records is closed in small batches", async () => {
  for (let i = 0; i < 1300; i++) docs.set(`follows/f${i}`, { followerId: `z${i}`, targetId: u });
  assert.equal((await call("close", u)).status, 200); assert.ok(![...docs.keys()].some((p) => p.startsWith("follows/f")));
});

test("the download holds the member's data and nobody else's", async () => {
  const { sheets } = (await call("export", u)).body, all = JSON.stringify(sheets);
  assert.equal(sheets["Messages sent"].length, 1); assert.match(all, /from ann/); assert.match(all, /"mobile":"123"/); assert.equal(sheets.Posts.length, 3); assert.equal(sheets["Survey answers"].length, 1);
  assert.doesNotMatch(all, /from bob|secret note|on hers/);
  assert.equal((await call("export", "")).status, 401);
});

test("the summary matches what closing does", async () => {
  const s = (await call("summary", u)).body;
  assert.deepEqual([s.admin, s.posts, s.comments, s.connections, s.applications, s.jobs, s.chats, s.companies, s.blueprint], [false, 2, 4, 1, 1, 1, 1, ["Acme"], true]);
  assert.deepEqual(s.keepImages, ["https://x/keep.jpg"]);
});

test("every collection in the rules has been thought about", () => {
  const rules = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8"), code = readFileSync(new URL("../src/server/accountApi.ts", import.meta.url), "utf8");
  const personal = [...rules.matchAll(/^    match \/(\w+)\/\{/gm)].map((m) => m[1]);
  // removed_content keeps its copy for 180 days on purpose, as the Privacy Policy says.
  const none = ["removed_content", "taxonomy", "companyPicker", "company_categories", "pageCopy", "settings", "news"];
  for (const c of new Set(personal)) assert.ok(none.includes(c) || code.includes(`"${c}"`) || code.includes(`\`${c}/`), `${c} is new: add it to accountApi.ts, or to this list if it holds nothing about members`);
});
