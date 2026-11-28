import { el } from "../utils/dom.js";
export function emptyMsg(text) { return el("div", { class: "empty", text }); }
export function stat(v, label, alert) { return el("div", { class: "stat" + (alert ? " alert" : "") }, el("b", { text: String(v) }), el("span", { text: label })); }
export function seg(opts, val, on) { const s = el("div", { class: "seg", role: "group" }); for (const [k, l] of opts) s.append(el("button", { "aria-pressed": String(k === val), onclick: () => on(k), text: l })); return s; }
