import { describe, expect, it } from "vitest";
import { resolveRole } from "../../src/services/firebaseBackend.js";

const database = (docs, seen = []) => ({ doc: (path) => ({ get: async () => { seen.push(path); return { exists: path in docs, data: () => docs[path] }; } }) });
const person = ({ claim = true, provider = "password", uid = "u1", email = "a@b.in" } = {}) => {
  const calls = []; let current = claim;
  return { calls, uid, email, emailVerified: true, getIdTokenResult: async () => ({ claims: { email_verified: current }, signInProvider: provider }), getIdToken: async (force) => { calls.push(force); current = true; } };
};
const member = { "members/u1": { email: "a@b.in", role: "viewer" } };

describe("access after sign-in", () => {
  it("looks up membership by account id", async () => {
    const seen = [];
    expect(await resolveRole(database(member, seen), person())).toEqual({ role: "viewer" });
    expect(seen).toEqual(["members/u1"]);
  });
  it("gives nothing to another account, a changed email, or an old email-keyed entry", async () => {
    expect(await resolveRole(database(member), person({ uid: "u2" }))).toMatchObject({ role: null, reason: "not_member" });
    expect(await resolveRole(database(member), person({ email: "other@b.in" }))).toMatchObject({ role: null, reason: "not_member" });
    expect(await resolveRole(database({ "members/a@b.in": { role: "editor" } }), person())).toMatchObject({ role: null, reason: "not_member" });
  });
  it("treats an appointed owner as an owner, and others not", async () => {
    expect(await resolveRole(database({ "members/u1": { email: "a@b.in", role: "owner" } }), person())).toEqual({ role: "editor", owner: true });
    expect(await resolveRole(database(member), person())).not.toHaveProperty("owner");
  });
  it("requires a password sign-in and a verified email", async () => {
    expect(await resolveRole(database(member), person({ provider: "google.com" }))).toEqual({ role: null, reason: "password_required" });
    expect(await resolveRole(database(member), { email: "a@b.in", emailVerified: false })).toEqual({ role: null, reason: "unverified" });
  });
  it("refreshes an out-of-date sign-in token, and leaves a current one alone", async () => {
    const stale = person({ claim: false }), fresh = person();
    expect(await resolveRole(database(member), stale)).toEqual({ role: "viewer" });
    await resolveRole(database(member), fresh);
    expect(stale.calls).toEqual([true]);
    expect(fresh.calls).toEqual([]);
  });
});
