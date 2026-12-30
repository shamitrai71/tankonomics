/** The real firestore.rules against each fault in docs/SECURITY_FIXES.md: refused for an attacker, allowed for normal use. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Rules, Time, type Auth } from "./rulesEngine";

const rules = new Rules(readFileSync(new URL("../firestore.rules", import.meta.url), "utf8"));
const now = new Time(2_000), old = new Time(1_000);
const who = (uid: string, email = `${uid}@x.com`, verified = true): Auth => ({ uid, token: { email, email_verified: verified } });
const ann = who("ann"), bob = who("bob"), cat = who("cat"), owner = who("own"), boss = who("boss", "esraigroup@gmail.com"), wait = who("wait"), out = null;
const person = (uid: string, more = {}) => ({ uid, displayName: uid, photoURL: "", createdAt: old, updatedAt: old, status: "approved", isPro: false, isPublic: true, companyId: "acme", company: "Acme", ...more });

function world(more: Record<string, any> = {}) {
  return new Map<string, any>(Object.entries({
    "users/ann": person("ann"), "users/bob": person("bob"), "users/cat": person("cat", { companyId: "" }), "users/own": person("own"), "users/wait": person("wait", { status: "pending" }),
    "user_private/ann": { email: "ann@x.com", savedJobs: [] },
    "companies/acme": { name: "Acme", ownerUid: "own", status: "approved", plan: "premium" }, "companies/plain": { name: "Plain", ownerUid: "own", status: "approved", plan: "free" }, "companies/noplan": { name: "No plan", ownerUid: "own", status: "approved" }, "companies/waiting": { name: "Waiting", ownerUid: "own", status: "pending", plan: "premium" }, "companies/other": { name: "Other", ownerUid: "zed", status: "approved" },
    "connections/ann_bob": { userIds: ["ann", "bob"], status: "accepted", requesterId: "ann", createdAt: old },
    "groups/pub": { name: "Pub", creatorUid: "bob", createdAt: old, admins: [], memberCount: 1, status: "approved", isPrivate: false },
    "groups/priv": { name: "Priv", creatorUid: "bob", createdAt: old, admins: [], memberCount: 1, status: "approved", isPrivate: true },
    "groups/new": { name: "New", creatorUid: "ann", createdAt: old, admins: [], memberCount: 1, status: "pending" },
    "group_members/priv_bob": { groupId: "priv", userUid: "bob", role: "creator", joinedAt: old },
    "group_members/priv_ann": { groupId: "priv", userUid: "ann", role: "pending", status: "pending", joinedAt: old },
    "groups/priv/posts/p": { groupId: "priv", content: "secret", authorUid: "bob", createdAt: old },
    "groups/priv/posts/p/comments/c": { content: "secret", authorUid: "bob", createdAt: old },
    "jobs/j": { title: "T", description: "D", companyName: "Acme", companyId: "acme", creatorUid: "own", status: "open" },
    "resumes/ann": { userUid: "ann", fullName: "Ann" },
    "job_matches/m": { userUid: "ann", companyOwnerUid: "own", status: "applied" },
    "chats/ann_bob": { participants: ["ann", "bob"], lastMessageAt: old },
    "notifications/n": { recipientUid: "ann", title: "x", read: false },
    "surveys/s": { question: "Q", options: [{ text: "a", votes: 1 }, { text: "b", votes: 0 }], totalVotes: 1 },
    "posts/p": { content: "Hi", authorUid: "bob", createdAt: old, likesCount: 0, commentsCount: 0, reactions: {} },
    ...more,
  }));
}
type Op = "get" | "list" | "create" | "update" | "delete";
const can = (op: Op, path: string, auth: Auth, next?: any, w = world()) => {
  const before = w.get(path);
  return rules.check(op, path, auth, w, op === "update" ? { ...before, ...next } : next, now);
};
const drop = (o: any, ...k: string[]) => Object.fromEntries(Object.entries(o).filter(([x]) => !k.includes(x)));
const yes = (v: boolean, m: string) => assert.equal(v, true, `should be allowed: ${m}`);
const no = (v: boolean, m: string) => assert.equal(v, false, `should be refused: ${m}`);

test("1 sign-up can't grant paid, founder or confirmed status", () => {
  const w = world(); w.delete("users/ann");
  const fresh = { ...drop(person("ann", { status: "pending" })), createdAt: now, updatedAt: now, bio: "", skills: [], badges: [], socialLinks: {}, profileLabels: {}, jobTitle: "", industrySegment: "", companyId: "", company: "" };
  yes(can("create", "users/ann", ann, fresh, w), "ordinary sign-up");
  for (const bad of [{ isPro: true }, { isFounder: true }, { isVerifiedByCompany: true }, { status: "approved" }, { email: "ann@x.com" }, { founderSince: old }])
    no(can("create", "users/ann", ann, { ...fresh, ...bad }, w), JSON.stringify(bad));
  for (const bad of [{ isPro: true }, { isFounder: true }, { status: "approved", isPro: true }]) no(can("update", "users/ann", ann, bad), `later: ${JSON.stringify(bad)}`);
  yes(can("update", "users/ann", ann, { bio: "Hello", updatedAt: now }), "editing a profile");
  yes(can("update", "users/ann", boss, { isPro: true, updatedAt: now }), "admin grants paid");
});

test("2 only the approved owner acts for a company", () => {
  const post = (uid: string, more = {}) => ({ content: "Hi", authorUid: uid, createdAt: now, likesCount: 0, audience: "connections", ...more });
  const as = { companyId: "acme", companyName: "Acme", companyLogo: "" };
  yes(can("create", "posts/x", ann, post("ann")), "own post");
  yes(can("create", "posts/x", owner, post("own", as)), "owner posts as company");
  no(can("create", "posts/x", ann, post("ann", as)), "employee posts as company");
  no(can("create", "posts/x", ann, post("ann", { companyName: "Acme" })), "company name without the company");
  no(can("create", "posts/x", owner, post("own", { companyId: "other", companyName: "Other" })), "owner of another company");
  const w = world({ "group_members/pub_ann": { groupId: "pub", userUid: "ann", role: "member", status: "approved" }, "group_members/pub_own": { groupId: "pub", userUid: "own", role: "member", status: "approved" } });
  const gp = (uid: string, more = {}) => ({ groupId: "pub", ...post(uid, more) });
  yes(can("create", "groups/pub/posts/x", ann, gp("ann"), w), "own group post");
  no(can("create", "groups/pub/posts/x", ann, gp("ann", as), w), "employee in a group as company");
  yes(can("create", "groups/pub/posts/x", owner, gp("own", as), w), "owner in a group as company");
  const event = (uid: string, more = {}) => ({ title: "E", date: "2027-01-01", organizerUid: uid, createdAt: now, ...more });
  no(can("create", "events/x", ann, event("ann", as)), "employee's event"); no(can("create", "events/x", ann, event("ann")), "event without a company");
  yes(can("create", "events/x", owner, event("own", as)), "owner's event"); yes(can("create", "events/x", boss, event("boss")), "admin's event");
  no(can("create", "events/x", owner, event("own", { ...as, isFeatured: true })), "featuring your own event");
  const survey = (uid: string, more = {}) => ({ question: "Q", options: [{ text: "a", votes: 0 }, { text: "b", votes: 0 }], authorUid: uid, totalVotes: 0, createdAt: now, ...more });
  no(can("create", "surveys/x", ann, survey("ann", as)), "employee's survey"); yes(can("create", "surveys/x", owner, survey("own", as)), "owner's survey");
  const topic = (uid: string, more = {}) => ({ title: "T", content: "C", categoryIds: [], authorUid: uid, authorName: uid, replyCount: 0, companyId: "", companyName: "", companyLogo: "", createdAt: now, ...more });
  no(can("create", "forum_topics/x", ann, topic("ann")), "a member's topic without a premium company"); yes(can("create", "forum_topics/x", owner, topic("own", as)), "premium company's topic"); yes(can("create", "forum_topics/x", boss, topic("boss")), "admin's topic"); no(can("create", "forum_topics/x", ann, topic("ann", as)), "employee's topic as company");
  const job = { title: "T", description: "D", companyName: "Acme", companyId: "acme", companyLogo: "", creatorUid: "own", createdAt: now };
  yes(can("create", "jobs/x", owner, job), "owner's job"); no(can("create", "jobs/x", ann, { ...job, creatorUid: "ann" }), "employee's job"); no(can("create", "jobs/x", owner, { ...job, creatorEmail: "o@x.com" }), "email on a job");
});

test("3 a company's confirmation ends when the person moves", () => {
  const ok = { isVerifiedByCompany: true, verifiedByCompanyId: "acme", verifiedByCompanyName: "Acme", verifiedAt: old, verifiedByUid: "own" };
  const w = world({ "users/ann": person("ann", ok) }), base = w.get("users/ann");
  const save = (next: any, a = ann) => rules.check("update", "users/ann", a, w, next, now);
  no(save({ ...base, companyId: "other" }), "moving and keeping the mark");
  yes(save({ ...drop(base, "verifiedByCompanyId", "verifiedByCompanyName", "verifiedAt", "verifiedByUid"), companyId: "other", isVerifiedByCompany: false }), "moving and losing the mark");
  yes(save({ ...base, bio: "x" }), "editing while confirmed");
  yes(can("update", "users/ann", owner, { ...ok, verifiedAt: now, updatedAt: now }), "owner confirms staff");
  no(can("update", "users/ann", ann, ok), "confirming yourself");
  no(can("update", "users/cat", owner, ok), "owner confirms someone else's staff");
  no(can("update", "users/ann", owner, { ...ok, bio: "changed" }), "owner edits a profile");
  yes(save({ ...drop(base, "verifiedByCompanyId", "verifiedByCompanyName", "verifiedAt", "verifiedByUid"), isVerifiedByCompany: false }, owner), "owner removes the mark");
});

test("4 claims are filed by the server only", () => {
  no(can("create", "company_claims/x", ann, { companyId: "acme", userUid: "ann", justification: "x", emailDomainMatches: true }), "claim from the browser");
});

test("5 founding admins need a confirmed email", () => {
  const fake = who("evil", "esraigroup@gmail.com", false), w = world();
  no(can("update", "companies/acme", fake, { ownerUid: "evil" }, w), "unconfirmed admin email");
  no(can("create", "admins/evil", fake, { email: "x" }), "making yourself admin");
  no(can("create", "admins/ann", ann, { email: "x" }), "member makes themselves admin");
  yes(can("update", "companies/acme", boss, { ownerUid: "ann" }), "real admin");
  yes(can("create", "admins/boss", boss, { email: "x" }), "founding admin's own record");
  no(can("get", "admins/boss", ann), "member reads admin emails");
});

test("6 private details are private", () => {
  no(can("get", "user_private/ann", bob), "another member"); no(can("list", "user_private/ann", bob), "listing");
  yes(can("get", "user_private/ann", ann), "own details"); yes(can("get", "user_private/ann", boss), "admin");
  yes(can("get", "users/ann", bob), "public profile"); no(can("get", "users/ann", wait), "account waiting for approval"); no(can("get", "users/ann", out), "signed out"); yes(can("get", "users/wait", wait), "own record while waiting");
  yes(can("update", "user_private/ann", ann, { savedJobs: ["j"], updatedAt: now }), "saving a job"); no(can("update", "user_private/ann", ann, { email: "bob@x.com" }), "someone else's email"); no(can("update", "user_private/ann", ann, { aiUsage: { month: "x", count: 0 } }), "resetting the AI count");
  no(can("update", "users/ann", ann, { email: "ann@x.com" }), "putting an email back on a profile");
  const legacy = world({ "users/ann": person("ann", { email: "ann@x.com", savedJobs: [], aiUsage: {} }) });
  yes(rules.check("update", "users/ann", ann, legacy, { ...person("ann"), updatedAt: now }, now), "moving old details out");
  no(can("create", "posts/x", ann, { content: "Hi", authorUid: "ann", createdAt: now, audience: "connections", authorEmail: "ann@x.com" }), "email on a post");
});

test("7 a join request does not open a private group", () => {
  for (const p of ["groups/priv/posts/p", "groups/priv/posts/p/comments/c"]) { no(can("get", p, ann), `${p} while waiting`); no(can("get", p, cat), `${p} as an outsider`); yes(can("get", p, bob), `${p} as creator`); yes(can("get", p, boss), `${p} as admin`); }
  const w = world({ "group_members/priv_ann": { groupId: "priv", userUid: "ann", role: "member", status: "approved" } });
  yes(can("get", "groups/priv/posts/p", ann, undefined, w), "after approval");
});

test("8 the two people in a chat never change", () => {
  no(can("update", "chats/ann_bob", ann, { participants: ["ann", "bob", "cat"] }), "adding a third"); yes(can("update", "chats/ann_bob", ann, { lastMessage: "x", lastMessageAt: now, updatedAt: now }), "last message");
  no(can("get", "chats/ann_bob", cat), "outsider");
});

test("9 only the server writes alerts", () => {
  no(can("create", "notifications/x", ann, { recipientUid: "bob", title: "Claim approved" }), "false alert");
  yes(can("update", "notifications/n", ann, { read: true, updatedAt: now }), "marking as read"); no(can("update", "notifications/n", ann, { title: "y" }), "rewriting"); no(can("update", "notifications/n", bob, { read: true }), "someone else's");
});

test("12 chats and connections need consent", () => {
  const conn = (a: string, b: string, me: string, more = {}) => ({ userIds: [a, b], status: "pending", requesterId: me, createdAt: now, ...more });
  yes(can("create", "connections/ann_cat", ann, conn("ann", "cat", "ann")), "request"); no(can("create", "connections/ann_cat", ann, conn("ann", "cat", "ann", { status: "accepted" })), "already accepted");
  no(can("create", "connections/random", ann, conn("ann", "cat", "ann")), "a second record"); no(can("create", "connections/bob_cat", ann, conn("bob", "cat", "ann")), "for other people");
  const w = world({ "connections/ann_cat": conn("ann", "cat", "ann") });
  no(can("update", "connections/ann_cat", ann, { status: "accepted" }, w), "accepting your own request"); yes(can("update", "connections/ann_cat", cat, { status: "accepted", updatedAt: now }, w), "other person accepts");
  const declined = world({ "connections/ann_cat": conn("ann", "cat", "ann", { status: "rejected" }) });
  no(can("delete", "connections/ann_cat", ann, undefined, declined), "clearing a refusal to ask again");
  const chat = (a: string, b: string, more = {}) => ({ participants: [a, b], createdAt: now, lastMessageAt: now, ...more }), none = world(); none.delete("chats/ann_bob");
  yes(can("create", "chats/ann_bob", ann, chat("ann", "bob"), none), "with a connection"); no(can("create", "chats/ann_cat", ann, chat("ann", "cat")), "with a stranger");
  no(can("create", "chats/ann_cat", ann, chat("ann", "cat"), w), "while the request waits");
  yes(can("create", "chats/ann_own", owner, chat("ann", "own", { matchId: "m" })), "through a job match"); no(can("create", "chats/ann_cat", ann, chat("ann", "cat", { matchId: "m" })), "someone else's match");
  yes(can("create", "chats/ann_boss", boss, chat("ann", "boss")), "admin");
  const m = { jobId: "j", jobTitle: "T", companyId: "acme", companyName: "Acme", resumeId: "ann", userUid: "ann", userName: "Ann", status: "applied", createdAt: now, coverNote: null };
  yes(can("create", "job_matches/x", ann, { ...m, companyOwnerUid: "own" }), "application"); no(can("create", "job_matches/x", ann, { ...m, companyOwnerUid: "cat" }), "false application to reach a stranger");
});

test("13 blocking works both ways", () => {
  const msg = (uid: string) => ({ senderId: uid, content: "Hi", createdAt: now });
  yes(can("create", "chats/ann_bob/messages/x", bob, msg("bob")), "before");
  const w = world({ "blocks/ann_bob": { blockerUid: "ann", blockedUid: "bob" } });
  no(can("create", "chats/ann_bob/messages/x", bob, msg("bob"), w), "blocked person"); no(can("create", "chats/ann_bob/messages/x", ann, msg("ann"), w), "person who blocked");
  yes(can("create", "blocks/ann_cat", ann, { blockerUid: "ann", blockedUid: "cat", updatedAt: now }), "blocking"); no(can("create", "blocks/bob_cat", ann, { blockerUid: "bob", blockedUid: "cat" }), "blocking for someone else");
  no(can("get", "blocks/ann_bob", bob, undefined, w), "learning who blocked you"); no(can("delete", "blocks/ann_bob", bob, undefined, w), "unblocking yourself"); yes(can("delete", "blocks/ann_bob", ann, undefined, w), "unblocking");
  const w2 = world({ "blocks/cat_ann": { blockerUid: "cat", blockedUid: "ann" } });
  no(can("create", "connections/ann_cat", ann, { userIds: ["ann", "cat"], status: "pending", requesterId: "ann", createdAt: now }, w2), "request to someone who blocked you");
  no(can("create", "reports/x", ann, { targetId: "bob", targetType: "profile", targetPath: "users/bob", reason: "spam", reporterUid: "ann", createdAt: now }), "a complaint without a deadline, straight from the browser");
  const w3 = world({ "reports/o": { status: "pending" }, "reports/d": { status: "resolved" }, "removed_content/r": { path: "posts/x" } });
  no(can("update", "reports/o", boss, { status: "dismissed" }, w3), "settling without telling anyone"); no(can("delete", "reports/o", boss, undefined, w3), "deleting an open complaint"); yes(can("delete", "reports/d", boss, undefined, w3), "deleting a settled one");
  yes(can("get", "reports/o", boss, undefined, w3), "admin"); no(can("get", "reports/o", ann, undefined, w3), "member");
  yes(can("get", "removed_content/r", boss, undefined, w3), "admin reads a copy"); no(can("get", "removed_content/r", ann, undefined, w3), "member reads a copy"); no(can("delete", "removed_content/r", boss, undefined, w3), "deleting a copy early");
});

test("14 only the server counts votes", () => {
  no(can("update", "surveys/s", ann, { totalVotes: 99 }), "changing totals"); no(can("create", "surveys/s/votes/ann", ann, { optionIndex: 0 }), "vote from the browser");
  no(can("create", "surveys/x", owner, { question: "Q", options: [{ text: "a", votes: 50 }, { text: "b", votes: 0 }], authorUid: "own", companyId: "acme", companyName: "Acme", totalVotes: 0 }), "starting with votes");
  yes(can("update", "surveys/s", boss, { isFeatured: true }), "admin"); yes(can("delete", "surveys/s", boss), "admin deletes");
  no(can("update", "posts/p", ann, { likesCount: 500 }), "inflating likes"); no(can("update", "posts/p", ann, { likesCount: 1, reactions: { like: 1 }, updatedAt: now }), "a like with no record of who");
});

test("15 groups need review and consent", () => {
  const g = (more = {}) => ({ name: "G", description: "", isPrivate: false, iconUrl: "", coverUrl: "", creatorUid: "ann", creatorName: "Ann", admins: [], memberCount: 1, status: "pending", createdAt: now, ...more });
  yes(can("create", "groups/x", ann, g()), "member's group waits"); no(can("create", "groups/x", ann, g({ status: "approved" })), "publishing without review"); no(can("create", "groups/x", cat, g({ creatorUid: "cat" })), "a member with no company"); yes(can("create", "groups/x", boss, g({ creatorUid: "boss", status: "approved" })), "admin's group");
  no(can("update", "groups/new", ann, { status: "approved" }), "approving your own group"); yes(can("update", "groups/new", boss, { status: "approved", updatedAt: now }), "admin approves"); yes(can("update", "groups/new", ann, { description: "x", updatedAt: now }), "creator edits");
  const j = (gid: string, uid: string, role: string, status?: string) => ({ groupId: gid, userUid: uid, role, joinedAt: now, ...(status ? { status } : {}) });
  yes(can("create", "group_members/pub_ann", ann, j("pub", "ann", "member", "approved")), "joining a public group"); no(can("create", "group_members/pub_own", ann, j("pub", "own", "member", "approved")), "adding someone else");
  const w = world(); w.delete("group_members/priv_ann");
  no(can("create", "group_members/priv_ann", ann, j("priv", "ann", "member", "approved"), w), "walking into a private group"); yes(can("create", "group_members/priv_ann", ann, j("priv", "ann", "pending", "pending"), w), "asking to join"); no(can("create", "group_members/priv_ann", ann, j("priv", "ann", "creator"), w), "claiming to be the creator");
  yes(can("create", "group_members/new_ann", ann, j("new", "ann", "creator")), "creator's own record");
  no(can("update", "group_members/priv_ann", ann, { status: "approved", role: "member" }), "approving yourself"); yes(can("update", "group_members/priv_ann", bob, { status: "approved", role: "member", joinedAt: now }), "group admin approves");
  yes(can("update", "groups/pub", ann, { memberCount: 2 }), "member count");
});

test("accounts waiting for approval can't take part", () => {
  for (const [p, d] of [["posts/x", { content: "Hi", authorUid: "wait", createdAt: now }], ["groups/x", { name: "G", creatorUid: "wait", createdAt: now, status: "pending" }], ["posts/p/comments/x", { content: "Hi", authorUid: "wait", createdAt: now }]] as const) no(can("create", p, wait, d), p);
  for (const p of ["posts/p", "jobs/j", "surveys/s", "companies/acme", "connections/ann_bob"]) no(can("get", p, wait), `reading ${p}`);
  yes(can("update", "users/wait", wait, { companyId: "other", company: "Other", jobTitle: "x", updatedAt: now }), "choosing a company while waiting");
});

test("19 who sees a feed post", () => {
  const post = (uid: string, more = {}) => ({ content: "Hi", authorUid: uid, createdAt: now, likesCount: 0, ...more });
  const acme = { companyId: "acme", companyName: "Acme" }, plain = { companyId: "plain", companyName: "Plain" };
  yes(can("create", "posts/x", ann, post("ann", { audience: "connections" })), "member to connections");
  no(can("create", "posts/x", ann, post("ann", { audience: "everyone" })), "member to everyone");
  no(can("create", "posts/x", ann, post("ann")), "no audience"); no(can("create", "posts/x", ann, post("ann", { audience: "public" })), "unknown audience");
  yes(can("create", "posts/x", owner, post("own", { ...acme, audience: "everyone" })), "premium company to everyone");
  no(can("create", "posts/x", owner, post("own", { audience: "everyone" })), "its owner, as a person, to everyone");
  no(can("create", "posts/x", owner, post("own", { ...plain, audience: "everyone" })), "free company to everyone"); yes(can("create", "posts/x", owner, post("own", { ...plain, audience: "connections" })), "free company to connections");
  yes(can("create", "posts/x", boss, post("boss", { audience: "everyone" })), "admin to everyone");
  // bob is connected to ann, not to cat
  const w = world({ "posts/c": { ...post("bob", { audience: "connections" }), createdAt: old, reactions: {} }, "posts/e": { ...post("bob", { audience: "everyone" }), createdAt: old }, "posts/c/comments/k": { content: "x", authorUid: "bob", createdAt: old } });
  for (const p of ["posts/c", "posts/p", "posts/c/comments/k"]) { yes(can("get", p, ann, undefined, w), `${p}: a connection`); yes(can("get", p, bob, undefined, w), `${p}: the author`); yes(can("get", p, boss, undefined, w), `${p}: an admin`); no(can("get", p, cat, undefined, w), `${p}: anyone else`); no(can("get", p, wait, undefined, w), `${p}: waiting for approval`); no(can("get", p, out, undefined, w), `${p}: signed out`); }
  yes(can("get", "posts/e", cat, undefined, w), "open post"); no(can("get", "posts/e", wait, undefined, w), "open post before approval");
  yes(can("list", "posts/e", cat, undefined, w), "listing open posts"); no(can("list", "posts/c", cat, undefined, w), "listing others' posts"); no(can("list", "posts/c", ann, undefined, w), "connections come from the server"); yes(can("list", "posts/c", bob, undefined, w), "listing your own");
  const c = (uid: string) => ({ content: "x", authorUid: uid, createdAt: now });
  yes(can("create", "posts/c/comments/n", ann, c("ann"), w), "a connection comments"); no(can("create", "posts/c/comments/n", cat, c("cat"), w), "a stranger comments");
  const like = { likesCount: 1, reactions: { like: 1 }, updatedAt: now };
  const rec = (uid: string) => ({ [`user_reactions/${uid}`]: { items: { posts_c: "like" }, kind: "posts", postId: "c", updatedAt: now } });
  const reacts = (uid: string, as: Auth) => rules.check("update", "posts/c", as, w, { ...w.get("posts/c"), ...like }, now, rec(uid));
  yes(reacts("ann", ann), "a connection reacts"); no(reacts("cat", cat), "a stranger reacts");
  no(can("update", "posts/c", bob, { audience: "everyone", updatedAt: now }, w), "opening a post later");
  const ended = world({ "posts/c": w.get("posts/c"), "connections/ann_bob": { userIds: ["ann", "bob"], status: "pending", requesterId: "ann", createdAt: old } });
  no(can("get", "posts/c", ann, undefined, ended), "a request not accepted yet");
});

test("20 who may add events, surveys, topics and jobs", () => {
  const made: Record<string, (co: any) => any> = {
    "events/x": (co) => ({ title: "E", date: "2027-01-01", organizerUid: "own", createdAt: now, ...co }),
    "surveys/x": (co) => ({ question: "Q", options: [{ text: "a", votes: 0 }, { text: "b", votes: 0 }], authorUid: "own", totalVotes: 0, createdAt: now, ...co }),
    "forum_topics/x": (co) => ({ title: "T", content: "C", categoryIds: [], authorUid: "own", replyCount: 0, createdAt: now, ...co }),
  };
  for (const [p, make] of Object.entries(made)) {
    yes(can("create", p, owner, make({ companyId: "acme" })), `${p}: premium`);
    for (const id of ["plain", "noplan", "waiting", "other", "", null, "missing"]) no(can("create", p, owner, make({ companyId: id })), `${p}: ${id}`);
    no(can("create", p, owner, make({})), `${p}: no company`);
  }
  const job = (companyId: any) => ({ title: "T", description: "D", companyName: "A", creatorUid: "own", createdAt: now, companyId });
  for (const id of ["acme", "plain", "noplan"]) yes(can("create", "jobs/x", owner, job(id)), `job: approved ${id}`);
  for (const id of ["waiting", "other", "", null, "missing"]) no(can("create", "jobs/x", owner, job(id)), `job: ${id}`);
  no(can("update", "companies/plain", owner, { plan: "premium" }), "an owner making their company premium");
});

test("20 one reaction per person, counted once", () => {
  const P = "posts/p", R = "user_reactions/ann", post = world().get(P);
  const rec = (items: any, postId = "p") => ({ items, kind: "posts", postId, updatedAt: now });
  // Both halves of the save have to be allowed.
  const save = (w: Map<string, any>, postNext: any, recNext: any, as: Auth = ann, r = R) =>
    rules.check("update", P, as, w, postNext, now, { [r]: recNext }) && rules.check(w.has(r) ? "update" : "create", r, as, w, recNext, now, { [P]: postNext });
  const liked = { ...post, likesCount: 1, reactions: { like: 1 } }, w = world();
  yes(save(w, liked, rec({ posts_p: "like" })), "first like");
  no(save(w, { ...post, likesCount: 2, reactions: { like: 2 } }, rec({ posts_p: "like" })), "counting twice");
  no(save(w, { ...post, likesCount: 1, reactions: { celebrate: 1 } }, rec({ posts_p: "like" })), "counting another kind");
  no(rules.check("create", R, ann, w, rec({ posts_p: "like" }), now), "a record without the count");
  no(save(w, liked, rec({ posts_p: "love" })), "unknown reaction"); no(save(w, liked, rec({ posts_p: "like", posts_q: "like" })), "two entries at once");
  no(save(w, liked, rec({ posts_p: "like" }), ann, "user_reactions/bob"), "someone else's record");
  const w2 = world({ [P]: liked, [R]: rec({ posts_p: "like", posts_old: "like" }) });
  no(save(w2, { ...liked, likesCount: 2, reactions: { like: 2 } }, rec({ posts_p: "like", posts_old: "like" })), "liking again");
  yes(save(w2, { ...liked, likesCount: 0, reactions: { like: 0 } }, rec({ posts_old: "like" })), "taking your like back");
  yes(save(w2, { ...liked, reactions: { like: 0, celebrate: 1 } }, rec({ posts_p: "celebrate", posts_old: "like" })), "changing your reaction");
  no(rules.check("update", P, bob, w2, { ...liked, likesCount: 0, reactions: { like: 0 } }, now), "removing someone else's like");
  yes(rules.check("update", P, ann, w2, { ...liked, commentsCount: 1 }, now), "commenting still counts");
  yes(can("get", R, ann, undefined, w2), "reading your own"); no(can("get", R, bob, undefined, w2), "reading another person's"); no(can("get", R, boss, undefined, w2), "an admin reading them");
  const n = world({ "news/n": { url: "u", title: "t", createdAt: old } });
  const nr = { items: { news_n: "insightful" }, kind: "news", postId: "n", updatedAt: now };
  yes(rules.check("update", "news/n", cat, n, { ...n.get("news/n"), likesCount: 1, reactions: { insightful: 1 } }, now, { "user_reactions/cat": nr }), "reacting to news");
  no(can("create", "posts/x", ann, { content: "Hi", authorUid: "ann", createdAt: now, audience: "connections", likesCount: 50 }), "starting with likes");
});

test("21 likes in groups", () => {
  const P = "groups/priv/posts/p", w = world({ "group_members/priv_ann": { groupId: "priv", userUid: "ann", role: "member", status: "approved", joinedAt: old } });
  yes(can("update", P, ann, { likes: ["ann"], likesCount: 1 }, w), "a member likes");
  no(can("update", P, ann, { likes: ["bob"], likesCount: 1 }, w), "liking for someone else"); no(can("update", P, ann, { likes: ["ann"], likesCount: 9 }, w), "wrong count"); no(can("update", P, ann, { likesCount: 1 }, w), "a count with no name");
  no(can("update", P, cat, { likes: ["cat"], likesCount: 1 }, w), "someone outside the group");
  w.set(P, { ...w.get(P), likes: ["ann", "own"], likesCount: 2 });
  yes(can("update", P, ann, { likes: ["own"], likesCount: 1 }, w), "taking it back"); no(can("update", P, ann, { likes: ["ann"], likesCount: 1 }, w), "removing another person"); no(can("update", P, ann, { likes: ["ann", "own", "ann"], likesCount: 3 }, w), "listed twice");
  yes(can("update", P, ann, { commentsCount: 1 }, w), "commenting");
});

test("agreement to the terms carries the server's time, and closed accounts are for admins", () => {
  yes(can("update", "user_private/ann", ann, { termsVersion: "26 January 2027", termsAcceptedAt: now, updatedAt: now }), "agreeing");
  no(can("update", "user_private/ann", ann, { termsVersion: "26 January 2027", termsAcceptedAt: old }), "backdating"); no(can("update", "user_private/ann", ann, { termsVersion: "26 January 2027" }), "no date");
  no(can("update", "user_private/ann", bob, { termsVersion: "x", termsAcceptedAt: now }), "for someone else");
  const w = world({ "user_private/ann": { email: "ann@x.com", termsVersion: "v1", termsAcceptedAt: old }, "closed_accounts/z": { name: "Z", email: "z@x.com" } });
  yes(can("update", "user_private/ann", ann, { savedJobs: ["j"], updatedAt: now }, w), "saving a job later"); yes(can("update", "user_private/ann", ann, { termsRemindedAt: now }, w), "seen the reminder"); no(can("update", "user_private/ann", ann, { termsAcceptedAt: now, termsVersion: null }, w), "removing the version");
  yes(can("get", "closed_accounts/z", boss, undefined, w), "admin"); no(can("get", "closed_accounts/z", ann, undefined, w), "member"); no(can("create", "closed_accounts/y", boss, { name: "Y" }, w), "written by a browser");
});
