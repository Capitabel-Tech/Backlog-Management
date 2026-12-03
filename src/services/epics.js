// The epic list is board data (config/epics). Until someone changes it, the built-in list applies.
// A rename or delete moves the affected tasks in the same batch as the list change: all or nothing.
import { EPICS } from "../config/constants.js";

export const EPICS_PATH = "config/epics";
export const MAX_EPICS = 30;
export const MAX_EPIC_NAME = 60;
const MAX_MOVED = 499; // one batch holds 500 writes, and the list itself is one of them

export const epicsFrom = (data) => (Array.isArray(data?.names) && data.names.length ? data.names : EPICS);
/** The preferred epic if it still exists, otherwise the first or last one. */
export const pickEpic = (names, preferred, fallback = "first") => (names.includes(preferred) ? preferred : names[fallback === "last" ? names.length - 1 : 0]);

function cleanName(value, others) {
  const name = String(value ?? "").trim().replace(/\s+/g, " ");
  if (!name) throw new Error("Give the epic a name.");
  if (name.length > MAX_EPIC_NAME) throw new Error(`Keep the name to ${MAX_EPIC_NAME} characters or fewer.`);
  if (others.some((o) => o.toLowerCase() === name.toLowerCase())) throw new Error("There is already an epic with that name.");
  return name;
}

// Read from the server, not the offline cache, so a change is never based on an out-of-date list.
const FRESH = { source: "server" };
async function currentNames(db) {
  const snap = await db.doc(EPICS_PATH).get(FRESH);
  return [...epicsFrom(snap.exists ? snap.data() : null)];
}
const mustExist = (names, name) => { if (!names.includes(name)) throw new Error("That epic no longer exists. Close and reopen this panel."); };

async function saveAndMove(db, names, from, to) {
  const tasks = from === undefined ? [] : (await db.collection("tasks").where("epic", "==", from).get(FRESH)).docs;
  if (tasks.length > MAX_MOVED) throw new Error(`This epic has more than ${MAX_MOVED} tasks, which is too many to move at once.`);
  const batch = db.batch();
  batch.set(db.doc(EPICS_PATH), { names });
  for (const task of tasks) batch.update(db.doc("tasks/" + task.id), { epic: to });
  await batch.commit();
  return tasks.length;
}

export async function addEpic(db, value) {
  const names = await currentNames(db);
  if (names.length >= MAX_EPICS) throw new Error(`The board can have at most ${MAX_EPICS} epics.`);
  const name = cleanName(value, names);
  await saveAndMove(db, [...names, name]);
  return name;
}

export async function renameEpic(db, from, value) {
  const names = await currentNames(db);
  mustExist(names, from);
  const to = cleanName(value, names.filter((n) => n !== from));
  if (to === from) return 0;
  return saveAndMove(db, names.map((n) => (n === from ? to : n)), from, to);
}

/** Tasks in the deleted epic move to `moveTo`; they are never deleted. */
export async function deleteEpic(db, name, moveTo) {
  const names = await currentNames(db);
  mustExist(names, name);
  if (names.length === 1) throw new Error("The board needs at least one epic.");
  if (moveTo === name || !names.includes(moveTo)) throw new Error("Choose another epic to move its tasks to.");
  return saveAndMove(db, names.filter((n) => n !== name), name, moveTo);
}
