/**
 * Local backend — a small Firestore-compatible store kept in this browser's localStorage.
 * Used when no Firebase project is configured (or VITE_BACKEND=local). It implements exactly
 * the subset of the Firestore API the board uses: collection().add/onSnapshot/where/orderBy,
 * doc().get/set/update/delete/onSnapshot, with live updates across tabs of the same browser.
 * Data is NOT shared between people or devices in this mode.
 */
const KEY_DEFAULT = "pulse-delivery-board:v1";

function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
function newId() { return (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, "").slice(0, 20); }

export class LocalStore {
  constructor({ storage = globalThis.localStorage, key = KEY_DEFAULT, seed = null } = {}) {
    this.storage = storage; this.key = key; this.listeners = new Set();
    this.data = this.#load();
    if (!this.data && seed) { this.data = clone(seed); this.#persist(); }
    if (!this.data) this.data = {};
    if (typeof window !== "undefined") {
      window.addEventListener("storage", (e) => { if (e.key === this.key) { this.data = this.#load() || {}; this.#emit(); } });
    }
  }
  #load() { try { const raw = this.storage?.getItem(this.key); return raw ? JSON.parse(raw) : null; } catch { return null; } }
  #persist() {
    try { this.storage?.setItem(this.key, JSON.stringify(this.data)); }
    catch (e) { throw new Error("Browser storage is full or blocked, so the change could not be saved."); }
  }
  #emit() { queueMicrotask(() => { for (const l of [...this.listeners]) l(); }); }
  #col(name) { return (this.data[name] ||= {}); }
  #split(path) { const parts = path.split("/"); if (parts.length !== 2) throw new Error(`Invalid document path: ${path}`); return parts; }

  collection(name) { return new LocalQuery(this, name, [], null); }
  /** Like Firestore's: reads happen first, writes apply only if the function succeeds. One runs at a time in this tab. */
  runTransaction(fn) {
    const run = (this.queue || Promise.resolve()).then(async () => {
      const writes = [];
      const tx = {
        get: (ref) => ref.get(),
        set: (ref, value) => writes.push(() => ref.set(value)),
        update: (ref, patch) => writes.push(() => ref.update(patch)),
        delete: (ref) => writes.push(() => ref.delete()),
      };
      const result = await fn(tx);
      for (const write of writes) await write();
      return result;
    });
    this.queue = run.catch(() => {});
    return run;
  }
  /** Like Firestore's batch: nothing is applied until commit. */
  batch() {
    const writes = [];
    return {
      set: (ref, value) => writes.push(() => ref.set(value)),
      update: (ref, patch) => writes.push(() => ref.update(patch)),
      delete: (ref) => writes.push(() => ref.delete()),
      commit: async () => { for (const write of writes) await write(); },
    };
  }
  doc(path) { const [col, id] = this.#split(path); return new LocalDocRef(this, col, id); }
  /** Replace everything (used by import / reset). */
  replaceAll(next) { this.data = clone(next); this.#persist(); this.#emit(); }
  exportAll() { return clone(this.data); }

  // internal API used by refs
  _get(col, id) { const d = this.#col(col)[id]; return d === undefined ? undefined : clone(d); }
  _all(col) { return Object.entries(this.#col(col)).map(([id, d]) => ({ id, data: clone(d) })); }
  _write(col, id, value) { if (value === undefined) delete this.#col(col)[id]; else this.#col(col)[id] = clone(value); this.#persist(); this.#emit(); }
  _subscribe(fn) { this.listeners.add(fn); queueMicrotask(fn); return () => this.listeners.delete(fn); }
}

/** Like Firestore, onSnapshot may start with an options object; local data has no use for it. */
const snapshotCallbacks = (args) => (typeof args[0] === "function" ? args : args.slice(1));

const docSnap =(id, data) => ({ id, exists: data !== undefined, data: () => clone(data), metadata: { fromCache: false } });

class LocalDocRef {
  constructor(store, col, id) { this.store = store; this.col = col; this.id = id; this.path = `${col}/${id}`; }
  async get() { return docSnap(this.id, this.store._get(this.col, this.id)); }
  async set(value) { this.store._write(this.col, this.id, value); }
  async update(patch) {
    const cur = this.store._get(this.col, this.id);
    if (cur === undefined) { const e = new Error(`No document to update: ${this.path}`); e.code = "not-found"; throw e; }
    this.store._write(this.col, this.id, { ...cur, ...clone(patch) });
  }
  async delete() { this.store._write(this.col, this.id, undefined); }
  onSnapshot(...args) {
    const [next, error] = snapshotCallbacks(args);
    return this.store._subscribe(() => { try { next(docSnap(this.id, this.store._get(this.col, this.id))); } catch (e) { error?.(e); } });
  }
}

const OPS = { "==": (a, b) => a === b, "!=": (a, b) => a !== b, "<": (a, b) => a < b, "<=": (a, b) => a <= b, ">": (a, b) => a > b, ">=": (a, b) => a >= b, in: (a, b) => b.includes(a) };

class LocalQuery {
  constructor(store, col, filters, order) { this.store = store; this.col = col; this.filters = filters; this.order = order; }
  where(field, op, value) {
    if (!OPS[op]) throw new Error(`Unsupported operator ${op}`);
    return new LocalQuery(this.store, this.col, [...this.filters, [field, op, value]], this.order);
  }
  orderBy(field, dir = "asc") { return new LocalQuery(this.store, this.col, this.filters, [field, dir]); }
  doc(id) { return new LocalDocRef(this.store, this.col, id ?? newId()); }
  async add(value) { const id = newId(); this.store._write(this.col, id, value); return new LocalDocRef(this.store, this.col, id); }
  #run() {
    let rows = this.store._all(this.col).filter((r) => this.filters.every(([f, op, v]) => OPS[op](r.data[f], v)));
    if (this.order) {
      const [f, dir] = this.order;
      rows = rows.filter((r) => r.data[f] !== undefined).sort((a, b) => (a.data[f] < b.data[f] ? -1 : a.data[f] > b.data[f] ? 1 : 0) * (dir === "desc" ? -1 : 1));
    }
    return { docs: rows.map((r) => ({ id: r.id, data: () => clone(r.data), exists: true })), size: rows.length, empty: rows.length === 0, metadata: { fromCache: false } };
  }
  async get() { return this.#run(); }
  onSnapshot(...args) { const [next, error] = snapshotCallbacks(args); return this.store._subscribe(() => { try { next(this.#run()); } catch (e) { error?.(e); } }); }
}

/** Seed shape: { collections: { tasks: {id: data}, ... }, docs: { "config/board": data } } → store layout. */
export function seedToStore(exp) {
  const out = {};
  for (const [col, docs] of Object.entries(exp.collections || {})) out[col] = clone(docs);
  for (const [path, data] of Object.entries(exp.docs || {})) { const [col, id] = path.split("/"); (out[col] ||= {})[id] = clone(data); }
  return out;
}

/** The local "user": a single editor in this browser, matching the artifact's user service API. */
export function localUser(name = "You (this browser)") {
  const id = "local-user";
  return {
    id: async () => id,
    canEdit: async () => true,
    can: async () => true,
    profiles: async (ids) => Object.fromEntries(ids.map((x) => [x, x === id ? { name, avatarUrl: null } : { name: "Someone", avatarUrl: null }])),
  };
}
