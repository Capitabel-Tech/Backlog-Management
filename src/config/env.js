// Reads Vite env. Only VITE_* values reach the browser — never put secrets here.
const e = import.meta.env;
export const firebaseConfig = {
  apiKey: e.VITE_FIREBASE_API_KEY,
  authDomain: e.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: e.VITE_FIREBASE_PROJECT_ID,
  storageBucket: e.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: e.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: e.VITE_FIREBASE_APP_ID,
};
export const hasFirebase = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);
/** "firebase" (shared, real-time, sign-in) or "local" (this browser only). Defaults to firebase when configured. */
export const backendMode = (e.VITE_BACKEND || (hasFirebase ? "firebase" : "local")).toLowerCase();
/** Display only — the real owner check is in firestore.rules. */
export const ownerEmails = (e.VITE_OWNER_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
