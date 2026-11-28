// Vercel server function: POST /api/team. The logic lives in server/ so another host can reuse it.
import { createDepsProvider } from "../server/deps.js";
import { createTeamHandler } from "../server/handler.js";
import { toNodeListener } from "../server/nodeAdapter.js";

export default toNodeListener(createTeamHandler(createDepsProvider(process.env)));
