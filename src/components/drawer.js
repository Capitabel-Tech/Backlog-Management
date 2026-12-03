// Task drawer: edit every field and discuss the task in its own thread (as in the artifact).
import { OWNERS, PRIORITIES, STATUS_ALL, TYPES } from "../config/constants.js";
import { services, state } from "../state/store.js";
import { $, el } from "../utils/dom.js";
import { fmt } from "../utils/dates.js";
import { inProgressCount, validateTask } from "../utils/tasks.js";
import { db } from "../services/data.js";
import { addComment, removeComment, saveTaskChanges } from "../services/taskOps.js";
import { pickEpic } from "../services/epics.js";

let commentUnsub = null;
export function closeDrawer() { if (commentUnsub) { commentUnsub(); commentUnsub = null; } $("#drawer-root").replaceChildren(); }
addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });

/** `options.epic` preselects the epic of a new task; `options.back` adds a button back to where this was opened from. */
export function openTask(id, options = {}) {
  closeDrawer();
  const t = id ? state.tasks.find((x) => x.id === id) : { title: "", epic: pickEpic(state.epics, options.epic || "Sales App"), type: "Feature", priority: "P2", effort: null, owner: "Unassigned", sprint: null, status: "backlog", start: "", end: "", desc: "" };
  if (!t) return;
  const ro = !state.canWrite;
  const base = { ...t }; // the task as it was when this panel opened
  const f = {};
  const field = (label, input) => el("label", {}, label, input);
  const select = (k, opts) => { const s = el("select", { disabled: ro, id: "f-" + k }); for (const o of opts) { const [v, l] = Array.isArray(o) ? o : [o, o]; const op = el("option", { value: v ?? "", text: l }); if ((t[k] ?? "") === (v ?? "")) op.selected = true; s.append(op); } f[k] = s; return s; };
  const inp = (k, type, extra = {}) => { const i = el("input", { type, id: "f-" + k, value: t[k] ?? "", disabled: ro, ...extra }); f[k] = i; return i; };
  const desc = el("textarea", { id: "f-desc", disabled: ro, maxlength: 10000 }); desc.value = t.desc || ""; f.desc = desc;
  const sprintOpts = [["", "Unscheduled"]].concat((state.config.sprints || []).map((s) => [s.id, s.name + " · " + fmt(s.start) + "–" + fmt(s.end)]));
  const msg = el("div", { class: "flash", role: "status" });
  const readForm = () => ({ title: f.title.value.trim(), epic: f.epic.value, type: f.type.value, priority: f.priority.value, effort: f.effort.value ? Number(f.effort.value) : null,
    owner: f.owner.value, status: f.status.value, sprint: f.sprint.value || null, start: f.start.value || null, end: f.end.value || null, desc: f.desc.value });
  let initial = null; // what the form showed when it opened (or was last saved)
  const d = el("aside", { class: "drawer", role: "dialog", "aria-modal": "true", "aria-label": "Task" },
    el("button", { class: "btn close", onclick: closeDrawer, text: "Close" }),
    options.back ? el("button", { class: "btn", type: "button", style: "align-self:flex-start", text: options.back.label, onclick: () => { closeDrawer(); options.back.go(); } }) : null,
    field("Title", inp("title", "text", { maxlength: 1000 })),
    el("div", { class: "row" }, field("Epic", select("epic", t.epic && !state.epics.includes(t.epic) ? [...state.epics, t.epic] : state.epics)), field("Type", select("type", TYPES))),
    el("div", { class: "row" }, field("Priority", select("priority", PRIORITIES)), field("Effort (1–8)", inp("effort", "number"))),
    el("div", { class: "row" }, field("Owner", select("owner", OWNERS)), field("Status", select("status", STATUS_ALL))),
    el("div", { class: "row" }, field("Sprint", select("sprint", sprintOpts)), el("span")),
    el("div", { class: "row" }, field("Start", inp("start", "date")), field("End (milestone date)", inp("end", "date"))),
    field("Notes / acceptance", desc),
    ro ? el("p", { class: "muted", text: "You can view this task. Ask an editor for Contributor access to change it." }) :
      el("div", { style: "display:flex;gap:8px;flex-wrap:wrap" }, el("button", { class: "btn primary", text: id ? "Save changes" : "Create task", onclick: async () => {
        const v = readForm();
        const live = (id && state.tasks.find((x) => x.id === id)) || base;
        // Only fields this person edited are saved; everything else keeps its latest value.
        const changes = id ? Object.fromEntries(Object.entries(v).filter(([k, value]) => value !== initial[k])) : v;
        const next = id ? { ...live, ...changes } : v;
        const err = validateTask(next, { wasInProgress: live.status === "in_progress", wipCount: inProgressCount(state.tasks, state.config), wipLimit: state.config.wipLimit, currentSprint: state.config.currentSprint });
        if (err) { msg.textContent = err; return; }
        if (next.type === "Milestone" && next.end && !next.start) changes.start = next.end;
        try {
          if (id) {
            await saveTaskChanges(db(), id, base, changes);
            if (changes.start && !f.start.value) f.start.value = changes.start;
            Object.assign(base, changes); Object.assign(initial, changes);
          } else { const r = await db().collection("tasks").add({ ...changes, commentCount: 0 }); closeDrawer(); openTask(r.id, options); return; }
          msg.textContent = "Saved.";
        } catch (e) { msg.textContent = "Could not save. " + (e.message || ""); }
      } }),
      id && state.isEditor ? el("button", { class: "btn", text: "Delete task", onclick: async () => {
        if (d.dataset.confirm !== "1") { d.dataset.confirm = "1"; msg.textContent = "Press Delete task again to confirm."; return; }
        try { await db().doc("tasks/" + id).delete(); closeDrawer(); } catch (e) { msg.textContent = "Could not delete. " + (e.message || ""); }
      } }) : null),
    msg);
  initial = readForm();
  if (id) {
    const thread = el("ul", { class: "thread" }, el("li", { class: "muted", text: "Loading discussion…" }));
    d.append(el("h3", { style: "font-size:15px;margin-top:6px", text: "Discussion" }),
      el("p", { class: "muted", style: "margin:0;font-size:12px", text: "Decisions about this feature go here, so they stay attached to it." }), thread);
    if (state.canWrite && state.me) {
      const box = el("textarea", { id: "f-comment", placeholder: "Add a comment or a decision", "aria-label": "Comment", maxlength: 5000 });
      d.append(box, el("button", { class: "btn primary", style: "align-self:flex-start", text: "Post", onclick: async () => {
        const b = box.value.trim(); if (!b) return; box.value = "";
        try {
          await addComment(db(), { taskId: id, body: b, by: state.me, at: new Date().toISOString() });
        } catch (e) { box.value = b; msg.textContent = "Could not post. " + (e.message || ""); }
      } }));
    }
    commentUnsub = db() ? db().collection("comments").where("taskId", "==", id).orderBy("at").onSnapshot(async (snap) => {
      const list = snap.docs.map((x) => Object.assign({ id: x.id }, x.data()));
      const ids = [...new Set(list.map((c) => c.by).filter(Boolean))];
      const ps = services.user && ids.length ? await services.user.profiles(ids) : {};
      thread.replaceChildren();
      if (!list.length) { thread.append(el("li", { class: "muted", text: "No discussion yet." })); return; }
      for (const c of list) {
        const p = ps[c.by] || {};
        const del = (state.isEditor || (state.canWrite && c.by === state.me)) ? el("button", { class: "btn", style: "padding:2px 8px;font-size:11px", text: "Delete", onclick: async () => {
          try { await removeComment(db(), c.id, id); }
          catch (e) { msg.textContent = "Could not delete the comment. " + (e.message || ""); }
        } }) : null;
        thread.append(el("li", {}, p.avatarUrl ? el("img", { src: p.avatarUrl, alt: "", referrerpolicy: "no-referrer" }) : el("span", { style: "width:26px" }),
          el("div", { style: "min-width:0;flex:1" }, el("div", { class: "who", text: `${p.name || "Someone"} · ${new Date(c.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` }),
            el("div", { class: "body", text: c.body })), del));
      }
    }, () => { thread.replaceChildren(el("li", { class: "muted", text: "Discussion could not be loaded." })); }) : null;
  }
  $("#drawer-root").append(el("div", { class: "scrim", onclick: closeDrawer }), d);
  (d.querySelector("#f-title") || d).focus();
}
