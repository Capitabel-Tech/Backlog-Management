// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createWebServer } from "../../server/webServer.js";
import { createTeamHandler } from "../../server/handler.js";

let dir, server, port;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "pulse-web-"));
  mkdirSync(join(dir, "dist", "assets"), { recursive: true });
  writeFileSync(join(dir, "dist", "index.html"), "<title>board</title>");
  writeFileSync(join(dir, "dist", "assets", "app-abc.js"), "ok()");
  writeFileSync(join(dir, "dist", ".env"), "HIDDEN");
  writeFileSync(join(dir, "secret.txt"), "TOP-SECRET");
  const teamHandler = createTeamHandler(() => { throw new Error("not configured"); }, { log: { error: () => {} } });
  server = createWebServer({ root: join(dir, "dist"), teamHandler });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  port = server.address().port;
});
afterAll(async () => { await new Promise((r) => server.close(r)); rmSync(dir, { recursive: true, force: true }); });

/** Sends the path exactly as written (fetch would tidy away "../" before sending). */
const get = (path, { method = "GET", headers = {}, body } = {}) => new Promise((resolve, reject) => {
  const req = request({ host: "127.0.0.1", port, path, method, headers }, (res) => {
    let text = ""; res.on("data", (c) => { text += c; }); res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, text }));
  });
  req.on("error", reject); req.end(body);
});

describe("production web server", () => {
  it("serves the page and assets with security and cache headers", async () => {
    const page = await get("/");
    expect(page).toMatchObject({ status: 200, text: "<title>board</title>" });
    expect(page.headers).toMatchObject({ "x-frame-options": "DENY", "x-content-type-options": "nosniff", "cache-control": "no-cache" });
    const asset = await get("/assets/app-abc.js");
    expect(asset.headers["content-type"]).toContain("text/javascript");
    expect(asset.headers["cache-control"]).toContain("immutable");
    expect((await get("/", { method: "HEAD" })).text).toBe("");
  });
  it("never serves hidden files or anything outside the website folder", async () => {
    for (const path of ["/../secret.txt", "/%2e%2e/secret.txt", "/assets/..%2f..%2fsecret.txt", "/..%5csecret.txt", "/assets/%00", "/%E0%A4%A", "/.env", "/server/start.js", "/assets"]) {
      const out = await get(path);
      expect([path, out.status]).toEqual([path, 404]);
      expect(out.text).not.toMatch(/TOP-SECRET|HIDDEN/);
    }
    expect((await get("/", { method: "POST" })).status).toBe(405);
  });
  it("routes the team API and keeps its sign-in checks", async () => {
    const json = { "content-type": "application/json" };
    expect((await get("/api/team")).status).toBe(405);
    expect((await get("/api/team", { method: "POST", headers: json, body: "{}" })).status).toBe(401);
    const signed = await get("/api/team", { method: "POST", headers: { ...json, authorization: "Bearer x" }, body: "{}" });
    expect(signed.status).toBe(503);
    expect((await get("/api/team", { method: "POST", headers: json, body: "x".repeat(10_000) })).status).toBe(400);
  });
});
