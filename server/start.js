// `npm start`: run after `npm run build`. Settings come from the host's environment variables.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createDepsProvider } from "./deps.js";
import { createTeamHandler } from "./handler.js";
import { createWebServer } from "./webServer.js";

const root = fileURLToPath(new URL("../dist", import.meta.url));
if (!existsSync(`${root}/index.html`)) {
  console.error("No built website found. Run `npm run build` first.");
  process.exit(1);
}
const port = Number(process.env.PORT) || 3000;
createWebServer({ root, teamHandler: createTeamHandler(createDepsProvider(process.env)) })
  .listen(port, "0.0.0.0", () => console.log(`PULSE Delivery Board listening on port ${port}`));
