// Account creation and invitations. Server only: uses the Firebase Admin SDK, which bypasses Firestore rules.
// Dependencies are passed in, so this logic can be tested without Firebase.
import { randomBytes } from "node:crypto";
import { ROLES } from "../src/config/constants.js";

const ROLE_IDS = ROLES.map(([id]) => id);
export const RESEND_WAIT_MS = 60_000;

/** An error whose message is safe to show to the owner. */
export class TeamError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export const normalizeEmail = (value) => String(value ?? "").trim().toLowerCase();
const randomPassword = () => "Aa1!" + randomBytes(32).toString("base64url"); // never stored, returned or logged

function checkEmail(value) {
  const email = normalizeEmail(value);
  if (email.length > 254 || !/^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(email)) throw new TeamError(400, "Enter a valid email address.");
  return email;
}
const ASSIGNABLE = [...ROLE_IDS, "owner"]; // only owners reach this service, and all owners are equal
function checkRole(role) {
  if (!ASSIGNABLE.includes(role)) throw new TeamError(400, "Choose a role: viewer, contributor, editor or owner.");
  return role;
}
function checkUid(uid) {
  if (typeof uid !== "string" || !uid || uid.length > 254 || uid.includes("/")) throw new TeamError(400, "Choose a team member.");
  return uid;
}

export function createTeamService({ auth, db, sendSetupEmail, ownerEmails, now = () => new Date(), log = console }) {
  const owners = ownerEmails.map(normalizeEmail);
  const memberRef = (uid) => db.collection("members").doc(uid);
  const findUser = async (email) => {
    try { return await auth.getUserByEmail(email); }
    catch (e) { if (e.code === "auth/user-not-found") return null; throw e; }
  };

  /** Returns false (and the member stays listed, so the owner can resend) when the email can't be sent. */
  async function trySend(email, uid) {
    try { await sendSetupEmail(email); }
    catch (e) { log.error("invite email failed:", e.code || e.name); return false; }
    await memberRef(uid).update({ inviteSentAt: now().toISOString() });
    return true;
  }

  /**
   * An account that already exists may have been created by someone else using this address.
   * Replace its password and end its sessions, so only whoever reads the email can get in.
   */
  async function reclaim(user, name) {
    const unproven = user.emailVerified ? [] : (user.providerData || []).map((p) => p.providerId).filter((p) => p !== "password");
    await auth.updateUser(user.uid, {
      password: randomPassword(), disabled: false,
      ...(unproven.length ? { providersToUnlink: unproven } : {}),
      ...(name && !user.displayName ? { displayName: name } : {}),
    });
    await auth.revokeRefreshTokens(user.uid);
    return user;
  }

  return {
    async invite(input, caller) {
      const email = checkEmail(input.email), role = checkRole(input.role);
      const name = String(input.name ?? "").trim().slice(0, 100);
      if (owners.includes(email)) throw new TeamError(400, "That email belongs to an owner, who already has full access.");

      let user = await findUser(email);
      if (user && (await memberRef(user.uid).get()).exists) throw new TeamError(409, "That person is already on the team. Change their role or resend the invite below.");
      if (!user) {
        try { user = await auth.createUser({ email, password: randomPassword(), emailVerified: false, ...(name ? { displayName: name } : {}) }); }
        catch (e) {
          if (e.code !== "auth/email-already-exists") throw e;
          user = await reclaim(await auth.getUserByEmail(email), name); // someone created it a moment ago
        }
      } else await reclaim(user, name);

      await memberRef(user.uid).set({ email, role, addedBy: caller.uid, addedAt: now().toISOString(), inviteSentAt: null });
      return { uid: user.uid, emailSent: await trySend(email, user.uid) };
    },

    async setRole(input, caller) {
      const uid = checkUid(input.uid), role = checkRole(input.role);
      if (uid === caller.uid) throw new TeamError(400, "You can't change your own role. Ask another owner.");
      if (!(await memberRef(uid).get()).exists) throw new TeamError(404, "That person is no longer on the team.");
      await memberRef(uid).update({ role });
      return { uid, role };
    },

    async resend(input) {
      const uid = checkUid(input.uid);
      const snap = await memberRef(uid).get();
      const member = snap.exists ? snap.data() : null;
      if (!member?.email) throw new TeamError(404, "That person is no longer on the team. Invite them again.");
      if (member.inviteSentAt && now() - new Date(member.inviteSentAt) < RESEND_WAIT_MS) throw new TeamError(429, "An invite was just sent. Wait a minute before sending another.");
      if (!(await trySend(member.email, uid))) throw new TeamError(502, "The email couldn't be sent. Try again later.");
      return { uid, emailSent: true };
    },

    async remove(input, caller) {
      const uid = checkUid(input.uid);
      if (uid === caller.uid) throw new TeamError(400, "You can't remove yourself.");
      const snap = await memberRef(uid).get();
      if (!snap.exists) throw new TeamError(404, "That person is no longer on the team.");
      const email = normalizeEmail(snap.data().email);
      await memberRef(uid).delete(); // first: the database rules stop their access as soon as this is gone
      if (!email || owners.includes(email)) return { uid, accountDisabled: false }; // old-style entry, or an owner's account
      try {
        await auth.updateUser(uid, { disabled: true });
        await auth.revokeRefreshTokens(uid);
        return { uid, accountDisabled: true };
      } catch (e) {
        log.error("could not disable removed account:", e.code || e.name);
        return { uid, accountDisabled: false, warning: "Board access was removed, but the sign-in account couldn't be disabled. Disable it in Firebase → Authentication → Users." };
      }
    },
  };
}
