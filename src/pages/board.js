import { STATUS } from "../config/constants.js";
import { state } from "../state/store.js";
import { $, el } from "../utils/dom.js";
import { fmt } from "../utils/dates.js";
import { inProgressCount, isLate, prRank } from "../utils/tasks.js";
import { emptyMsg } from "../components/common.js";
import { openTask } from "../components/drawer.js";
import { save, setConfig } from "../services/data.js";
import { render } from "../app/render.js";

export function renderBoard(items) {
  const root = $("#v-board"); root.replaceChildren();
  const sprints = state.config.sprints || [];
  const sprintSel = el("select", { "aria-label": "Current sprint", disabled: !state.isEditor, onchange: (e) => setConfig({ currentSprint: e.target.value }) });
  for (const s of sprints) { const o = el("option", { value: s.id, text: `${s.name} · ${fmt(s.start)}–${fmt(s.end)}` }); if (s.id === state.config.currentSprint) o.selected = true; sprintSel.append(o); }
  const wip = el("input", { type: "number", min: "1", max: "20", value: String(state.config.wipLimit || 3), style: "width:64px", "aria-label": "Work-in-progress limit", disabled: !state.isEditor,
    onchange: (e) => { const n = Math.max(1, Math.min(20, parseInt(e.target.value, 10) || 3)); setConfig({ wipLimit: n }); } });
  const s = sprints.find((x) => x.id === state.config.currentSprint);
  root.append(el("div", { class: "toolbar" },
    el("div", { class: "group" }, el("span", { class: "muted", text: "Sprint" }), sprintSel, s && s.goal ? el("span", { class: "muted", text: "Goal: " + s.goal }) : null),
    el("div", { class: "group" }, el("span", { class: "muted", text: "In Progress limit" }), wip, state.isEditor ? null : el("span", { class: "muted", text: "(editors change these)" }))));
  const flash = el("div", { class: "flash", role: "status" }); root.append(flash);
  const limit = state.config.wipLimit || 3;
  const board = el("div", { class: "board" });
  for (const [k, label] of STATUS) {
    const list = items.filter((t) => t.status === k).sort((a, b) => prRank(a.priority) - prRank(b.priority));
    const over = k === "in_progress" && list.length > limit;
    const col = el("div", { class: "col" + (over ? " over" : ""), "data-status": k });
    col.append(el("h3", {}, label, el("span", { class: "wip", text: k === "in_progress" ? `${list.length} / ${limit}` : String(list.length) })));
    if (!list.length) col.append(el("div", { class: "muted", style: "font-size:12px", text: k === "todo" ? (state.loaded ? "Nothing left to start. Pull from the backlog." : "Loading…") : "Empty" }));
    for (const t of list) {
      const sel = el("select", { "aria-label": "Move " + t.title, disabled: !state.canWrite, onclick: (e) => e.stopPropagation(), onchange: (e) => move(t, e.target.value, flash) });
      for (const [sk, sl] of STATUS) { const o = el("option", { value: sk, text: sl }); if (sk === t.status) o.selected = true; sel.append(o); }
      const card = el("div", { class: "card", draggable: String(state.canWrite), onclick: () => openTask(t.id), ondragstart: (e) => { e.dataTransfer.setData("text/plain", t.id); } },
        el("div", { class: "t", text: t.title }),
        el("div", { class: "meta" }, el("span", { class: "chip p-" + t.priority, text: t.priority }), el("span", { text: t.owner || "Unassigned" }),
          t.end ? el("span", { text: "due " + fmt(t.end) }) : null, isLate(t) ? el("span", { class: "chip p-P0", text: "Late" }) : null, t.commentCount ? el("span", { text: t.commentCount + (t.commentCount === 1 ? " comment" : " comments") }) : null),
        sel);
      col.append(card);
    }
    col.addEventListener("dragover", (e) => { if (state.canWrite) { e.preventDefault(); col.classList.add("drag"); } });
    col.addEventListener("dragleave", () => col.classList.remove("drag"));
    col.addEventListener("drop", (e) => { e.preventDefault(); col.classList.remove("drag"); const id = e.dataTransfer.getData("text/plain"); const t = state.tasks.find((x) => x.id === id); if (t) move(t, k, flash); });
    board.append(col);
  }
  root.append(board);
  if (!items.length && state.loaded) root.append(emptyMsg("No tasks in this sprint yet. Pull items in from the Backlog."));
}

export function move(t, to, flash) {
  if (t.status === to) return;
  if (to === "in_progress") {
    const n = inProgressCount(state.tasks, state.config);
    if (n >= (state.config.wipLimit || 3)) { flash.textContent = `In Progress is at its limit of ${state.config.wipLimit || 3}. Move something to In Review or Done first.`; renderBoardLater(); return; }
  }
  flash.textContent = ""; save(t.id, { status: to });
}
function renderBoardLater() { setTimeout(() => { const f = $("#v-board .flash"); const msg = f ? f.textContent : ""; render(); const g = $("#v-board .flash"); if (g) g.textContent = msg; }, 0); }
