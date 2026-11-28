/**
 * Security-rules tests. Run on your machine (needs Java 11+):
 *   npm run test:rules
 * It builds the rules with a test owner and runs these tests inside the Firestore emulator.
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";

let env;
const task = (over = {}) => ({ title: "T", epic: "Sales App", type: "Feature", priority: "P2", effort: 3, owner: "Unassigned", sprint: null, status: "todo", start: null, end: null, desc: "", commentCount: 0, ...over });
const comment = (over = {}) => ({ taskId: "t1", body: "ok", by: "contrib", at: "2026-11-27", ...over });
const idea = (over = {}) => ({ text: "x", source: "Sales team", by: "contrib", at: "2026-11-27", status: "new", ...over });
const config = { currentSprint: "S1", wipLimit: 3, sprints: [] };
const ctx = (uid, email, verified = true, provider = "password") => env.authenticatedContext(uid, { email, email_verified: verified, firebase: { sign_in_provider: provider } }).firestore();

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: "pulse-rules-test", firestore: { rules: readFileSync("firebase/firestore.rules", "utf8") } });
});
afterAll(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await db.doc("members/viewer").set({ email: "viewer@test.in", role: "viewer" });
    await db.doc("members/contrib").set({ email: "contrib@test.in", role: "contributor" });
    await db.doc("members/editor").set({ email: "editor@test.in", role: "editor" });
    await db.doc("tasks/t1").set(task());
    await db.doc("config/board").set(config);
    await db.doc("comments/c1").set(comment({ body: "hi" }));
  });
});

describe("access by role", () => {
  it("strangers and unverified emails see nothing", async () => {
    await assertFails(env.unauthenticatedContext().firestore().doc("tasks/t1").get());
    await assertFails(ctx("x", "stranger@test.in").doc("tasks/t1").get());
    await assertFails(ctx("v", "viewer@test.in", false).doc("tasks/t1").get());
  });
  it("viewers read only", async () => {
    const db = ctx("viewer", "viewer@test.in");
    await assertSucceeds(db.doc("tasks/t1").get());
    await assertFails(db.doc("tasks/t1").update({ status: "done" }));
    await assertFails(db.collection("ideas").add(idea({ by: "viewer" })));
  });
  it("contributors edit tasks/ideas/comments but not config or deletes", async () => {
    const db = ctx("contrib", "contrib@test.in");
    await assertSucceeds(db.doc("tasks/t1").update({ status: "in_progress" }));
    await assertSucceeds(db.collection("ideas").add(idea()));
    await assertSucceeds(db.collection("comments").add(comment()));
    await assertFails(db.collection("comments").add(comment({ by: "someone-else" })));
    await assertSucceeds(db.doc("comments/c1").delete()); // own comment
    await assertFails(db.doc("config/board").update({ wipLimit: 9 }));
    await assertFails(db.doc("tasks/t1").delete());
    await assertFails(db.doc("members/contrib").update({ role: "editor" })); // no self-promotion
  });
  it("editors and owners manage the board, but nobody writes team records from the browser", async () => {
    for (const [uid, email] of [["editor", "editor@test.in"], ["owner", "owner@test.in"]]) {
      const db = ctx(uid, email);
      await assertSucceeds(db.doc("config/board").update({ wipLimit: 4 }));
      await assertFails(db.doc("members/new-uid").set({ email: "new@test.in", role: "viewer" }));
      await assertFails(db.doc("members/viewer").delete());
    }
    await assertSucceeds(ctx("editor", "editor@test.in").doc("tasks/t1").delete());
  });
  it("only the owner can list the team; people can read their own membership", async () => {
    await assertSucceeds(ctx("viewer", "viewer@test.in").doc("members/viewer").get());
    await assertFails(ctx("viewer", "viewer@test.in").doc("members/editor").get());
    await assertFails(ctx("editor", "editor@test.in").collection("members").get());
    await assertSucceeds(ctx("owner", "owner@test.in").collection("members").get());
  });
  it("membership belongs to one account, its invited email, and password sign-in", async () => {
    await assertFails(ctx("other-uid", "viewer@test.in").doc("tasks/t1").get());
    await assertFails(ctx("viewer", "changed@test.in").doc("tasks/t1").get());
    await assertFails(ctx("viewer", "viewer@test.in", true, "google.com").doc("tasks/t1").get());
    await assertFails(ctx("owner", "owner@test.in", true, "google.com").doc("tasks/t1").get());
  });
});

describe("data checks and tightened access", () => {
  const contrib = () => ctx("contrib", "contrib@test.in");
  it("rejects invalid task values and extra fields", async () => {
    const db = contrib();
    await assertSucceeds(db.collection("tasks").add(task({ start: "2026-12-01", end: "2026-12-02", effort: null })));
    for (const bad of [{ status: "finished" }, { priority: "P9" }, { owner: "Nobody" }, { epic: "Other" }, { title: "" }, { effort: "3" }, { effort: -1 },
      { commentCount: -1 }, { start: "tomorrow" }, { start: "2026-12-02", end: "2026-12-01" }, { extra: true }]) {
      await assertFails(db.doc("tasks/t1").update(bad));
    }
    await assertFails(db.collection("tasks").add({ title: "only a title" }));
  });
  it("limits how ideas are created and changed", async () => {
    const db = contrib();
    await assertFails(db.collection("ideas").add(idea({ by: "someone-else" })));
    await assertFails(db.collection("ideas").add(idea({ status: "promoted" })));
    await db.doc("ideas/i1").set(idea());
    await assertFails(db.doc("ideas/i1").update({ text: "rewritten" }));
    await assertSucceeds(db.doc("ideas/i1").update({ status: "promoted", taskId: "t1" }));
  });
  it("checks board settings even for editors", async () => {
    const db = ctx("editor", "editor@test.in");
    await assertFails(db.doc("config/board").update({ wipLimit: 0 }));
    await assertFails(db.doc("config/board").update({ wipLimit: "3" }));
    await assertFails(db.doc("config/other").set(config));
    await assertFails(db.doc("config/board").delete());
  });
  it("only members can write their own profile", async () => {
    const profile = (email) => ({ name: "N", avatarUrl: null, email, updatedAt: "2026-11-28" });
    await assertSucceeds(contrib().doc("profiles/contrib").set(profile("contrib@test.in")));
    await assertFails(contrib().doc("profiles/contrib").set(profile("editor@test.in")));
    await assertFails(contrib().doc("profiles/other").set(profile("contrib@test.in")));
    await assertFails(ctx("x", "stranger@test.in").doc("profiles/x").set(profile("stranger@test.in")));
  });
  it("removed or downgraded people cannot delete their old comments", async () => {
    for (const role of ["viewer", null]) {
      await env.withSecurityRulesDisabled(async (c) => {
        const ref = c.firestore().doc("members/contrib");
        await (role ? ref.set({ email: "contrib@test.in", role }) : ref.delete());
      });
      await assertFails(contrib().doc("comments/c1").delete());
    }
  });
});
