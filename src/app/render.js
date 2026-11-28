import { VIEWS } from "../config/constants.js";
import { state } from "../state/store.js";
import { $ } from "../utils/dom.js";
import { backlogItems, sprintItems } from "../utils/tasks.js";
import { renderTimeline } from "../pages/timeline.js";
import { renderBacklog } from "../pages/backlog.js";
import { renderBoard } from "../pages/board.js";
import { renderIdeas } from "../pages/ideas.js";

export function current() { const h = location.hash.slice(1); return VIEWS.includes(h) ? h : "timeline"; }

export function route() {
  const v = current();
  for (const x of VIEWS) { $("#v-" + x).hidden = x !== v; }
  document.querySelectorAll(".tabs a").forEach((a) => { if (a.dataset.v === v) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  render();
}

export function render() {
  const inSprint = sprintItems(state.tasks, state.config);
  const backlog = backlogItems(state.tasks, state.config);
  $("#c-backlog").textContent = backlog.length;
  $("#c-board").textContent = inSprint.filter((t) => t.status !== "done").length;
  $("#c-ideas").textContent = state.ideas.filter((i) => i.status === "new").length;
  const v = current();
  try {
    if (v === "timeline") renderTimeline(); else if (v === "backlog") renderBacklog(backlog); else if (v === "board") renderBoard(inSprint); else renderIdeas();
  } catch (e) {
    console.error(e);
    const root = $("#v-" + v);
    if (root) root.replaceChildren(Object.assign(document.createElement("div"), { className: "panel empty", textContent: "This view hit an error and couldn't be drawn. Reload the page; if it keeps happening, tell the board admin." }));
  }
}
