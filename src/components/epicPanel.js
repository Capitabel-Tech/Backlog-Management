// Manage epics (owners; and local mode). Add, rename, and delete with the tasks moved elsewhere.
import { state } from "../state/store.js";
import { $, el } from "../utils/dom.js";
import { db } from "../services/data.js";
import { addEpic, deleteEpic, MAX_EPIC_NAME, renameEpic } from "../services/epics.js";
import { STATUS_ALL } from "../config/constants.js";
import { closeDrawer, openTask } from "./drawer.js";

let off = null;
export function closeEpics() { if (off) { off(); off = null; } $("#drawer-root").replaceChildren(); }
addEventListener("keydown", (e) => { if (e.key === "Escape" && off) closeEpics(); });

const statusLabel = (status) => STATUS_ALL.find(([id]) => id === status)?.[1] || status;

/** Opens a task (or a new one, when id is null) from the epic list; "Back to epics" returns to the same epic. */
function openFromEpic(id, epic) {
  closeEpics();
  openTask(id, { epic, back: { label: "← Back to epics", go: () => openEpics(epic) } });
}

export function openEpics(openName) {
  closeEpics();
  const msg = el("div", { class: "flash", role: "status" });
  const list = el("ul", { class: "team-list" });
  const countOf = (name) => state.tasks.filter((t) => t.epic === name).length;
  const plural = (n) => `${n} task${n === 1 ? "" : "s"}`;
  let busy = false;

  /** Runs one change at a time, then redraws from the database. */
  const run = async (fn) => {
    if (busy) return false;
    busy = true; msg.textContent = "Saving…";
    list.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    let ok = true;
    try { msg.textContent = await fn(); }
    catch (e) { ok = false; msg.textContent = e.code === "permission-denied" ? "Only an owner can manage epics." : e.code === "unavailable" ? "You appear to be offline. Try again when connected." : (e.message || "The change failed."); }
    busy = false;
    await draw();
    return ok;
  };

  const row = (name, names) => {
    const input = el("input", { type: "text", value: name, maxlength: MAX_EPIC_NAME, "aria-label": "Name of " + name });
    const rename = el("button", { class: "btn", type: "submit", text: "Rename" });
    const others = names.filter((n) => n !== name);
    const target = el("select", { "aria-label": "Move tasks from " + name + " to" }, ...others.map((n) => el("option", { value: n, text: n })));
    const confirm = el("div", { class: "group", hidden: true },
      el("span", { class: "muted", text: `Move ${plural(countOf(name))} to` }), target,
      el("button", { class: "btn", type: "button", text: "Delete epic", onclick: () => run(async () => {
        const moved = await deleteEpic(db(), name, target.value);
        return `Deleted “${name}” and moved ${plural(moved)}.`;
      }) }),
      el("button", { class: "btn", type: "button", text: "Cancel", onclick: () => { confirm.hidden = true; } }));
    // Each row shows the name; "Edit" opens the box for renaming it.
    const showEditor = (on) => {
      editor.hidden = !on; view.hidden = on; confirm.hidden = true; tasks.hidden = !on;
      if (on) { listTasks(); input.value = name; input.focus(); input.select(); }
    };
    // The tasks under this epic. Opening one shows the usual task panel, with a way back here.
    const tasks = el("div", { class: "epic-tasks", hidden: true });
    const listTasks = () => {
      const mine = state.tasks.filter((t) => t.epic === name).sort((a, b) => (a.start || "9999").localeCompare(b.start || "9999") || a.title.localeCompare(b.title));
      tasks.replaceChildren(el("span", { class: "muted", text: mine.length ? "Tasks under this epic (select one to edit it)" : "No tasks under this epic yet." }),
        ...mine.map((t) => el("button", { class: "epic-task", type: "button", onclick: () => openFromEpic(t.id, name) },
          el("span", { text: t.title }), el("span", { class: "chip s-" + t.status, text: statusLabel(t.status) }))),
        el("button", { class: "btn primary", type: "button", style: "align-self:flex-start", text: "Add task", "aria-label": "Add task to " + name, onclick: () => openFromEpic(null, name) }));
    };
    const editor = el("form", { class: "idea-form", hidden: true,
      onsubmit: (e) => { e.preventDefault(); run(async () => {
        const moved = await renameEpic(db(), name, input.value);
        return `Renamed. ${plural(moved)} updated.`;
      }); },
      onkeydown: (e) => { if (e.key === "Escape") { e.stopPropagation(); showEditor(false); } } },
      input, rename, el("button", { class: "btn", type: "button", text: "Cancel", onclick: () => showEditor(false) }));
    const view = el("div", { class: "epic-view" },
      el("span", { class: "txt", text: name }),
      el("button", { class: "btn", type: "button", text: "Edit", "aria-label": "Edit " + name, onclick: () => showEditor(true) }),
      el("button", { class: "btn", type: "button", text: "Delete…", "aria-label": "Delete " + name, disabled: !others.length, onclick: () => { confirm.hidden = false; } }));
    const item = el("li", { "data-epic": name }, view, editor, el("span", { class: "muted", text: plural(countOf(name)) }), confirm, tasks);
    if (name === openName) showEditor(true);
    return item;
  };

  const draw = () => { list.replaceChildren(...state.epics.map((name) => row(name, state.epics))); };

  const name = el("input", { type: "text", id: "epic-new", placeholder: "New epic name", "aria-label": "New epic name", maxlength: MAX_EPIC_NAME });
  const form = el("form", { class: "idea-form", onsubmit: (e) => { e.preventDefault(); run(async () => {
    const added = await addEpic(db(), name.value);
    name.value = "";
    openName = added;
    return `Added “${added}”.`;
  }); } }, name, el("button", { class: "btn primary", type: "submit", text: "Add epic" }));

  const d = el("aside", { class: "drawer", role: "dialog", "aria-modal": "true", "aria-label": "Manage epics" },
    el("button", { class: "btn close", onclick: closeEpics, text: "Close" }),
    el("h2", { text: "Manage epics" }),
    el("p", { class: "muted", style: "margin:0", text: "Renaming an epic updates its tasks. Deleting one moves its tasks to an epic you choose; no task is deleted." }),
    form, msg, list);
  $("#drawer-root").append(el("div", { class: "scrim", onclick: closeEpics }), d);

  // Redraw when the list changes elsewhere, but never while someone is typing in it.
  off = db().doc("config/epics").onSnapshot(() => { setTimeout(() => { if (!busy && !list.contains(document.activeElement)) draw(); }, 0); }, () => {});
  draw();
  name.focus();
}
