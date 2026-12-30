import test from "node:test";
import assert from "node:assert/strict";
import { approvedCaller } from "../src/server/caller";

const answer = () => { const r: any = { status(c: number) { r.code = c; return r; }, json(b: any) { r.body = b; return r; } }; return r; };
const deps = (getDoc: any) => ({ verifyToken: async () => ({ uid: "u1", email: "a@x.com", email_verified: true }), getDoc });

test("a server without database permission says so", async () => {
  const res = answer();
  const me = await approvedCaller(deps(async () => { throw Object.assign(new Error("7 PERMISSION_DENIED"), { code: 7 }); }), { headers: { authorization: "Bearer t" } } as any, res);
  assert.equal(me, null); assert.equal(res.code, 503); assert.equal(res.body.reason, "database-permission");
});
test("other database errors still reach the route", async () => {
  await assert.rejects(approvedCaller(deps(async () => { throw Object.assign(new Error("x"), { code: 14 }); }), { headers: {} } as any, answer()));
});
