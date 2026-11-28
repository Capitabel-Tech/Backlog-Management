import { defineConfig, devices } from "@playwright/test";
// Runs the production build in local mode (no Firebase needed).
// First time on a new machine: `npx playwright install chromium`.
// To use an existing Chrome instead, set PW_CHROME_PATH=/path/to/chrome.
const launchOptions = process.env.PW_CHROME_PATH ? { executablePath: process.env.PW_CHROME_PATH } : {};
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  fullyParallel: false,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:4173", trace: "retain-on-failure", launchOptions },
  webServer: { command: "npm run build && npx vite preview --port 4173 --strictPort", env: { ...process.env, VITE_BACKEND: "local" }, url: "http://localhost:4173", reuseExistingServer: false, timeout: 120_000 },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], launchOptions } },
    { name: "mobile", use: { ...devices["Pixel 7"], launchOptions }, grep: /@mobile/ },
  ],
});
