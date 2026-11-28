import { describe, expect, it } from "vitest";
import { onServerConfirmed } from "../../src/services/connection.js";
import { LocalStore } from "../../src/services/localBackend.js";

const tick = () => new Promise((r) => setTimeout(r, 0));

/** Behaves like Firestore after a reload when nothing changed: cached data, then a metadata-only confirmation. */
const unchangedSinceReload = (log) => ({
  onSnapshot(...args) {
    const options = typeof args[0] === "function" ? {} : args.shift();
    const [next] = args;
    queueMicrotask(() => {
      next({ metadata: { fromCache: true } });
      if (options.includeMetadataChanges) { next({ metadata: { fromCache: false } }); next({ metadata: { fromCache: false } }); }
    });
    return () => log.push("stopped");
  },
});

describe("knowing the server has answered", () => {
  it("is confirmed once, even when the cached data was already current, then stops listening", async () => {
    const log = [];
    onServerConfirmed(unchangedSinceReload(log), () => log.push("confirmed"));
    await tick();
    expect(log).toEqual(["confirmed", "stopped"]);
  });
  it("works with the local store for a collection and a document", async () => {
    const store = new LocalStore({ storage: null });
    let count = 0;
    onServerConfirmed(store.collection("tasks"), () => count++);
    onServerConfirmed(store.doc("config/board"), () => count++);
    await tick();
    expect(count).toBe(2);
    expect(store.listeners.size).toBe(0);
  });
});
