// A small web server for hosts that run one Node process (such as Render):
// it serves the built website from dist/ and the team API at /api/team.
import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { toNodeListener } from "./nodeAdapter.js";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon",
  ".woff": "font/woff", ".woff2": "font/woff2",
};
// Same headers as vercel.json.
const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

/** Maps a request path to a file inside `root`, or null for anything outside it, hidden, or malformed. */
export function fileFor(root, url) {
  let path;
  try { path = decodeURIComponent(String(url).split(/[?#]/)[0]); } catch { return null; }
  if (!path.startsWith("/") || path.includes("\0") || path.includes("\\")) return null;
  if (path.split("/").some((part) => part.startsWith("."))) return null; // "..", ".env" and other hidden names
  const file = resolve(join(root, path === "/" ? "index.html" : path));
  return file.startsWith(resolve(root) + sep) ? file : null;
}

export function createWebServer({ root, teamHandler }) {
  const api = toNodeListener(teamHandler);
  return createServer(async (req, res) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    const end = (status, text) => { res.statusCode = status; res.setHeader("Content-Type", "text/plain; charset=utf-8"); res.end(text); };
    try {
      if (req.url.split("?")[0] === "/api/team") return await api(req, res);
      if (req.method !== "GET" && req.method !== "HEAD") return end(405, "Method not allowed");
      const file = fileFor(root, req.url);
      const info = file ? await stat(file).catch(() => null) : null;
      if (!info?.isFile()) return end(404, "Not found");
      res.setHeader("Content-Type", TYPES[extname(file)] || "application/octet-stream");
      res.setHeader("Content-Length", info.size);
      // Files in assets/ have a content hash in their name; the page itself must always be checked again.
      res.setHeader("Cache-Control", req.url.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache");
      if (req.method === "HEAD") return res.end();
      createReadStream(file).on("error", () => res.destroy()).pipe(res);
    } catch {
      if (res.headersSent) res.destroy(); else end(500, "Server error");
    }
  });
}
