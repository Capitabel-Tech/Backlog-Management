/**
 * Firebase backend — the standalone replacement for the Claude artifact runtime:
 *   claude.use("db")   → Cloud Firestore (same collection/doc/onSnapshot API, real-time for the whole team)
 *   claude.use("user") → Firebase Authentication (email + password) + `members/{uid}` holding each person's role
 * Roles: viewer (read), contributor (edit tasks/ideas/comments), editor (also sprint settings
 * and deletes). Owners listed in firestore.rules are always editors, and only they manage the team.
 * Accounts and memberships are created by the server (see server/); the browser can't write them.
 * Access is enforced server-side by firestore.rules; the checks here only shape the UI.
 */
import firebase from "firebase/compat/app";
import "firebase/compat/auth";
import "firebase/compat/firestore";
import { firebaseConfig, ownerEmails } from "../config/env.js";

let app = null;
export function initFirebase() {
  if (!app) {
    app = firebase.apps.length ? firebase.app() : firebase.initializeApp(firebaseConfig);
    // Offline cache: the board keeps showing (read-only from cache) during short connection drops.
    try { firebase.firestore().enablePersistence({ synchronizeTabs: true }).catch(() => {}); } catch { /* already enabled */ }
  }
  return { auth: firebase.auth(), db: firebase.firestore() };
}

export const emailKey = (email) => String(email || "").trim().toLowerCase();

/** Resolves once Firebase knows whether someone is signed in. */
export function currentUser(auth) {
  return new Promise((resolve) => { const off = auth.onAuthStateChanged((u) => { off(); resolve(u); }); });
}

export const signInWithEmail = (auth, email, password) => auth.signInWithEmailAndPassword(email, password);
export const resetPassword = (auth, email) => auth.sendPasswordResetEmail(email);
export const signOut = (auth) => auth.signOut();

/** Looks up the signed-in person's role. Returns null when they are not on the team. */
export async function resolveRole(db, fbUser) {
  const email = emailKey(fbUser.email);
  if (!fbUser.emailVerified) return { role: null, reason: "unverified" };
  try {
    // The database rules read "email verified" and the sign-in method from the token, which can be out of date.
    let token = await fbUser.getIdTokenResult();
    if (!token.claims.email_verified) { await fbUser.getIdToken(true); token = await fbUser.getIdTokenResult(); }
    if (token.signInProvider !== "password") return { role: null, reason: "password_required" };
  } catch (e) { return { role: null, reason: "error", error: e }; }
  if (ownerEmails.includes(email)) return { role: "editor", owner: true };
  try {
    const snap = await db.doc(`members/${fbUser.uid}`).get();
    const member = snap.exists ? snap.data() : null;
    if (!member || member.email !== email || !["viewer", "contributor", "editor", "owner"].includes(member.role)) return { role: null, reason: "not_member" };
    // An owner has editor rights on the board, plus the team and epic screens.
    return member.role === "owner" ? { role: "editor", owner: true } : { role: member.role };
  } catch (e) {
    return { role: null, reason: e.code === "permission-denied" ? "not_member" : "error", error: e };
  }
}

/** Keeps a public profile (name + avatar) so discussion threads can show who wrote what. */
export async function upsertProfile(db, fbUser) {
  await db.doc(`profiles/${fbUser.uid}`).set({
    name: fbUser.displayName || fbUser.email || "Someone", avatarUrl: fbUser.photoURL || null, email: emailKey(fbUser.email),
    updatedAt: new Date().toISOString(),
  }, { merge: true });
}

/** Same surface as the artifact's `claude.use("user")`. */
export function firebaseUser(db, fbUser, role) {
  return {
    id: async () => fbUser.uid,
    canEdit: async () => role === "editor",
    can: async (perm) => (perm === "data.write" ? role === "editor" || role === "contributor" : role != null),
    profiles: async (ids) => {
      const out = {};
      await Promise.all(ids.map(async (id) => {
        try { const s = await db.doc(`profiles/${id}`).get(); if (s.exists) out[id] = s.data(); } catch { /* unknown author */ }
      }));
      return out;
    },
  };
}

// ---------- team list (owner, read only: changes go through the server) ----------
export function watchMembers(db, next, onError) {
  return db.collection("members").onSnapshot((s) => next(s.docs.map((d) => ({ uid: d.id, ...d.data() }))), onError);
}

/** One-time import of the Claude export into an empty Firestore project (editors only). */
export async function importExport(db, exp) {
  const writes = [];
  for (const [path, data] of Object.entries(exp.docs || {})) writes.push([path, data]); // settings and epic list first
  for (const [col, docs] of Object.entries(exp.collections || {})) for (const [id, data] of Object.entries(docs)) writes.push([`${col}/${id}`, data]);
  for (let i = 0; i < writes.length; i += 400) {
    const batch = db.batch();
    for (const [path, data] of writes.slice(i, i + 400)) batch.set(db.doc(path), data);
    await batch.commit();
  }
  return writes.length;
}
