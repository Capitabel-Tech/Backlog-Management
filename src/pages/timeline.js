import { state } from "../state/store.js";
import { $, el } from "../utils/dom.js";
import { addDays, day, fmt, today } from "../utils/dates.js";
import { isLate } from "../utils/tasks.js";
import { emptyMsg, seg, stat } from "../components/common.js";
import { openTask } from "../components/drawer.js";

export function renderTimeline() {
  const TODAY = today();
  const root = $("#v-timeline"); root.replaceChildren();
  const dated = state.tasks.filter((t) => t.start && t.end);
  const late = dated.filter((t) => isLate(t, TODAY));
  const soon = dated.filter((t) => t.status === "todo" && t.start <= addDays(TODAY, 7) && t.type !== "Milestone");
  const ms = dated.filter((t) => t.type === "Milestone").sort((a, b) => a.end.localeCompare(b.end));
  const next = ms.find((m) => m.status !== "done" && m.end >= TODAY);
  const done = state.tasks.filter((t) => t.status === "done" && t.type !== "Milestone").length, total = state.tasks.filter((t) => t.type !== "Milestone").length;
  root.append(el("div", { class: "panel summary" },
    stat(next ? fmt(next.end) : "—", next ? ("Next milestone · " + next.title) : "No upcoming milestone"),
    stat(late.length, "Late (past end date, not done)", late.length > 0),
    stat(soon.length, "Should start within 7 days, still To Do"),
    stat(total ? Math.round(done / total * 100) + "%" : "0%", done + " of " + total + " tasks done")));
  const tb = el("div", { class: "toolbar" },
    el("div", { class: "group" }, el("span", { class: "muted", text: "Zoom" }), seg([["month", "Months"], ["quarter", "Quarters"]], state.zoom, (z) => { state.zoom = z; renderTimeline(); })),
    el("div", { class: "legend" },
      el("span", {}, el("i", { style: "background:var(--navy)" }), "To Do"), el("span", {}, el("i", { style: "background:var(--accent)" }), "In progress / review"),
      el("span", {}, el("i", { style: "background:var(--good)" }), "Done"), el("span", {}, el("i", { style: "outline:2px solid var(--bad);background:transparent" }), "Late"),
      el("span", {}, el("i", { style: "background:var(--accent);transform:rotate(45deg);border-radius:0" }), "Milestone")));
  root.append(tb);
  if (!dated.length) { root.append(emptyMsg(state.loaded ? "No scheduled tasks yet. Give a backlog item a start and end date to place it here." : "Loading the roadmap…")); return; }
  let min = Math.min(...dated.map((t) => day(t.start))), max = Math.max(...dated.map((t) => day(t.end)));
  const startD = new Date(min * 864e5); startD.setUTCDate(1); min = startD.getTime() / 864e5;
  const endD = new Date(max * 864e5); endD.setUTCMonth(endD.getUTCMonth() + 1, 1); max = endD.getTime() / 864e5;
  const ppd = state.zoom === "month" ? 16 : 6, W = (max - min) * ppd;
  const tl = el("div", { class: "tl", style: `width:${230 + W}px` });
  const head = el("div", { class: "tl-row tl-head" }, el("div", { class: "tl-label", text: "Epic / task" }));
  const ht = el("div", { class: "tl-track", style: `width:${W}px` });
  const cur = new Date(min * 864e5);
  while (cur.getTime() / 864e5 < max) {
    const x = (cur.getTime() / 864e5 - min) * ppd;
    if (state.zoom === "month") { ht.append(el("div", { class: "tick", style: `left:${x}px`, text: cur.toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }) })); cur.setUTCMonth(cur.getUTCMonth() + 1); }
    else { if (cur.getUTCMonth() % 3 === 0 || x === 0) { const q = Math.floor(cur.getUTCMonth() / 3) + 1; ht.append(el("div", { class: "tick", style: `left:${x}px`, text: "Q" + q + " " + cur.getUTCFullYear() })); } cur.setUTCMonth(cur.getUTCMonth() + 1); }
  }
  head.append(ht); tl.append(head);
  const gridLines = () => {
    const g = document.createDocumentFragment(); const c = new Date(min * 864e5);
    while (c.getTime() / 864e5 < max) { g.append(el("div", { class: "grid-line", style: `left:${(c.getTime() / 864e5 - min) * ppd}px` })); c.setUTCMonth(c.getUTCMonth() + 1); }
    const tx = (day(TODAY) - min) * ppd; if (tx >= 0 && tx <= W) g.append(el("div", { class: "today", style: `left:${tx}px` })); return g;
  };
  // A task whose epic isn't listed (saved while the epic was being changed) is still shown, never hidden.
  for (const ep of new Set([...state.epics, ...dated.map((t) => t.epic)])) {
    const items = dated.filter((t) => t.epic === ep).sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
    if (!items.length) continue;
    const er = el("div", { class: "tl-row tl-epic" }, el("div", { class: "tl-label", text: ep }));
    const et = el("div", { class: "tl-track", style: `width:${W}px` }); et.append(gridLines());
    const es = Math.min(...items.map((t) => day(t.start))), ee = Math.max(...items.map((t) => day(t.end)));
    et.append(el("div", { style: `position:absolute;top:13px;height:4px;border-radius:2px;background:var(--navy);opacity:.35;left:${(es - min) * ppd}px;width:${Math.max(4, (ee - es + 1) * ppd)}px` }));
    er.append(et); tl.append(er);
    for (const t of items) {
      const r = el("div", { class: "tl-row" }, el("div", { class: "tl-label", title: t.title, text: (t.type === "Milestone" ? "◆ " : "") + t.title, onclick: () => openTask(t.id) }));
      const tr = el("div", { class: "tl-track", style: `width:${W}px` }); tr.append(gridLines());
      const x = (day(t.start) - min) * ppd;
      if (t.type === "Milestone") {
        const cls = "diamond" + (t.status === "done" ? " done" : "") + (isLate(t, TODAY) ? " late" : "");
        tr.append(el("button", { class: cls, style: `left:${(day(t.end) - min) * ppd - 8}px`, title: t.title + " · " + fmt(t.end), "aria-label": t.title, onclick: () => openTask(t.id) }));
        tr.append(el("span", { class: "dlabel", style: `left:${(day(t.end) - min) * ppd + 12}px`, text: fmt(t.end) }));
      } else {
        const w = Math.max(ppd, (day(t.end) - day(t.start) + 1) * ppd);
        tr.append(el("button", { class: "bar " + t.status + (isLate(t, TODAY) ? " late" : ""), style: `left:${x}px;width:${w}px`, title: `${t.title} · ${fmt(t.start)}–${fmt(t.end)} · ${t.owner || ""}`, onclick: () => openTask(t.id), text: t.owner ? t.owner.split(" · ")[0] : "" }));
      }
      r.append(tr); tl.append(r);
    }
  }
  root.append(el("div", { class: "tl-scroll" }, tl));
  if (late.length || soon.length) {
    const p = el("div", { class: "panel" }, el("h3", { text: "Watch list" }));
    const ul = el("ul", { class: "risk" });
    for (const t of late.sort((a, b) => a.end.localeCompare(b.end))) ul.append(el("li", { onclick: () => openTask(t.id) }, el("span", { class: "chip p-P0", text: "Late" }), " " + t.title + " · due " + fmt(t.end) + " · " + (t.owner || "Unassigned")));
    for (const t of soon.sort((a, b) => a.start.localeCompare(b.start))) ul.append(el("li", { onclick: () => openTask(t.id) }, el("span", { class: "chip s-todo", text: "Starts " + fmt(t.start) }), " " + t.title + " · " + (t.owner || "Unassigned")));
    p.append(ul); root.append(p);
  }
  // scroll today into view once
  const sc = root.querySelector(".tl-scroll"); const tx = (day(TODAY) - min) * ppd; if (sc) sc.scrollLeft = Math.max(0, tx - 120);
}
