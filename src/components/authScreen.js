// Sign-in screen (Firebase mode). Replaces Claude's built-in identity.
import { el } from "../utils/dom.js";
import { resetPassword, signInWithEmail, signOut } from "../services/firebaseBackend.js";

const friendly = (e) => ({
  "auth/invalid-credential": "Email or password is incorrect.", "auth/wrong-password": "Email or password is incorrect.", "auth/user-not-found": "Email or password is incorrect.",
  "auth/user-disabled": "This account no longer has access. Contact the board owner.",
  "auth/operation-not-allowed": "This sign-in method isn't turned on in Firebase yet.",
  "auth/invalid-email": "Enter a valid email address.",
  "auth/too-many-requests": "Too many attempts. Wait a few minutes and try again.", 
  "auth/unauthorized-domain": "This web address isn't authorised in Firebase yet (Authentication → Settings → Authorised domains).",
  "auth/network-request-failed": "No connection. Check your internet and try again.",
}[e?.code] || e?.message || "Something went wrong.");

/** Sign-in only: accounts are created when the owner invites someone. */
export function renderAuthScreen(root, auth) {
  const msg = el("div", { class: "flash", role: "status" });
  const email = el("input", { type: "email", id: "auth-email", autocomplete: "username", placeholder: "you@capitabel.com" });
  const pw = el("input", { type: "password", id: "auth-password", autocomplete: "current-password", placeholder: "Password" });
  const busy = (b) => card.querySelectorAll("button").forEach((x) => { x.disabled = b; });
  const run = async (fn) => { msg.textContent = ""; busy(true); try { await fn(); } catch (e) { msg.textContent = friendly(e); } finally { busy(false); } };
  const form = el("form", { class: "auth-form", onsubmit: (e) => { e.preventDefault(); run(async () => { await signInWithEmail(auth, email.value.trim(), pw.value); }); } },
    el("label", {}, "Email", email), el("label", {}, "Password", pw),
    el("button", { class: "btn primary", type: "submit", text: "Sign in" }));
  const card = el("div", { class: "panel auth-card" },
    el("span", { class: "eyebrow", text: "Capitabel · PULSE" }), el("h1", { text: "Delivery Board" }),
    el("p", { class: "muted", text: "Sign in to see the shared board. Access is by invitation: use the link in your invitation email to set your password first." }),
    form,
    el("div", { class: "auth-links" },
      el("button", { class: "link", type: "button", text: "Forgot password?", onclick: () => run(async () => {
        if (!email.value.trim()) throw { message: "Enter your email first." };
        await resetPassword(auth, email.value.trim());
        msg.textContent = "If an account exists for that email, a reset link is on its way. Check your spam folder too.";
      }) })),
    msg);
  root.replaceChildren(el("div", { class: "auth-wrap" }, card));
}

/** Shown when signed in but not allowed in yet (not on the team, or email not verified). */
export function renderNoAccess(root, auth, fbUser, reason) {
  const text = reason === "unverified"
    ? `We sent a verification link to ${fbUser.email}. Open it, then come back and press “I've verified”.`
    : reason === "error" ? "The board couldn't check your access. Check your connection and try again."
    : reason === "password_required" ? "Sign out, then sign in with your email and password. No password yet? Use “Forgot password?” on the sign-in screen."
    : `You're signed in as ${fbUser.email}, but you don't have access to this board. Ask the board owner to invite you.`;
  const msg = el("div", { class: "flash", role: "status" });
  root.replaceChildren(el("div", { class: "auth-wrap" }, el("div", { class: "panel auth-card" },
    el("span", { class: "eyebrow", text: "Capitabel · PULSE" }), el("h1", { text: reason === "unverified" ? "Verify your email" : "No access yet" }),
    el("p", { class: "muted", text }),
    el("div", { style: "display:flex;gap:8px;flex-wrap:wrap" },
      el("button", { class: "btn primary", text: reason === "unverified" ? "I've verified" : "Try again", onclick: async () => { await fbUser.reload().catch(() => {}); location.reload(); } }),
      reason === "unverified" ? el("button", { class: "btn", text: "Resend link", onclick: async () => { try { await fbUser.sendEmailVerification(); msg.textContent = "Sent."; } catch (e) { msg.textContent = friendly(e); } } }) : null,
      el("button", { class: "btn", text: "Sign out", onclick: () => signOut(auth) })), msg)));
}
