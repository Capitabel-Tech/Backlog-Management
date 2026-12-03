// The team API, independent of any web host. Every request must come from a signed-in owner:
// one listed in the server settings, or one another owner appointed. All owners have the same rights.
import { createTeamService, normalizeEmail, TeamError } from "./teamService.js";

const ACTIONS = { invite: "invite", role: "setRole", resend: "resend", remove: "remove" };
const BAD_TOKEN = ["auth/argument-error", "auth/id-token-expired", "auth/id-token-revoked", "auth/invalid-id-token", "auth/user-disabled", "auth/user-not-found"];
const reply = (status, json) => ({ status, json });
const fail = (status, error) => reply(status, { error });

/** @param getDeps returns { auth, db, sendSetupEmail, ownerEmails }, or throws if the server isn't configured. */
export function createTeamHandler(getDeps, { log = console, now } = {}) {
  return async function handle({ method, headers, body }) {
    if (method !== "POST") return fail(405, "Use POST.");
    if (!String(headers["content-type"] || "").toLowerCase().startsWith("application/json")) return fail(415, "Send JSON.");
    const token = /^Bearer ([^\s]+)$/.exec(headers.authorization || "")?.[1];
    if (!token) return fail(401, "Sign in first.");

    let deps;
    try { deps = await getDeps(); }
    catch (e) { log.error("team API not configured:", e.message); return fail(503, "Invitations aren't set up on this server yet. See “Team invitations” in the README."); }

    try {
      let who;
      try { who = await deps.auth.verifyIdToken(token, true); } // true: reject revoked sessions and disabled accounts
      catch (e) { if (BAD_TOKEN.includes(e.code)) return fail(401, "Your sign-in has expired. Sign in again."); throw e; }
      const signedIn = who.email_verified === true && who.firebase?.sign_in_provider === "password";
      const primary = signedIn && deps.ownerEmails.map(normalizeEmail).includes(normalizeEmail(who.email));
      let isOwner = primary;
      if (signedIn && !primary) {
        const snap = await deps.db.collection("members").doc(who.uid).get();
        isOwner = snap.exists && snap.data().role === "owner" && snap.data().email === normalizeEmail(who.email);
      }
      if (!isOwner) return fail(403, "Only a board owner can manage the team.");

      let input;
      try { input = typeof body === "string" ? JSON.parse(body) : body; } catch { return fail(400, "The request isn't valid JSON."); }
      if (!input || typeof input !== "object" || !Object.hasOwn(ACTIONS, input.action)) return fail(400, "Unknown request.");

      const service = createTeamService({ ...deps, log, ...(now ? { now } : {}) });
      return reply(200, await service[ACTIONS[input.action]](input, who));
    } catch (e) {
      if (e instanceof TeamError) return fail(e.status, e.message);
      log.error("team API error:", e.code || e.name); // no request data or tokens in logs
      return fail(500, "Something went wrong on the server. Try again.");
    }
  };
}
