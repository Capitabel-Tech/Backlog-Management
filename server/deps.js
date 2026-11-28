// Connects the team API to Firebase. Reads server-only settings; none of these reach the browser.
//   FIREBASE_SERVICE_ACCOUNT          the service account key as JSON text (use this on the web host)
//   GOOGLE_APPLICATION_CREDENTIALS    or a path to the key file (use this locally; keep the file OUTSIDE the project)
//   APP_URL                           optional: where the "continue" link after setting a password should go
import { readFileSync } from "node:fs";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

export function readSettings(env) {
  const projectId = env.FIREBASE_PROJECT_ID || env.VITE_FIREBASE_PROJECT_ID;
  const apiKey = env.FIREBASE_WEB_API_KEY || env.VITE_FIREBASE_API_KEY;
  const ownerEmails = (env.OWNER_EMAILS || env.VITE_OWNER_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!projectId || !apiKey || !ownerEmails.length) throw new Error("Set the Firebase project ID, web API key and owner email.");

  let text = env.FIREBASE_SERVICE_ACCOUNT;
  if (!text && env.GOOGLE_APPLICATION_CREDENTIALS) {
    try { text = readFileSync(env.GOOGLE_APPLICATION_CREDENTIALS, "utf8"); }
    catch { throw new Error("The service account key file in GOOGLE_APPLICATION_CREDENTIALS can't be read."); }
  }
  if (!text) throw new Error("No service account: set FIREBASE_SERVICE_ACCOUNT or GOOGLE_APPLICATION_CREDENTIALS.");
  let account;
  try { account = JSON.parse(text); } catch { throw new Error("The service account key isn't valid JSON."); } // never include the text
  if (account.project_id !== projectId) throw new Error("The service account belongs to a different Firebase project than the app.");
  return { projectId, apiKey, ownerEmails, account, appUrl: env.APP_URL || "" };
}

/** Sends Firebase's own "set / reset password" email. The link goes only to the inbox, never to the caller. */
export function setupEmailSender({ apiKey, appUrl }, fetchFn = fetch) {
  return async (email) => {
    const res = await fetchFn(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${encodeURIComponent(apiKey)}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestType: "PASSWORD_RESET", email, ...(appUrl ? { continueUrl: appUrl } : {}) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const detail = await res.json().catch(() => ({}));
      throw Object.assign(new Error("Firebase couldn't send the email."), { code: detail?.error?.message || `HTTP_${res.status}` });
    }
  };
}

export function createDepsProvider(env) {
  let deps = null;
  return () => {
    if (!deps) {
      const settings = readSettings(env);
      const app = getApps().find((a) => a.name === "team-api") || initializeApp({ credential: cert(settings.account), projectId: settings.projectId }, "team-api");
      deps = { auth: getAuth(app), db: getFirestore(app), sendSetupEmail: setupEmailSender(settings), ownerEmails: settings.ownerEmails };
    }
    return deps;
  };
}
