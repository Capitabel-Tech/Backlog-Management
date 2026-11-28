import { PRIORITIES } from "../config/constants.js";
import { today } from "./dates.js";
export const prRank = (p) => (PRIORITIES.indexOf(p) < 0 ? 9 : PRIORITIES.indexOf(p));
export const isLate = (t, now = today()) => t.status !== "done" && t.end && t.end < now;
export const sprintName = (config, id) => { const s = (config.sprints || []).find((x) => x.id === id); return s ? s.name : (id || "Unscheduled"); };
/** Items shown on the Active Work board and in the Backlog (same rules as the original). */
export const sprintItems = (tasks, config) => tasks.filter((t) => t.sprint === config.currentSprint && t.type !== "Milestone");
export const backlogItems = (tasks, config) => tasks.filter((t) => t.sprint !== config.currentSprint && t.status !== "done" && t.type !== "Milestone");
export const inProgressCount = (tasks, config) => tasks.filter((x) => x.sprint === config.currentSprint && x.status === "in_progress").length;
/** Backlog sort exactly as the artifact did it. */
export function sortBacklog(rows, sort) {
  return rows.sort((a, b) => sort === "effort" ? ((a.effort || 99) - (b.effort || 99) || prRank(a.priority) - prRank(b.priority)) :
    sort === "start" ? ((a.start || "9999").localeCompare(b.start || "9999")) : (prRank(a.priority) - prRank(b.priority) || (a.effort || 99) - (b.effort || 99)));
}
const comparable = (v) => (v === "" || v === undefined ? null : v);
/** Decides what a save may write: fields someone else changed since `base` are conflicts, not overwrites. */
export function planTaskUpdate(base, current, changes) {
  const patch = {}, conflicts = [];
  for (const [k, mine] of Object.entries(changes)) {
    const theirs = comparable(current[k]);
    if (theirs === comparable(mine)) continue; // already that value
    if (theirs !== comparable(base[k])) conflicts.push(k); else patch[k] = mine;
  }
  return { patch, conflicts };
}
/** Validation used by the task drawer before saving. Returns an error message or null. */
export function validateTask(v, { wasInProgress, wipCount, wipLimit, currentSprint }) {
  if (!v.title) return "Give the task a title.";
  if (v.effort != null && !(v.effort >= 0 && v.effort <= 100)) return "Effort must be between 0 and 100.";
  if (v.start && v.end && v.end < v.start) return "End date is before the start date.";
  if (v.status === "in_progress" && !wasInProgress && v.sprint === currentSprint && wipCount >= (wipLimit || 3)) return `In Progress is at its limit of ${wipLimit || 3}.`;
  return null;
}
