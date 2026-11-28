/**
 * Calls `done` once, when the server has confirmed the data behind `ref`.
 * With the offline cache, the first snapshot can come from this device. If the server's copy is
 * identical, Firestore only reports the confirmation to listeners that ask for metadata changes.
 */
export function onServerConfirmed(ref, done) {
  let off = null, confirmed = false;
  off = ref.onSnapshot({ includeMetadataChanges: true }, (snap) => {
    if (confirmed || snap.metadata.fromCache) return;
    confirmed = true;
    queueMicrotask(() => off?.()); // one answer is enough
    done();
  }, () => {}); // errors are reported by the data listeners
}
