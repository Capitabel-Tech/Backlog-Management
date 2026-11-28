import { describe, expect, it } from "vitest";
import { LocalStore } from "../../src/services/localBackend.js";
import { addComment, removeComment, saveTaskChanges } from "../../src/services/taskOps.js";
import { planTaskUpdate, validateTask } from "../../src/utils/tasks.js";

const task = { title: "A", owner: "Unassigned", start: "2026-12-01", end: "2026-12-10", desc: "", commentCount: 0 };
const store = () => new LocalStore({ storage: null, seed: { tasks: { t: { ...task } } } });
const read = async (s) => (await s.doc("tasks/t").get()).data();

describe("saving a task", () => {
  it("separates real conflicts from safe changes", () => {
    expect(planTaskUpdate(task, { ...task, owner: "Devesh" }, { title: "B" })).toEqual({ patch: { title: "B" }, conflicts: [] });
    expect(planTaskUpdate(task, { ...task, title: "C" }, { title: "B" })).toEqual({ patch: {}, conflicts: ["title"] });
    expect(planTaskUpdate(task, { ...task, title: "B" }, { title: "B" })).toEqual({ patch: {}, conflicts: [] });
  });
  it("keeps another person's newer change to a different field", async () => {
    const s = store();
    await s.doc("tasks/t").update({ owner: "Devesh" });
    await saveTaskChanges(s, "t", task, { title: "B" });
    expect(await read(s)).toMatchObject({ title: "B", owner: "Devesh" });
  });
  it("saves nothing at all when any field conflicts", async () => {
    const s = store();
    await s.doc("tasks/t").update({ owner: "Devesh" });
    await expect(saveTaskChanges(s, "t", task, { title: "B", owner: "Founders" })).rejects.toThrow("Someone else changed Owner");
    expect(await read(s)).toMatchObject({ title: "A", owner: "Devesh" });
  });
  it("refuses dates that cross after two separate edits, and deleted tasks", async () => {
    const s = store();
    await s.doc("tasks/t").update({ end: "2026-12-02" });
    await expect(saveTaskChanges(s, "t", task, { start: "2026-12-05" })).rejects.toThrow("End date");
    await s.doc("tasks/t").delete();
    await expect(saveTaskChanges(s, "t", task, { title: "B" })).rejects.toThrow("deleted");
  });
  it("rejects effort outside the range the database allows", () => {
    expect(validateTask({ title: "x", effort: 101 }, {})).toBe("Effort must be between 0 and 100.");
    expect(validateTask({ title: "x", effort: -1 }, {})).toBe("Effort must be between 0 and 100.");
    expect(validateTask({ title: "x", effort: 8 }, {})).toBeNull();
  });
});

describe("comment counts", () => {
  const comment = (body) => ({ taskId: "t", body, by: "u", at: "2026-11-28" });
  it("stay correct when actions happen at the same time", async () => {
    const s = store();
    await Promise.all([addComment(s, comment("1")), addComment(s, comment("2")), addComment(s, comment("3"))]);
    expect((await read(s)).commentCount).toBe(3);
    const first = (await s.collection("comments").get()).docs[0].id;
    await Promise.all([removeComment(s, first, "t"), removeComment(s, first, "t")]);
    expect((await read(s)).commentCount).toBe(2);
    expect((await s.collection("comments").get()).size).toBe(2);
  });
  it("adds nothing if the task is gone", async () => {
    const s = store();
    await s.doc("tasks/t").delete();
    await expect(addComment(s, comment("x"))).rejects.toThrow("deleted");
    expect((await s.collection("comments").get()).size).toBe(0);
  });
});
