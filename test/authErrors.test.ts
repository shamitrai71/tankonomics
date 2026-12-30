import test from "node:test";
import assert from "node:assert/strict";
import { authMessage } from "../src/lib/authErrors";

test("a wrong password and an unknown email read the same, so nobody can check who has an account", () => {
  assert.equal(authMessage({ code: "auth/wrong-password" }), authMessage({ code: "auth/user-not-found" }));
  assert.equal(authMessage({ code: "auth/invalid-credential" }), authMessage({ code: "auth/user-not-found" }));
});
test("closing the sign-in window is not an error", () => assert.equal(authMessage({ code: "auth/popup-closed-by-user" }), ""));
test("unknown errors never show Firebase's own text", () => {
  assert.doesNotMatch(authMessage({ code: "auth/strange", message: "Firebase: Error (auth/strange)." }), /firebase|auth\//i);
});
