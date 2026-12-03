// @vitest-environment node
// The real server logic against in-memory stand-ins for Firebase. No network, accounts or emails.
import { describe, expect, it } from "vitest";
import { createTeamHandler } from "../../server/handler.js";
import { readSettings, setupEmailSender } from "../../server/deps.js";
import { teamRequest } from "../../src/services/teamApi.js";

const OWNER = "owner@test.in";
const quiet = { error: () => {} };
const err = (code) => Object.assign(new Error(code), { code });

function world({ failEmail = false } = {}) {
  const users = new Map(), docs = new Map(), sent = [], revoked = [], updates = [];
  let next = 0, clock = Date.parse("2026-11-28T10:00:00Z");
  const tokens = {
    owner: { uid: "owner-uid", email: OWNER, email_verified: true, firebase: { sign_in_provider: "password" } },
    editor: { uid: "ed", email: "editor@test.in", email_verified: true, firebase: { sign_in_provider: "password" } },
    unverifiedOwner: { uid: "x", email: OWNER, email_verified: false, firebase: { sign_in_provider: "password" } },
    googleOwner: { uid: "g", email: OWNER, email_verified: true, firebase: { sign_in_provider: "google.com" } },
    appointed: { uid: "boss-uid", email: "boss@test.in", email_verified: true, firebase: { sign_in_provider: "password" } },
  };
  const auth = {
    verifyIdToken: async (t, checkRevoked) => { if (!checkRevoked) throw new Error("must check revocation"); if (!tokens[t]) throw err("auth/argument-error"); return tokens[t]; },
    getUserByEmail: async (email) => { const u = [...users.values()].find((x) => x.email === email); if (!u) throw err("auth/user-not-found"); return u; },
    createUser: async (props) => { const u = { uid: `u${++next}`, providerData: [], ...props }; users.set(u.uid, u); return u; },
    updateUser: async (uid, props) => { if (!users.has(uid)) throw err("auth/user-not-found"); updates.push([uid, props]); Object.assign(users.get(uid), props); },
    revokeRefreshTokens: async (uid) => { revoked.push(uid); },
  };
  const db = { collection: (c) => ({ doc: (id) => {
    const key = `${c}/${id}`;
    return {
      get: async () => ({ exists: docs.has(key), data: () => docs.get(key) }),
      set: async (v) => { docs.set(key, { ...v }); }, update: async (v) => { docs.set(key, { ...docs.get(key), ...v }); }, delete: async () => { docs.delete(key); },
    };
  } }) };
  const state = { failEmail };
  const deps = { auth, db, ownerEmails: [OWNER], sendSetupEmail: async (email) => { if (state.failEmail) throw err("QUOTA_EXCEEDED"); sent.push(email); } };
  const handle = createTeamHandler(() => deps, { log: quiet, now: () => new Date(clock) });
  const call = (payload, token = "owner") => handle({ method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: payload });
  return { handle, call, users, docs, sent, revoked, updates, state, wait: (ms) => { clock += ms; } };
}
const invite = (over = {}) => ({ action: "invite", email: "new@test.in", role: "contributor", name: "New Person", ...over });

describe("who may use the team API", () => {
  it("rejects missing, bad and non-owner sign-ins without changing anything", async () => {
    const w = world();
    expect((await w.handle({ method: "POST", headers: { "content-type": "application/json" }, body: invite() })).status).toBe(401);
    expect((await w.call(invite(), "forged")).status).toBe(401);
    for (const who of ["editor", "unverifiedOwner", "googleOwner"]) expect((await w.call(invite(), who)).status).toBe(403);
    expect([w.users.size, w.docs.size, w.sent.length]).toEqual([0, 0, 0]);
  });
  it("rejects wrong methods, types and requests", async () => {
    const w = world();
    expect((await w.handle({ method: "GET", headers: {} })).status).toBe(405);
    expect((await w.handle({ method: "POST", headers: { "content-type": "text/plain", authorization: "Bearer owner" } })).status).toBe(415);
    for (const bad of ["{", { action: "constructor" }, { action: "deleteEverything" }, null]) expect((await w.call(bad)).status).toBe(400);
  });
  it("says when the server isn't configured, without details", async () => {
    const handle = createTeamHandler(() => { throw new Error("secret path C:/key.json"); }, { log: quiet });
    const out = await handle({ method: "POST", headers: { "content-type": "application/json", authorization: "Bearer x" }, body: {} });
    expect(out.status).toBe(503);
    expect(JSON.stringify(out.json)).not.toContain("key.json");
  });
});

describe("inviting", () => {
  it("creates an account with an unknown random password, a membership by uid, and sends the email", async () => {
    const w = world();
    const out = await w.call(invite({ email: "  New@Test.in " }));
    expect(out).toEqual({ status: 200, json: { uid: "u1", emailSent: true } });
    expect(w.users.get("u1")).toMatchObject({ email: "new@test.in", emailVerified: false, displayName: "New Person" });
    expect(w.users.get("u1").password.length).toBeGreaterThan(30);
    expect(w.docs.get("members/u1")).toMatchObject({ email: "new@test.in", role: "contributor", addedBy: "owner-uid" });
    expect(w.sent).toEqual(["new@test.in"]);
    expect(JSON.stringify([out, [...w.docs]])).not.toContain(w.users.get("u1").password);
  });
  it("takes over an account someone else may have made with that email", async () => {
    const w = world();
    w.users.set("squat", { uid: "squat", email: "new@test.in", password: "attacker-password", emailVerified: false, providerData: [{ providerId: "password" }, { providerId: "other.com" }] });
    await w.call(invite());
    expect(w.users.get("squat").password).not.toBe("attacker-password");
    expect(w.updates[0][1].providersToUnlink).toEqual(["other.com"]);
    expect(w.revoked).toEqual(["squat"]);
  });
  it("validates input, protects owners, and refuses duplicates without resetting their password", async () => {
    const w = world();
    for (const bad of [{ email: "nope" }, { email: "a/b@c.in" }, { role: "superuser" }, { email: OWNER }]) expect((await w.call(invite(bad))).status).toBe(400);
    await w.call(invite());
    const password = w.users.get("u1").password;
    expect((await w.call(invite({ role: "editor" }))).status).toBe(409);
    expect(w.users.get("u1").password).toBe(password);
    expect(w.docs.get("members/u1").role).toBe("contributor");
  });
  it("keeps the member if the email fails, and limits resending", async () => {
    const w = world({ failEmail: true });
    expect((await w.call(invite())).json).toEqual({ uid: "u1", emailSent: false });
    expect(w.docs.get("members/u1").inviteSentAt).toBeNull();
    expect((await w.call({ action: "resend", uid: "u1" })).status).toBe(502);
    w.state.failEmail = false;
    expect((await w.call({ action: "resend", uid: "u1" })).status).toBe(200);
    expect((await w.call({ action: "resend", uid: "u1" })).status).toBe(429);
    w.wait(61_000);
    expect((await w.call({ action: "resend", uid: "u1" })).status).toBe(200);
    expect((await w.call({ action: "resend", uid: "stranger" })).status).toBe(404);
  });
});

describe("roles and removal", () => {
  it("changes a role, then removes access and disables the account; re-inviting restores it with a new password", async () => {
    const w = world();
    await w.call(invite());
    expect((await w.call({ action: "role", uid: "u1", role: "viewer" })).status).toBe(200);
    expect(w.docs.get("members/u1").role).toBe("viewer");
    const before = w.users.get("u1").password;
    expect((await w.call({ action: "remove", uid: "u1" })).json).toEqual({ uid: "u1", accountDisabled: true });
    expect(w.docs.has("members/u1")).toBe(false);
    expect(w.users.get("u1").disabled).toBe(true);
    expect((await w.call({ action: "role", uid: "u1", role: "editor" })).status).toBe(404);
    await w.call(invite());
    expect(w.users.get("u1")).toMatchObject({ disabled: false });
    expect(w.users.get("u1").password).not.toBe(before);
  });
  it("won't remove the caller, and clears old email-keyed entries", async () => {
    const w = world();
    expect((await w.call({ action: "remove", uid: "owner-uid" })).status).toBe(400);
    w.docs.set("members/old@test.in", { role: "editor" });
    expect((await w.call({ action: "remove", uid: "old@test.in" })).status).toBe(200);
    expect(w.docs.size).toBe(0);
  });
});

describe("settings and email sending", () => {
  const env = { VITE_FIREBASE_PROJECT_ID: "p", VITE_FIREBASE_API_KEY: "k", VITE_OWNER_EMAILS: OWNER };
  it("needs a service account for the same project, and never echoes a bad key", () => {
    expect(() => readSettings(env)).toThrow("No service account");
    expect(() => readSettings({ ...env, FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ project_id: "other" }) })).toThrow("different Firebase project");
    expect(() => readSettings({ ...env, FIREBASE_SERVICE_ACCOUNT: "PRIVATE-TEXT" })).toThrow(/^The service account key isn't valid JSON\.$/);
    expect(readSettings({ ...env, FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ project_id: "p" }) }).ownerEmails).toEqual([OWNER]);
  });
  it("asks Firebase for a password-setup email and reports failures", async () => {
    const requests = [];
    await setupEmailSender({ apiKey: "k", appUrl: "" }, async (url, o) => { requests.push([url, JSON.parse(o.body)]); return { ok: true }; })("a@b.in");
    expect(requests[0][0]).toContain("accounts:sendOobCode?key=k");
    expect(requests[0][1]).toEqual({ requestType: "PASSWORD_RESET", email: "a@b.in" });
    await expect(setupEmailSender({ apiKey: "k" }, async () => ({ ok: false, status: 400, json: async () => ({ error: { message: "QUOTA_EXCEEDED" } }) }))("a@b.in")).rejects.toMatchObject({ code: "QUOTA_EXCEEDED" });
  });
  it("browser client sends the token and shows server messages", async () => {
    let seen;
    await teamRequest(async () => "tok", { action: "resend", uid: "u" }, async (url, o) => { seen = [url, o.headers.Authorization]; return { ok: true, json: async () => ({}) }; });
    expect(seen).toEqual(["/api/team", "Bearer tok"]);
    await expect(teamRequest(async () => "t", {}, async () => ({ ok: false, json: async () => ({ error: "Only the board owner can manage the team." }) }))).rejects.toThrow("Only the board owner");
    await expect(teamRequest(async () => "t", {}, async () => ({ ok: false, json: async () => { throw new Error("html"); } }))).rejects.toThrow("isn't available");
  });
});

describe("owners are equal", () => {
  const appoint = (w) => w.docs.set("members/boss-uid", { email: "boss@test.in", role: "owner" });
  it("lets any owner give, change and remove Owner access", async () => {
    const w = world(); appoint(w);
    expect((await w.call(invite({ role: "owner" }), "appointed")).status).toBe(200);
    expect(w.docs.get("members/u1").role).toBe("owner");
    expect((await w.call({ action: "role", uid: "u1", role: "viewer" }, "appointed")).status).toBe(200);
    expect((await w.call({ action: "role", uid: "u1", role: "owner" }, "appointed")).status).toBe(200);
    expect((await w.call({ action: "remove", uid: "u1" }, "appointed")).status).toBe(200);
  });
  it("won't let owners change or remove themselves, or touch a permanent owner", async () => {
    const w = world(); appoint(w);
    expect((await w.call({ action: "role", uid: "boss-uid", role: "viewer" }, "appointed")).status).toBe(400);
    expect((await w.call({ action: "remove", uid: "boss-uid" }, "appointed")).status).toBe(400);
    expect((await w.call(invite({ email: OWNER, role: "viewer" }), "appointed")).status).toBe(400);
    expect(w.docs.get("members/boss-uid").role).toBe("owner");
  });
  it("ignores an owner entry that belongs to a different email", async () => {
    const w = world();
    w.docs.set("members/boss-uid", { email: "someone-else@test.in", role: "owner" });
    expect((await w.call(invite(), "appointed")).status).toBe(403);
  });
});
