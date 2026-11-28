// Builds firestore.rules from the template with your owner emails and the app's allowed values.
// Usage: OWNER_EMAILS="you@capitabel.com,cofounder@capitabel.com" npm run rules:build
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { EPICS, IDEA_SOURCES, OWNERS, PRIORITIES, STATUS_ALL, TYPES } from "../src/config/constants.js";
const arg = (name) => { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : ""; }; // works in every shell, unlike VAR=value
let owners = arg("owners") || process.env.OWNER_EMAILS || "";
if (!owners && existsSync(".env.local")) owners = (readFileSync(".env.local", "utf8").match(/^VITE_OWNER_EMAILS=(.*)$/m) || [])[1] || "";
const list = owners.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
if (!list.length) { console.error("Set OWNER_EMAILS (or VITE_OWNER_EMAILS in .env.local) to at least one email."); process.exit(1); }
if (list.some((e) => !/^[^@\s"']+@[^@\s"']+\.[^@\s"']+$/.test(e))) { console.error("One of the owner emails looks invalid:", list.join(", ")); process.exit(1); }

const quoted = (values) => values.map((v) => `'${String(v).replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`).join(", ");
const fill = {
  __OWNERS__: list, __EPICS__: EPICS, __TYPES__: TYPES, __PRIORITIES__: PRIORITIES,
  __OWNER_NAMES__: OWNERS, __STATUSES__: STATUS_ALL.map(([id]) => id), __IDEA_SOURCES__: IDEA_SOURCES,
};
let out = readFileSync("firebase/firestore.rules.template", "utf8");
for (const [mark, values] of Object.entries(fill)) out = out.replaceAll(mark, () => quoted(values));
const left = out.match(/__[A-Z_]+__/);
if (left) { console.error("Unfilled placeholder in the rules template:", left[0]); process.exit(1); }

const target = arg("out") || "firebase/firestore.rules";
writeFileSync(target, out);
console.log(`${target} written with ${list.length} owner(s): ${list.join(", ")}`);
