import { IDEA_SOURCES } from "../config/constants.js";
import { state } from "../state/store.js";
import { $, el } from "../utils/dom.js";
import { db, note } from "../services/data.js";
import { pickEpic } from "../services/epics.js";

export function renderIdeas() {
  const root = $("#v-ideas"); root.replaceChildren();
  const p = el("div", { class: "panel" }, el("h3", { text: "Ideas triage" }),
    el("p", { class: "muted", style: "margin:4px 0 12px", text: "Raw feedback from Sales, Credit Ops and the founders lands here, not in the engineering backlog. Promote an idea once it is clear and worth building." }));
  if (state.canWrite) {
    const txt = el("input", { type: "text", id: "idea-text", maxlength: 1000, placeholder: "What did you hear or think of?", "aria-label": "Idea" });
    const src = el("select", { id: "idea-src", "aria-label": "From" }, ...IDEA_SOURCES.map((s) => el("option", { value: s, text: s })));
    const form = el("form", { class: "idea-form", onsubmit: async (e) => {
      e.preventDefault(); const v = txt.value.trim(); if (!v) return; txt.value = "";
      try { await db().collection("ideas").add({ text: v, source: src.value, by: state.me, at: new Date().toISOString(), status: "new" }); } catch (err) { note("Could not save the idea. " + (err.message || "")); }
    } }, txt, src, el("button", { class: "btn primary", type: "submit", text: "Add idea" }));
    p.append(form);
  }
  const groups = [["new", "New"], ["promoted", "Promoted to backlog"], ["dismissed", "Dismissed"]];
  for (const [k, l] of groups) {
    const list = state.ideas.filter((i) => i.status === k).sort((a, b) => (b.at || "").localeCompare(a.at || ""));
    if (k !== "new" && !list.length) continue;
    p.append(el("h3", { style: "font-size:14px;margin:16px 0 8px", text: `${l} (${list.length})` }));
    if (!list.length) { p.append(el("div", { class: "muted", text: state.loaded ? "No new ideas. Add the first one above." : "Loading…" })); continue; }
    const ul = el("ul", { class: "ideas" });
    for (const i of list) {
      const acts = el("div", { class: "group", style: "display:flex;gap:6px" });
      if (state.canWrite && k === "new") {
        acts.append(el("button", { class: "btn primary", text: "Promote", onclick: () => promote(i) }),
          el("button", { class: "btn", text: "Dismiss", onclick: () => db().doc("ideas/" + i.id).update({ status: "dismissed" }).catch((e) => note("Could not dismiss the idea. " + (e.message || ""))) }));
      }
      ul.append(el("li", {}, el("div", { class: "txt" }, el("div", { text: i.text }), el("div", { class: "muted", style: "font-size:12px", text: `${i.source || ""} · ${i.at ? new Date(i.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : ""}` })), acts));
    }
    p.append(ul);
  }
  root.append(p);
}

export async function promote(i) {
  try {
    const ref = await db().collection("tasks").add({ title: i.text, epic: pickEpic(state.epics, "Future releases", "last"), type: "Feature", priority: "P2", effort: null, owner: "Unassigned", sprint: null, status: "backlog", start: null, end: null, desc: "Promoted from ideas triage (" + (i.source || "") + ").", commentCount: 0 });
    await db().doc("ideas/" + i.id).update({ status: "promoted", taskId: ref.id });
  } catch (e) { note("Could not promote the idea. " + (e.message || "")); }
}
