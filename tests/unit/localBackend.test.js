import { describe, expect, it } from "vitest";
import { LocalStore, localUser, seedToStore } from "../../src/services/localBackend.js";

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("LocalStore (Firestore-compatible subset)", () => {
  it("seeds once, then persists across instances", async () => {
    const storage = memory();
    const a = new LocalStore({ storage, seed: seedToStore({ collections: { tasks: { t1: { title: "A" } } }, docs: { "config/board": { wipLimit: 3 } } }) });
    await a.doc("tasks/t1").update({ title: "B" });
    const b = new LocalStore({ storage, seed: { tasks: { t1: { title: "SEED" } } } });
    expect((await b.doc("tasks/t1").get()).data().title).toBe("B");
    expect((await b.doc("config/board").get()).exists).toBe(true);
  });

  it("supports add, update, delete, where + orderBy and live snapshots", async () => {
    const s = new LocalStore({ storage: memory() });
    const seen = [];
    const off = s.collection("comments").where("taskId", "==", "x").orderBy("at").onSnapshot((snap) => seen.push(snap.docs.map((d) => d.data().body)));
    await tick();
    const r1 = await s.collection("comments").add({ taskId: "x", body: "second", at: "2026-11-27T10:00:00Z" });
    await s.collection("comments").add({ taskId: "x", body: "first", at: "2026-11-27T09:00:00Z" });
    await s.collection("comments").add({ taskId: "y", body: "other", at: "2026-11-27T08:00:00Z" });
    await tick();
    expect(seen.at(-1)).toEqual(["first", "second"]);
    await s.doc(`comments/${r1.id}`).delete();
    await tick();
    expect(seen.at(-1)).toEqual(["first"]);
    off();
    await expect(s.doc("tasks/missing").update({ a: 1 })).rejects.toMatchObject({ code: "not-found" });
  });

  it("returns copies, so callers can't mutate stored data by accident", async () => {
    const s = new LocalStore({ storage: memory(), seed: { tasks: { t: { tags: ["a"] } } } });
    const d = (await s.doc("tasks/t").get()).data(); d.tags.push("b");
    expect((await s.doc("tasks/t").get()).data().tags).toEqual(["a"]);
  });

  it("local user is a single editor", async () => {
    const u = localUser();
    expect(await u.canEdit()).toBe(true);
    expect(await u.can("data.write")).toBe(true);
    expect((await u.profiles([await u.id()]))["local-user"].name).toMatch(/You/);
  });
});
