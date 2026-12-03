import { describe, expect, it } from "vitest";
import { EPICS } from "../../src/config/constants.js";
import { addEpic, deleteEpic, epicsFrom, pickEpic, renameEpic } from "../../src/services/epics.js";
import { LocalStore, seedToStore } from "../../src/services/localBackend.js";
import { parseBoardFile } from "../../src/services/boardFile.js";
import { exportBoard } from "../../src/services/backup.js";
import sample from "../../src/data/sample-board.json";

const store = () => new LocalStore({ storage: null, seed: seedToStore(sample) });
const names = async (s) => epicsFrom((await s.doc("config/epics").get()).data());
const inEpic = async (s, epic) => (await s.collection("tasks").where("epic", "==", epic).get()).size;

describe("epic list", () => {
  it("is the built-in list until someone changes it", () => {
    expect(epicsFrom(undefined)).toEqual(EPICS);
    expect(epicsFrom({ names: [] })).toEqual(EPICS);
    expect(pickEpic(["A", "B"], "Missing")).toBe("A");
    expect(pickEpic(["A", "B"], "Missing", "last")).toBe("B");
  });
  it("adds a tidied name and rejects empty, long or duplicate ones", async () => {
    const s = store();
    expect(await addEpic(s, "  New   area ")).toBe("New area");
    expect(await names(s)).toEqual([...EPICS, "New area"]);
    await expect(addEpic(s, "   ")).rejects.toThrow("name");
    await expect(addEpic(s, "x".repeat(61))).rejects.toThrow("60");
    await expect(addEpic(s, "SALES APP")).rejects.toThrow("already");
  });
  it("renames in place and moves every task with it", async () => {
    const s = store();
    const before = await inEpic(s, "Sales App");
    expect(before).toBeGreaterThan(1);
    expect(await renameEpic(s, "Sales App", "Field app")).toBe(before);
    expect((await names(s))[1]).toBe("Field app");
    expect([await inEpic(s, "Sales App"), await inEpic(s, "Field app")]).toEqual([0, before]);
    expect(await renameEpic(s, "Field app", "FIELD APP")).toBe(before); // changing capitals is allowed
    await expect(renameEpic(s, "FIELD APP", "Future releases")).rejects.toThrow("already");
    await expect(renameEpic(s, "Sales App", "Z")).rejects.toThrow("no longer exists");
  });
  it("deletes an epic without deleting tasks", async () => {
    const s = store();
    const total = (await s.collection("tasks").get()).size;
    const moving = await inEpic(s, "Sales App"), already = await inEpic(s, "Future releases");
    await expect(deleteEpic(s, "Sales App", "Sales App")).rejects.toThrow("another epic");
    await expect(deleteEpic(s, "Sales App", "Nowhere")).rejects.toThrow("another epic");
    expect(await deleteEpic(s, "Sales App", "Future releases")).toBe(moving);
    expect(await names(s)).not.toContain("Sales App");
    expect(await inEpic(s, "Future releases")).toBe(moving + already);
    expect((await s.collection("tasks").get()).size).toBe(total);
  });
  it("keeps at least one epic", async () => {
    const s = store();
    await s.doc("config/epics").set({ names: ["Only"] });
    await expect(deleteEpic(s, "Only", "Only")).rejects.toThrow("at least one");
  });
  it("travels with an exported board, and a damaged list is rejected", async () => {
    const s = store();
    await addEpic(s, "New area");
    const out = await exportBoard(s);
    expect(parseBoardFile(JSON.stringify(out)).docs["config/epics"].names).toContain("New area");
    for (const bad of [{ names: [] }, { names: [1] }, { names: ["a"], extra: 1 }]) {
      expect(() => parseBoardFile(JSON.stringify({ ...out, docs: { ...out.docs, "config/epics": bad } }))).toThrow("epic list");
    }
  });
});
