// Dedicated internal preview. Cloud settings never enter the Pages build.
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { parseEnv } from "node:util";
import { build, preview } from "vite";
import { cloudSettings } from "../src/cloud-config.ts";
import { teamReplay } from "./team-replay.mjs";
import { prepareAssets } from "./pages-assets.mjs";

const host = "127.0.0.1";
const port = 4408;
const root = "http://" + host + ":" + port + "/decision-firewall/";
const envFile = "teams/.env.local";
const buildOnly = process.argv[2] === "--build-only";
if (process.argv.length > (buildOnly ? 3 : 2))
  throw new Error(
    "Use npm run teams:dev or npm run teams:dev -- --build-only.",
  );

function teamSettings() {
  if (!existsSync(envFile))
    throw new Error("Missing teams/.env.local. See docs/cloud-auth.md.");
  const { VITE_WORKOS_CLIENT_ID, CONVEX_URL } = parseEnv(
    readFileSync(envFile, "utf8"),
  );
  const settings = cloudSettings(
    { VITE_WORKOS_CLIENT_ID, VITE_CONVEX_URL: CONVEX_URL },
    root,
  );
  if (!settings || !settings.convexUrl.startsWith("https://"))
    throw new Error(
      "Set VITE_WORKOS_CLIENT_ID and the team deployment CONVEX_URL in teams/.env.local.",
    );
  return settings;
}
const config = teamSettings();
const replay = await teamReplay(parseEnv(readFileSync(envFile, "utf8")));
const files = [
  "review.json",
  "study.json",
  "broken.mjs",
  "quiet.mjs",
  "fixed.mjs",
];
if (!files.every((file) => existsSync("hosted/generated/" + file))) {
  console.log(
    "Preparing the guided example in an isolated local Convex backend.",
  );
  const generated = spawnSync(
    process.execPath,
    ["scripts/convex.mjs", "--pages"],
    { stdio: "inherit" },
  );
  if (generated.status !== 0)
    throw new Error(
      "Could not prepare the guided example. See docs/convex.md.",
    );
}

// Build the same browser handlers as Pages with explicit, separate output.
// Never copy an environment file or forward a private API key into Vite.
const staging = { mode: "pages", build: { outDir: "dist-teams" } };
await build({
  ...staging,
  define: {
    "import.meta.env.VITE_LOCAL_REPLAY": JSON.stringify(
      replay ? "enabled" : "",
    ),
    "import.meta.env.VITE_WORKOS_CLIENT_ID": JSON.stringify(config.clientId),
    "import.meta.env.VITE_CONVEX_URL": JSON.stringify(config.convexUrl),
  },
});
prepareAssets(config);
if (!buildOnly) {
  const server = await preview({
    ...staging,
    preview: {
      host,
      port,
      strictPort: true,
      cors: false,
      headers: {
        "Cache-Control": "no-store",
        "X-Frame-Options": "DENY",
        "X-Robots-Tag": "noindex, nofollow",
        "Referrer-Policy": "no-referrer",
      },
    },
    plugins: [
      {
        name: "team-loopback-only",
        configurePreviewServer(server) {
          server.middlewares.use((request, response, next) => {
            if (request.headers.host !== host + ":" + port) {
              response.writeHead(403);
              response.end("Use the registered loopback address.");
              return;
            }
            if (request.url === "/decision-firewall/local-replay") {
              if (
                !replay ||
                request.method !== "GET" ||
                request.headers["sec-fetch-site"] !== "same-origin" ||
                request.headers["x-df-replay"] !== "1"
              ) {
                response.writeHead(403).end();
                return;
              }
              response
                .writeHead(200, {
                  "Content-Type": "application/json",
                  "Cache-Control": "no-store",
                  "X-Content-Type-Options": "nosniff",
                })
                .end(replay);
              return;
            }
            next();
          });
        },
      },
    ],
  });
  console.log("Internal WorkOS Staging · " + root + "#teams");
  const stop = async () => {
    await server.close();
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
