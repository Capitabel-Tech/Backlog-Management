// Writes shared by several views (same behaviour and messages as the artifact).
import { $ } from "../utils/dom.js";
import { services } from "../state/store.js";
export const db = () => services.db;
export function note(t) { const n = $("#sync"); if (n) n.textContent = t; }
export async function save(id, patch) { try { await db().doc("tasks/" + id).update(patch); } catch (e) { note("Could not save. " + (e.message || "")); } }
export async function setConfig(patch) { try { await db().doc("config/board").update(patch); } catch (e) { note("Only editors can change sprint settings."); } }
