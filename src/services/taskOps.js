// Writes that must not clobber other people's changes. Each runs in a transaction,
// and works with both Firestore and the local store.
import { planTaskUpdate } from "../utils/tasks.js";

const FIELD_LABELS = { title: "Title", epic: "Epic", type: "Type", priority: "Priority", effort: "Effort", owner: "Owner", status: "Status", sprint: "Sprint", start: "Start", end: "End", desc: "Notes" };

/** Saves only `changes`. `base` is the task as it was when the person started editing. */
export async function saveTaskChanges(db, id, base, changes) {
  if (!Object.keys(changes).length) return;
  const ref = db.doc("tasks/" + id);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new Error("This task was deleted by someone else.");
    const current = snap.data();
    const { patch, conflicts } = planTaskUpdate(base, current, changes);
    if (conflicts.length) {
      throw new Error(`Someone else changed ${conflicts.map((k) => FIELD_LABELS[k] || k).join(", ")} after you opened this task. Close and reopen it to see the latest, then make your change again.`);
    }
    const next = { ...current, ...patch };
    if (next.start && next.end && next.end < next.start) throw new Error("End date would be before the start date. Close and reopen the task to see the latest dates.");
    if (Object.keys(patch).length) tx.update(ref, patch);
  });
}

/** Adds a comment and raises the task's comment count together, or neither. */
export async function addComment(db, comment) {
  const taskRef = db.doc("tasks/" + comment.taskId);
  const commentRef = db.collection("comments").doc();
  await db.runTransaction(async (tx) => {
    const task = await tx.get(taskRef);
    if (!task.exists) throw new Error("This task was deleted by someone else.");
    tx.set(commentRef, comment);
    tx.update(taskRef, { commentCount: (task.data().commentCount || 0) + 1 });
  });
}

/** Deletes a comment and lowers the count together. Deleting it twice changes the count once. */
export async function removeComment(db, commentId, taskId) {
  const taskRef = db.doc("tasks/" + taskId);
  const commentRef = db.doc("comments/" + commentId);
  await db.runTransaction(async (tx) => {
    const comment = await tx.get(commentRef);
    if (!comment.exists) return;
    const task = await tx.get(taskRef);
    tx.delete(commentRef);
    if (task.exists) tx.update(taskRef, { commentCount: Math.max(0, (task.data().commentCount || 0) - 1) });
  });
}
