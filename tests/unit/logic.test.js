import { describe, expect, it } from "vitest";
import { addDays, day, fmt } from "../../src/utils/dates.js";
import { backlogItems, inProgressCount, isLate, prRank, sortBacklog, sprintItems, sprintName, validateTask } from "../../src/utils/tasks.js";
import seed from "../../src/data/sample-board.json";

const tasks = Object.entries(seed.collections.tasks).map(([id, d]) => ({ id, ...d }));
const config = seed.docs["config/board"];

describe("sample data", () => {
  it("covers what the board needs", () => {
    expect(tasks).toHaveLength(11);
    expect(tasks.filter((t) => t.type === "Milestone")).toHaveLength(2);
    expect(config.sprints).toHaveLength(2);
    expect(config).toMatchObject({ currentSprint: "S1", wipLimit: 3 });
    expect(tasks.every((t) => t.title.startsWith("Sample"))).toBe(true);
  });
});

describe("dates", () => {
  it("formats and shifts dates in UTC like the artifact", () => {
    expect(fmt("2026-11-30")).toBe("30 Nov");
    expect(fmt(null)).toBe("—");
    expect(addDays("2026-11-28", 7)).toBe("2026-12-05");
    expect(day("1970-01-02")).toBe(1);
  });
});

describe("task rules", () => {
  it("ranks priorities and flags late work", () => {
    expect([prRank("P0"), prRank("P3"), prRank(undefined)]).toEqual([0, 3, 9]);
    expect(isLate({ status: "todo", end: "2026-11-01" }, "2026-11-27")).toBe(true);
    expect(isLate({ status: "done", end: "2026-11-01" }, "2026-11-27")).toBe(false);
    expect(Boolean(isLate({ status: "todo", end: null }, "2026-11-27"))).toBe(false);
  });
  it("splits sprint vs backlog exactly as the artifact did", () => {
    const s = sprintItems(tasks, config), b = backlogItems(tasks, config);
    expect(s.every((t) => t.sprint === "S1" && t.type !== "Milestone")).toBe(true);
    expect(b.some((t) => t.sprint === "S1")).toBe(false);
    expect(s.length + b.length).toBe(9); // 11 tasks − 2 milestones, none done
    expect(inProgressCount(tasks, config)).toBe(1);
    expect(sprintName(config, "S2")).toBe("Sprint 2");
    expect(sprintName(config, null)).toBe("Unscheduled");
  });
  it("sorts the backlog by priority, effort or start", () => {
    const rows = [{ priority: "P2", effort: 1, start: "2026-12-01" }, { priority: "P0", effort: 8, start: null }, { priority: "P0", effort: 2, start: "2026-11-01" }];
    expect(sortBacklog([...rows], "priority").map((r) => r.effort)).toEqual([2, 8, 1]);
    expect(sortBacklog([...rows], "effort").map((r) => r.effort)).toEqual([1, 2, 8]);
    expect(sortBacklog([...rows], "start").map((r) => r.start)).toEqual(["2026-11-01", "2026-12-01", null]);
  });
  it("validates the drawer like the artifact", () => {
    const ctx = { wasInProgress: false, wipCount: 3, wipLimit: 3, currentSprint: "S1" };
    expect(validateTask({ title: "" }, ctx)).toBe("Give the task a title.");
    expect(validateTask({ title: "x", start: "2026-12-02", end: "2026-12-01" }, ctx)).toBe("End date is before the start date.");
    expect(validateTask({ title: "x", status: "in_progress", sprint: "S1" }, ctx)).toBe("In Progress is at its limit of 3.");
    expect(validateTask({ title: "x", status: "in_progress", sprint: "S2" }, ctx)).toBeNull();
    expect(validateTask({ title: "x", status: "in_progress", sprint: "S1" }, { ...ctx, wasInProgress: true })).toBeNull();
  });
});
