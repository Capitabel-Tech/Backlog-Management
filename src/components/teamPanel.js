// Team access (Firebase mode, owner only). The list is read from Firestore; every change goes through the server.
import { ROLES } from "../config/constants.js";
import { services, state } from "../state/store.js";
import { $, el } from "../utils/dom.js";
import { watchMembers } from "../services/firebaseBackend.js";
import { teamRequest } from "../services/teamApi.js";
import { ownerEmails } from "../config/env.js";

let unsub = null;
export function closeTeam() { if (unsub) { unsub(); unsub = null; } $("#drawer-root").replaceChildren(); }

export function openTeam() {
  closeTeam();
  const db = services.db;
  const call = (payload) => teamRequest(services.getToken, payload);
  const msg = el("div", { class: "flash", role: "status" });
  /** Runs one request with its control disabled, so a double click can't send it twice. */
  const run = async (control, fn) => {
    msg.textContent = ""; control.disabled = true;
    try { await fn(); } catch (e) { msg.textContent = e.message || "The request failed."; return false; } finally { control.disabled = false; }
    return true;
  };

  const list = el("ul", { class: "team-list" }, el("li", { class: "muted", text: "Loading…" }));
  const name = el("input", { type: "text", id: "team-name", placeholder: "Name (optional)", "aria-label": "Name", maxlength: 100 });
  const email = el("input", { type: "text", id: "team-email", placeholder: "name@capitabel.com", "aria-label": "Email", inputmode: "email", maxlength: 254 });
  const role = el("select", { id: "team-role", "aria-label": "Role" }, ...ROLES.map(([v, l]) => el("option", { value: v, text: l })));
  role.append(el("option", { value: "owner", text: "Owner · everything, plus manage the team (including owners) and epics" }));
  role.value = "contributor";
  const submit = el("button", { class: "btn primary", type: "submit", text: "Add and invite" });
  const form = el("form", { class: "idea-form", onsubmit: (e) => {
    e.preventDefault();
    const to = email.value.trim();
    run(submit, async () => {
      msg.textContent = "Sending…";
      const out = await call({ action: "invite", email: to, role: role.value, name: name.value.trim() });
      msg.textContent = out.emailSent ? `Invite sent to ${to}. Share the app link with them too.` : `${to} was added, but the email couldn't be sent. Use “Resend invite” below.`;
      name.value = ""; email.value = "";
    });
  } }, name, email, role, submit);

  const d = el("aside", { class: "drawer", role: "dialog", "aria-modal": "true", "aria-label": "Team access" },
    el("button", { class: "btn close", onclick: closeTeam, text: "Close" }),
    el("h2", { text: "Team access" }),
    el("p", { class: "muted", style: "margin:0", text: "Invited people get an email with a link to set their own password. Viewers can read; Contributors can edit tasks, ideas and comments; Editors can also change sprint settings, delete, import and export. Owners can manage this list and add, rename or delete epics. All owners have the same rights, including giving and removing Owner access." }),
    form, msg,
    ownerEmails.length ? el("p", { class: "muted", style: "font-size:12px;margin:0", text: "Permanent owner, can't be removed here: " + ownerEmails.join(", ") }) : null,
    list);

  unsub = watchMembers(db, (members) => {
    list.replaceChildren();
    if (!members.length) { list.append(el("li", { class: "muted", text: "No one added yet." })); return; }
    for (const m of members.sort((a, b) => (a.email || a.uid).localeCompare(b.email || b.uid))) {
      const label = m.email || `${m.uid} (old entry: remove it, then invite again)`;
      const self = m.uid === state.me; // changing or removing yourself is left to another owner
      const choices = [...ROLES.map(([v]) => v), "owner"];
      const sel = el("select", { "aria-label": "Role for " + label, disabled: !m.email || self, onchange: async () => {
        if (!(await run(sel, () => call({ action: "role", uid: m.uid, role: sel.value })))) sel.value = m.role;
      } }, ...choices.map((v) => { const o = el("option", { value: v, text: v[0].toUpperCase() + v.slice(1) }); if (v === m.role) o.selected = true; return o; }));
      const resend = m.email && !self ? el("button", { class: "btn", text: "Resend invite", onclick: () => run(resend, async () => { await call({ action: "resend", uid: m.uid }); msg.textContent = `Invite sent again to ${m.email}.`; }) }) : null;
      const remove = self ? null : el("button", { class: "btn", text: "Remove", onclick: () => {
        if (remove.dataset.confirm !== "1") { remove.dataset.confirm = "1"; remove.textContent = "Press again to remove"; return; }
        run(remove, async () => { const out = await call({ action: "remove", uid: m.uid }); msg.textContent = out.warning || `${label} no longer has access.`; });
      } });
      list.append(el("li", {}, el("span", { class: "txt", text: m.email && !m.inviteSentAt ? `${label} (invite email not sent)` : label }), sel, resend, remove));
    }
  }, (e) => { list.replaceChildren(el("li", { class: "muted", text: "Couldn't load the team (" + (e.code || e.message) + ")." })); });
  $("#drawer-root").append(el("div", { class: "scrim", onclick: closeTeam }), d);
  email.focus();
}
