import { describe, expect, it } from "vitest";
import { parseBoardFile, summarise } from "../../src/services/boardFile.js";
import { loadOriginal, saveOriginal } from "../../src/services/original.js";
import sample from "../../src/data/sample-board.json";

const text = (change) => { const d = structuredClone(sample); change?.(d); return JSON.stringify(d); };

describe("board data file checks", () => {
  it("accepts the export shape without altering it", () => {
    expect(parseBoardFile(text())).toEqual(sample);
    expect(summarise(sample)).toBe("11 tasks, 2 sprints, 0 ideas and 0 comments");
  });
  it("rejects files that could write outside the board", () => {
    expect(() => parseBoardFile(text((d) => { d.collections.members = { "a@b.in": { role: "editor" } }; }))).toThrow("unexpected section");
    expect(() => parseBoardFile(text((d) => { d.docs["members/a@b.in"] = { role: "editor" }; }))).toThrow("unexpected entry");
    expect(() => parseBoardFile(text((d) => { d.collections.tasks["a/b/c"] = { title: "x" }; }))).toThrow("invalid record");
  });
  it("rejects damaged or empty files", () => {
    expect(() => parseBoardFile("{")).toThrow("valid JSON");
    expect(() => parseBoardFile("[]")).toThrow("board data file");
    expect(() => parseBoardFile(text((d) => { d.collections.tasks = {}; }))).toThrow("no tasks");
    expect(() => parseBoardFile(text((d) => { delete d.collections.tasks["sample-1"].title; }))).toThrow("needs a title");
    expect(() => parseBoardFile(text((d) => { delete d.docs["config/board"]; }))).toThrow("settings");
  });
});

describe("local original copy", () => {
  it("saves and restores, and drops a stale copy if saving fails", () => {
    const m = new Map();
    const storage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
    expect(loadOriginal(storage)).toBeNull();
    expect(saveOriginal(sample, storage)).toBe(true);
    expect(loadOriginal(storage)).toEqual(sample);
    expect(saveOriginal(sample, { ...storage, setItem: () => { throw new Error("full"); } })).toBe(false);
    expect(loadOriginal(storage)).toBeNull();
  });
});
