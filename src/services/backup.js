// Export the whole board as JSON (same shape as the Claude export, so it can be re-imported).
export async function exportBoard(db) {
  const out = { exportedFrom: "PULSE Delivery Board", exportedAt: new Date().toISOString(), collections: {}, docs: {} };
  for (const col of ["tasks", "ideas", "comments"]) {
    const snap = await db.collection(col).get();
    out.collections[col] = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
  }
  for (const path of ["config/board", "config/epics"]) {
    const snap = await db.doc(path).get();
    if (snap.exists) out.docs[path] = snap.data();
  }
  return out;
}
export function downloadJson(obj, name) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
