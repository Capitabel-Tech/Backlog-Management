export const today = () => new Date().toISOString().slice(0, 10);
/** Days since epoch for an ISO date (UTC). */
export const day = (d) => new Date(d + "T00:00:00Z").getTime() / 864e5;
export const fmt = (d) => (d ? new Date(d + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }) : "—");
export function addDays(d, n) { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
