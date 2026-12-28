/** Run with: npx tsx --test test/search.test.ts   (stand-in Typesense and database; no accounts needed) */
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import http from "node:http";
import express from "express";
import { configFromEnv, createSearchRouter, scopedKey, type SearchDeps } from "../src/server/searchApi";
import { SEARCH_INDEX } from "../src/server/searchIndex";

const cols = new Map<string, Map<string, any>>(); const aliases = new Map<string, string>();
let failImport = false;
const typesense = http.createServer(async (req, res) => {
  let body = ""; for await (const c of req) body += c;
  const send = (c: number, v: any) => { res.statusCode = c; res.end(typeof v === "string" ? v : JSON.stringify(v)); };
  if (req.headers["x-typesense-api-key"] !== "ADMIN") return send(401, { message: "bad key" });
  const p = new URL(req.url!, "http://x").pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const name = aliases.get(p[1]) || p[1];
  if (p[0] === "aliases") {
    if (req.method === "PUT") { aliases.set(p[1], JSON.parse(body).collection_name); return send(200, {}); }
    return aliases.has(p[1]) ? send(200, { collection_name: aliases.get(p[1]) }) : send(404, {});
  }
  if (p.length === 1) { const d = JSON.parse(body); cols.set(d.name, new Map()); return send(201, d); }
  const c = cols.get(name); if (!c) return send(404, {});
  if (p.length === 2) { if (req.method === "DELETE") { cols.delete(name); return send(200, {}); } return send(200, { num_documents: c.size }); }
  if (p[3] === "import") return send(200, body.split("\n").map((l) => { const d = JSON.parse(l); if (failImport) return '{"success":false,"error":"bad field"}'; c.set(d.id, d); return '{"success":true}'; }).join("\n"));
  if (req.method === "POST") { const d = JSON.parse(body); c.set(d.id, d); return send(201, d); }
  if (req.method === "DELETE") return c.delete(p[3]) ? send(200, {}) : send(404, {});
  send(400, {});
});

const store: Record<string, Record<string, any>> = {};
let reads = 0;
const deps: SearchDeps = {
  verifyToken: async (t) => { const u: any = { boss: { uid: "boss" }, ann: { uid: "ann" }, pen: { uid: "pen" }, rej: { uid: "rej" }, old: { uid: "old" }, ghost: { uid: "ghost" },
    founderOk: { uid: "f1", email: "esraigroup@gmail.com", email_verified: true }, founderFake: { uid: "f2", email: "esraigroup@gmail.com", email_verified: false } }; if (!u[t]) throw new Error("bad"); return u[t]; },
  getDoc: async (c, id) => ({ id, exists: !!store[c]?.[id], data: store[c]?.[id] || {} }),
  getPage: async (c, afterId, n) => { const ids = Object.keys(store[c] || {}).sort(); const i = afterId ? ids.indexOf(afterId) + 1 : 0; const out = ids.slice(i, i + n); reads += out.length; return out.map((id) => ({ id, exists: true, data: store[c][id] })); },
};
let base = "", off = "", servers: http.Server[] = [];
const listen = (h: any) => new Promise<string>((r) => { const s = http.createServer(h).listen(0, () => r(`http://127.0.0.1:${(s.address() as any).port}`)); servers.push(s); });
const call = async (url: string, who?: string, body?: any) => { const r = await fetch(url, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...(who ? { Authorization: `Bearer ${who}` } : {}) }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json() as any }; };

before(async () => {
  await new Promise<void>((r) => typesense.listen(0, () => r()));
  const host = `http://127.0.0.1:${(typesense.address() as any).port}`;
  const app = express(); app.use(express.json()); app.use("/api/search", createSearchRouter({ host, adminKey: "ADMIN", searchKey: "SEARCHKEY" }, deps)); base = await listen(app) + "/api/search";
  const app2 = express(); app2.use("/api/search", createSearchRouter(null, deps)); off = await listen(app2) + "/api/search";
});
after(() => { typesense.close(); servers.forEach((s) => s.close()); });
beforeEach(() => {
  cols.clear(); aliases.clear(); failImport = false; reads = 0;
  for (const k of Object.keys(store)) delete store[k];
  store.admins = { boss: {} };
  store.users = { ann: { status: "approved" }, pen: { status: "pending" }, rej: { status: "rejected" }, old: {} };
});

test("settings: all three are needed", () => {
  assert.equal(configFromEnv({ TYPESENSE_HOST: "x", TYPESENSE_ADMIN_KEY: "a" } as any), null);
  assert.equal(configFromEnv({ TYPESENSE_HOST: "x.a1.typesense.net/", TYPESENSE_ADMIN_KEY: "a", TYPESENSE_SEARCH_KEY: "s" } as any)!.host, "https://x.a1.typesense.net");
});
test("scoped key has the documented layout", () => {
  const raw = Buffer.from(scopedKey("RN23GFr1s6jQ9kgSNg2O7fYcAUXU7127", { filter_by: "company_id:124", expires_at: 1906054106 }), "base64").toString();
  const json = '{"filter_by":"company_id:124","expires_at":1906054106}';
  assert.equal(raw, createHmac("sha256", "RN23GFr1s6jQ9kgSNg2O7fYcAUXU7127").update(json).digest("base64") + "RN23" + json);
});
test("only approved members get a key, and never the parent keys", async () => {
  for (const [who, code] of [["ann", 200], ["old", 200], ["boss", 200], ["founderOk", 200], ["pen", 403], ["rej", 403], ["ghost", 403], ["founderFake", 403], ["nobody", 401]] as const)
    assert.equal((await call(base + "/key", who)).status, code, who);
  assert.equal((await call(base + "/key")).status, 401);
  const { body } = await call(base + "/key", "ann");
  assert.ok(body.expiresAt - Date.now() / 1000 <= 3600);
  assert.ok(!JSON.stringify(body).includes("ADMIN") && !JSON.stringify(body).includes("SEARCHKEY"));
});
test("switched off: the app is told to use the old search", async () => {
  assert.deepEqual((await call(off + "/key")).body, { enabled: false });
  assert.equal((await call(off + "/rebuild", "boss", { collection: "companies" })).status, 409);
  assert.equal((await call(off + "/status", "boss")).body.enabled, false);
});
test("rebuild: 20,000 companies, private fields left out, alias switched, old copy removed", async () => {
  store.companies = {};
  for (let i = 0; i < 20000; i++) store.companies[`c-${String(i).padStart(5, "0")}`] = { name: `Company ${i}`, country: "India", email: "x@y.z", phone: "1", legalName: "L", registrationId: "U1", updatedAt: { seconds: i } };
  assert.equal((await call(base + "/rebuild", "ann", { collection: "companies" })).status, 403);
  const r = await call(base + "/rebuild", "boss", { collection: "companies" });
  assert.deepEqual([r.body.read, r.body.indexed, reads], [20000, 20000, 20000]);
  const first = aliases.get("companies")!; const doc = [...cols.get(first)!.values()][1];
  assert.deepEqual(Object.keys(doc).filter((k) => /mail|phone|legal|regist/i.test(k)), []);
  await new Promise((r) => setTimeout(r, 3));
  await call(base + "/rebuild", "boss", { collection: "companies" });
  assert.notEqual(aliases.get("companies"), first); assert.equal(cols.size, 1);
  assert.equal((await call(base + "/status", "boss")).body.indexes[0].count, 20000);
});
test("a failed rebuild keeps the previous index", async () => {
  store.companies = { a: { name: "A" } };
  await call(base + "/rebuild", "boss", { collection: "companies" }); const good = aliases.get("companies");
  failImport = true;
  assert.equal((await call(base + "/rebuild", "boss", { collection: "companies" })).status, 502);
  assert.equal(aliases.get("companies"), good); assert.equal(cols.size, 1);
});
test("sync copies from the database, removes what members must not find", async () => {
  store.groups = { g: { name: "Tank people", status: "approved" } };
  await call(base + "/rebuild", "boss", { collection: "groups" }); const c = cols.get(aliases.get("groups")!)!;
  store.groups.g.name = "New name";
  await call(base + "/sync", "ann", { collection: "groups", id: "g", name: "FAKE" }); assert.equal(c.get("g").title, "New name");
  store.groups.g.isPrivate = true; await call(base + "/sync", "ann", { collection: "groups", id: "g" }); assert.equal(c.has("g"), false);
  assert.equal((await call(base + "/sync", "ann", { collection: "groups", id: "gone" })).status, 200);
  assert.equal((await call(base + "/sync", "ann", { collection: "users", id: "ann" })).status, 400);
  assert.equal((await call(base + "/sync", "ann", { collection: "groups", id: "../x" })).status, 400);
  assert.equal((await call(base + "/sync", "pen", { collection: "groups", id: "g" })).status, 403);
  let last = 0; for (let i = 0; i < 62; i++) last = (await call(base + "/sync", "ann", { collection: "groups", id: "g" })).status; assert.equal(last, 429);
});
test("sync before the index is built is not an error", async () => {
  store.jobs = { j: { title: "Inspector" } };
  assert.equal((await call(base + "/sync", "old", { collection: "jobs", id: "j" })).status, 200);
});
test("what each index leaves out", () => {
  const def = (n: string) => SEARCH_INDEX.find((d) => d.collection === n)!;
  assert.equal(def("jobs").toDoc("1", { title: "T", status: "closed" }), null);
  assert.equal(def("groups").toDoc("1", { name: "G", status: "pending" }), null);
  assert.equal(def("companies").toDoc("1", { name: "C", status: "archived" }), null);
  assert.equal(def("posts").toDoc("1", { content: "c", audience: "connections" }), null); assert.equal(def("posts").toDoc("1", { content: "c" }), null);
  assert.equal("creatorEmail" in def("jobs").toDoc("1", { title: "T", creatorEmail: "a@b.c" })!, false);
  for (const d of SEARCH_INDEX) { // every field sent is declared, every searched field is indexed
    const doc = d.toDoc("1", { name: "n", title: "t", question: "q", content: "c", audience: "everyone", status: d.collection === "groups" ? "approved" : "open" })!;
    const names = new Set(d.fields.map((f) => f.name));
    for (const k of Object.keys(doc)) assert.ok(k === "id" || names.has(k), `${d.collection}.${k}`);
    for (const q of d.queryBy.split(",")) assert.ok(d.fields.find((f) => f.name === q)?.index !== false && names.has(q), q);
    assert.equal(d.queryBy.split(",").length, d.weights.split(",").length);
    assert.equal(typeof doc.sortAt, "number");
  }
});
