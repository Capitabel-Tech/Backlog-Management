import { PRIORITIES, TYPES } from "../config/constants.js";
import { state } from "../state/store.js";
import { $, el } from "../utils/dom.js";
import { fmt } from "../utils/dates.js";
import { isLate, sortBacklog, sprintName } from "../utils/tasks.js";
import { emptyMsg, seg } from "../components/common.js";
import { openTask } from "../components/drawer.js";
import { save } from "../services/data.js";

const bf = { epic: "", type: "", priority: "", unscheduled: false, sort: "priority" };

export function renderBacklog(items) {
  const root = $("#v-backlog"); root.replaceChildren();
  if (bf.epic && !state.epics.includes(bf.epic)) bf.epic = ""; // renamed or deleted while filtered
  const sel = (key, opts, label) => {
    const s = el("select", { "aria-label": label, onchange: (e) => { bf[key] = e.target.value; renderBacklog(items); } }, el("option", { value: "", text: label }));
    for (const o of opts) { const op = el("option", { value: o, text: o }); if (bf[key] === o) op.selected = true; s.append(op); } return s;
  };
  root.append(el("div", { class: "toolbar" },
    el("div", { class: "group" }, sel("epic", state.epics, "All epics"), sel("type", TYPES.filter((t) => t !== "Milestone"), "All types"), sel("priority", PRIORITIES, "All priorities"),
      el("label", { class: "muted" }, el("input", { type: "checkbox", checked: bf.unscheduled, onchange: (e) => { bf.unscheduled = e.target.checked; renderBacklog(items); } }), " Unscheduled only")),
    el("div", { class: "group" }, el("span", { class: "muted", text: "Sort" }), seg([["priority", "Priority"], ["effort", "Effort"], ["start", "Start date"]], bf.sort, (s) => { bf.sort = s; renderBacklog(items); }),
      state.canWrite ? el("button", { class: "btn primary", onclick: () => openTask(null), text: "New task" }) : null)));
  let rows = items.filter((t) => (!bf.epic || t.epic === bf.epic) && (!bf.type || t.type === bf.type) && (!bf.priority || t.priority === bf.priority) && (!bf.unscheduled || !t.sprint));
  rows = sortBacklog(rows, bf.sort);
  const p = el("div", { class: "panel" });
  p.append(el("p", { class: "muted", style: "margin:0 0 8px", text: `Everything not in the current sprint (${sprintName(state.config, state.config.currentSprint)}) and not done. Pull the next item into the sprint when a slot frees up.` }));
  if (!rows.length) { p.append(emptyMsg(state.loaded ? "Nothing matches these filters." : "Loading the backlog…")); root.append(p); return; }
  const tbl = el("table"); tbl.append(el("thead", {}, el("tr", {}, ...["Priority", "Task", "Epic", "Type", "Effort", "Owner", "Sprint", "Dates", ""].map((h) => el("th", { text: h })))));
  const tb = el("tbody");
  for (const t of rows) {
    const pull = state.canWrite ? el("button", { class: "btn", onclick: (e) => { e.stopPropagation(); save(t.id, { sprint: state.config.currentSprint, status: "todo" }); }, text: "Pull into sprint" }) : "";
    tb.append(el("tr", { class: "click", onclick: () => openTask(t.id) },
      el("td", {}, el("span", { class: "chip p-" + t.priority, text: t.priority || "—" })),
      el("td", {}, el("div", { text: t.title }), isLate(t) ? el("span", { class: "chip p-P0", text: "Late" }) : null),
      el("td", { class: "muted", text: t.epic || "" }), el("td", { text: t.type || "" }), el("td", { class: "num", text: t.effort ?? "—" }),
      el("td", { text: t.owner || "Unassigned" }), el("td", { text: sprintName(state.config, t.sprint) }),
      el("td", { class: "muted", text: t.start ? fmt(t.start) + " – " + fmt(t.end) : "Not scheduled" }), el("td", {}, pull)));
  }
  tbl.append(tb); p.append(el("div", { class: "table-wrap" }, tbl)); root.append(p);
}
