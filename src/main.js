/**
 * PULSE Delivery Board — standalone entry point.
 * Boot order mirrors the original artifact: draw the shell, connect the backend,
 * resolve the user and permissions, then subscribe to tasks, ideas and config in real time.
 */
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/700.css";
import "@fontsource/space-grotesk/500.css";
import "@fontsource/space-grotesk/600.css";
import "@fontsource/space-grotesk/700.css";
import "./styles/main.css";
// Made-up data only. Real board data is never bundled: it is imported from a file at run time.
import sample from "./data/sample-board.json";
import { DEFAULT_CONFIG } from "./config/constants.js";
import { backendMode } from "./config/env.js";
import { services, state } from "./state/store.js";
import { $, el } from "./utils/dom.js";
import { render, route } from "./app/render.js";
import { note } from "./services/data.js";
import { exportBoard, downloadJson } from "./services/backup.js";
import { LocalStore, localUser, seedToStore } from "./services/localBackend.js";
import { importPanel } from "./components/importPanel.js";
import { loadOriginal, saveOriginal } from "./services/original.js";
import { onServerConfirmed } from "./services/connection.js";
import { EPICS_PATH, epicsFrom } from "./services/epics.js";

addEventListener("hashchange", route);
route();
boot().catch((e) => { console.error(e); note("The board couldn't start: " + (e.message || e) + ". Reload to try again."); });

async function boot() {
  state.mode = backendMode;
  if (backendMode === "local") {
    const store = new LocalStore({ seed: seedToStore(sample) });
    services.db = store; services.user = localUser();
    accountBar([
      el("span", { class: "mode-badge", title: "No shared backend configured: changes are saved in this browser only.", text: "Local mode · this browser only" }),
      epicsButton(),
      el("button", { class: "btn", text: "Export data", onclick: async () => downloadJson(await exportBoard(store), `pulse-delivery-board-${new Date().toISOString().slice(0, 10)}.json`) }),
      el("button", { class: "btn", text: "Import data", onclick: () => showLocalImport(store) }),
      el("button", { class: "btn", text: "Reset to original", onclick: (e) => {
        if (e.currentTarget.dataset.confirm !== "1") { e.currentTarget.dataset.confirm = "1"; e.currentTarget.textContent = "Press again to reset"; return; }
        store.replaceAll(seedToStore(loadOriginal() || sample)); e.currentTarget.dataset.confirm = ""; e.currentTarget.textContent = "Reset to original";
      } }),
    ]);
  } else {
    const fb = await import("./services/firebaseBackend.js");
    const { auth, db } = fb.initFirebase();
    const fbUser = await fb.currentUser(auth);
    auth.onAuthStateChanged((u) => { if ((u?.uid || null) !== (fbUser?.uid || null)) location.reload(); });
    if (!fbUser) { showGate(); (await import("./components/authScreen.js")).renderAuthScreen($("#gate-root"), auth); return; }
    const access = await fb.resolveRole(db, fbUser);
    if (!access.role) { showGate(); (await import("./components/authScreen.js")).renderNoAccess($("#gate-root"), auth, fbUser, access.reason); return; }
    fb.upsertProfile(db, fbUser).catch(() => {});
    services.db = db; services.user = fb.firebaseUser(db, fbUser, access.role);
    services.getToken = () => fbUser.getIdToken();
    const items = [el("span", { class: "mode-badge", text: `${fbUser.displayName || fbUser.email} · ${access.owner ? "owner" : access.role}` })];
    if (access.owner) items.push(el("button", { class: "btn", text: "Team access", onclick: async () => (await import("./components/teamPanel.js")).openTeam() }));
    if (access.owner) items.push(epicsButton());
    if (access.role === "editor") {
      items.push(el("button", { class: "btn", text: "Export data", onclick: async () => { try { downloadJson(await exportBoard(db), `pulse-delivery-board-${new Date().toISOString().slice(0, 10)}.json`); } catch (e) { note("Export failed. " + (e.message || "")); } } }));
    }
    items.push(el("button", { class: "btn", text: "Sign out", onclick: () => fb.signOut(auth) }));
    accountBar(items);
    if (access.role === "editor") offerImport(db, fb);
  }
  await subscribe();
}

/** Same logic as the artifact's boot(): permissions, 10-second connection timer, three live listeners. */
async function subscribe() {
  const { db, user } = services;
  if (user) { state.me = await user.id(); state.isEditor = await user.canEdit(); const w = await user.can("data.write"); state.canWrite = w !== false; }
  const timer = setTimeout(() => note("The board can't be reached yet. It will appear when the connection returns."), 10000);
  let got = 0;
  const ready = () => { if (++got >= 2) { clearTimeout(timer); state.loaded = true; note(state.canWrite ? (state.mode === "local" ? "Saved in this browser" : "Live · changes save for the whole team") : "Live · view only"); render(); } };
  onServerConfirmed(db.collection("tasks"), ready);
  onServerConfirmed(db.doc("config/board"), ready);
  db.collection("tasks").onSnapshot((s) => {
    state.tasks = s.docs.map((d) => Object.assign({ id: d.id }, d.data()));
    render();
  }, (e) => { clearTimeout(timer); note("Tasks could not be loaded (" + (e.code || e.message) + ")."); });
  db.collection("ideas").onSnapshot((s) => { state.ideas = s.docs.map((d) => Object.assign({ id: d.id }, d.data())); render(); }, () => {});
  db.doc(EPICS_PATH).onSnapshot((s) => { state.epics = epicsFrom(s.exists ? s.data() : null); render(); }, () => {});
  db.doc("config/board").onSnapshot((s) => {
    if (s.exists) state.config = Object.assign({ ...DEFAULT_CONFIG }, s.data());
    render();
  }, () => {});
}

/** Local mode and owners only; the database rules enforce the same for the shared board. */
function epicsButton() { return el("button", { class: "btn", text: "Manage epics", onclick: async () => (await import("./components/epicPanel.js")).openEpics() }); }
function accountBar(children) { const bar = $("#account"); bar.replaceChildren(...children); bar.hidden = false; }
function showGate() { $("#board-root").hidden = true; $("#gate-root").hidden = false; }

/** Local mode: replace this browser's board with a chosen file, which also becomes the "original" for Reset. */
function showLocalImport(store) {
  if ($("#board-root .import-banner")) return;
  const panel = importPanel({
    intro: "Choose a board data file to load into this browser.",
    warning: "Importing replaces everything on the board in this browser.",
    onImport: async (data) => {
      store.replaceAll(seedToStore(data));
      return saveOriginal(data) ? "Board data imported." : "Board data imported. This browser couldn't keep a copy, so Reset will load the sample data.";
    },
    onClose: () => panel.remove(),
  });
  $("#board-root .tabs").before(panel);
}

/** Fresh Firebase project: let an editor load the board from a data file. */
async function offerImport(db, fb) {
  try {
    const [tasks, cfg] = await Promise.all([db.collection("tasks").limit(1).get(), db.doc("config/board").get()]);
    if (!tasks.empty || cfg.exists) return;
    $("#board-root .tabs").before(importPanel({
      intro: "This board is empty. Choose your board data file to load it for the team.",
      warning: "Importing adds these records to the shared board.",
      onImport: async (data) => `Imported ${await fb.importExport(db, data)} records.`,
    }));
  } catch { /* not allowed or offline: ignore */ }
}
