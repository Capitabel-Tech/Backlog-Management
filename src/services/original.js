// Local mode only: remembers the last imported file so "Reset to original" can restore it.
import { parseBoardFile } from "./boardFile.js";

const KEY = "pulse-delivery-board:v1:original";

/** Returns false when the browser can't store the copy. Any older copy is removed so Reset can't restore stale data. */
export function saveOriginal(data, storage) {
  try { (storage || globalThis.localStorage).setItem(KEY, JSON.stringify(data)); return true; }
  catch {
    try { (storage || globalThis.localStorage).removeItem(KEY); } catch { /* storage blocked */ }
    return false;
  }
}

export function loadOriginal(storage) {
  try { const raw = (storage || globalThis.localStorage).getItem(KEY); return raw ? parseBoardFile(raw) : null; }
  catch { return null; }
}
