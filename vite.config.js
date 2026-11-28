import { defineConfig, loadEnv } from "vite";

/** Runs the team API at /api/team during `npm run dev` and `npm run preview`, with server-only settings from .env.local. */
function teamApi(env) {
  const mount = async (server) => {
    const [{ createDepsProvider }, { createTeamHandler }, { toNodeListener }] = await Promise.all([
      import("./server/deps.js"), import("./server/handler.js"), import("./server/nodeAdapter.js"),
    ]);
    server.middlewares.use("/api/team", toNodeListener(createTeamHandler(createDepsProvider(env))));
  };
  return { name: "team-api", configureServer: mount, configurePreviewServer: mount };
}

export default defineConfig(({ mode }) => ({
  // loadEnv with "" also reads non-VITE settings. Only VITE_* values are ever given to browser code.
  plugins: mode === "test" ? [] : [teamApi({ ...loadEnv(mode, process.cwd(), ""), ...process.env })],
  // The dev server must never hand out settings, real data, server code or key files.
  server: { fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/private-data/**", "**/server/**", "**/*adminsdk*.json", "**/*service-account*.json", "**/*serviceAccount*.json"] } },
  build: { target: "es2020", sourcemap: false, chunkSizeWarningLimit: 900 },
  test: { environment: "jsdom", include: ["tests/unit/**/*.test.js"] },
}));
