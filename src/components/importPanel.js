// "Choose a file, check it, confirm, import" panel, shared by local and Firebase modes.
import { el } from "../utils/dom.js";
import { parseBoardFile, summarise } from "../services/boardFile.js";

/**
 * @param intro      text shown above the file picker
 * @param warning    text added to the confirmation (what the import will change)
 * @param onImport   async (data) => string shown on success
 * @param onClose    optional; when given, a Cancel button is shown
 */
export function importPanel({ intro, warning, onImport, onClose }) {
  let data = null;
  let choice = 0;
  const msg = el("div", { class: "flash", role: "status" });
  const summary = el("span", { class: "import-summary" });
  const confirm = el("button", { class: "btn primary", type: "button", disabled: true, text: "Import board data", onclick: async () => {
    if (!data) return;
    confirm.disabled = true; picker.disabled = true; msg.textContent = "";
    try {
      const done = await onImport(data);
      panel.replaceChildren(el("span", { role: "status", text: done }));
      setTimeout(() => (onClose ? onClose() : panel.remove()), 4000);
    } catch (e) { confirm.disabled = false; picker.disabled = false; msg.textContent = "Import failed: " + (e.message || e); }
  } });
  const picker = el("input", { type: "file", accept: ".json,application/json", "aria-label": "Board data file", onchange: async () => {
    const mine = ++choice;
    data = null; confirm.disabled = true; summary.textContent = ""; msg.textContent = "";
    const file = picker.files[0];
    if (!file) return;
    try {
      const parsed = parseBoardFile(await file.text());
      if (mine !== choice) return; // a newer file was chosen while this one was being read
      data = parsed; confirm.disabled = false;
      summary.textContent = `Found ${summarise(parsed)}. ${warning}`;
    } catch (e) { if (mine === choice) msg.textContent = e.message || "Couldn't read this file."; }
  } });
  const panel = el("div", { class: "panel import-banner" },
    el("div", {}, intro), picker, summary, confirm,
    onClose ? el("button", { class: "btn", type: "button", text: "Cancel", onclick: onClose }) : null,
    msg);
  return panel;
}
