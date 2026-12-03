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

describe("epics", () => {
  const contribDb = () => ctx("contrib", "contrib@test.in");
  const owner = () => ctx("owner", "owner@test.in");
  const list = (names) => ({ names });
  it("can be changed only by an owner, with a sensible list", async () => {
    for (const [uid, email] of [["viewer", "viewer@test.in"], ["contrib", "contrib@test.in"], ["editor", "editor@test.in"]]) {
      await assertFails(ctx(uid, email).doc("config/epics").set(list(["Mine"])));
    }
    await assertSucceeds(owner().doc("config/epics").set(list(["Sales App", "New area"])));
    await assertSucceeds(ctx("viewer", "viewer@test.in").doc("config/epics").get());
    await assertFails(owner().doc("config/epics").set(list([])));
    await assertFails(owner().doc("config/epics").set({ names: ["a"], extra: true }));
    await assertFails(owner().doc("config/epics").delete());
  });
  it("accepts tasks in listed epics only", async () => {
    await assertFails(contribDb().collection("tasks").add(task({ epic: "New area" })));
    await owner().doc("config/epics").set(list(["New area"]));
    await assertSucceeds(contribDb().collection("tasks").add(task({ epic: "New area" })));
    await assertFails(contribDb().collection("tasks").add(task({ epic: "Sales App" })));
    await assertFails(contribDb().doc("tasks/t1").update({ epic: "Proprietary indices" }));
    await assertSucceeds(contribDb().doc("tasks/t1").update({ status: "done" })); // old, unlisted epic stays editable
    await assertSucceeds(contribDb().doc("tasks/t1").update({ epic: "New area" }));
  });
  it("renames the list and many tasks in one batch", async () => {
    await env.withSecurityRulesDisabled(async (c) => {
      for (let i = 0; i < 80; i++) await c.firestore().doc("tasks/many" + i).set(task());
    });
    const db = owner(), batch = db.batch();
    batch.set(db.doc("config/epics"), list(["Field app"]));
    for (let i = 0; i < 80; i++) batch.update(db.doc("tasks/many" + i), { epic: "Field app" });
    await assertSucceeds(batch.commit());
  });
  it("refuses the whole batch from someone who isn't an owner", async () => {
    const db = ctx("editor", "editor@test.in"), batch = db.batch();
    batch.set(db.doc("config/epics"), list(["Taken over"]));
    batch.update(db.doc("tasks/t1"), { epic: "Taken over" });
    await assertFails(batch.commit());
  });
});

describe("appointed owners", () => {
  const boss = () => ctx("boss", "boss@test.in");
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (c) => { await c.firestore().doc("members/boss").set({ email: "boss@test.in", role: "owner" }); });
  });
  it("can use the board, manage epics and see the team", async () => {
    await assertSucceeds(boss().doc("tasks/t1").update({ status: "done" }));
    await assertSucceeds(boss().doc("config/board").update({ wipLimit: 5 }));
    await assertSucceeds(boss().doc("config/epics").set({ names: ["Sales App"] }));
    await assertSucceeds(boss().collection("members").get());
  });
  it("still can't write team records from the browser", async () => {
    await assertFails(boss().doc("members/new").set({ email: "n@test.in", role: "owner" }));
    await assertFails(boss().doc("members/viewer").update({ role: "owner" }));
  });
  it("loses access with a different account or email", async () => {
    await assertFails(ctx("boss", "changed@test.in").doc("config/epics").set({ names: ["x"] }));
    await assertFails(ctx("other", "boss@test.in").doc("tasks/t1").get());
  });
});
