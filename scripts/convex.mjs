// Local-only Convex. Never point the CLI at the enclosing checkout's .env or account.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const guideTest = process.argv[2] === "--guide";
const browserTest = process.argv[2] === "--browser" || guideTest;
const pages = process.argv[2] === "--pages";
const sentryConnect = process.argv[2] === "--sentry-connect";
if (
  sentryConnect &&
  (process.argv.length !== 4 ||
    !/^--project=[1-9][0-9]{1,19}$/.test(process.argv[3]))
) {
  throw new Error(
    "Use --sentry-connect --project=<numeric development project ID>",
  );
}
const test =
  process.argv[2] === "--test" || browserTest || pages || sentryConnect;
const withApp = process.argv[2] === "--app";
const host = "127.0.0.1";
const version = "precompiled-2026-12-21-26984c6";
const binary = process.env.DF_CONVEX_BINARY
  ? resolve(process.env.DF_CONVEX_BINARY)
  : join(
      homedir(),
      ".cache",
      "convex",
      "binaries",
      version,
      "convex-local-backend",
    );
if (!existsSync(binary))
  throw new Error(
    "Convex backend missing. Set DF_CONVEX_BINARY to the local executable. See docs/convex.md.",
  );

async function freePort(port) {
  const socket = createServer().listen(port, host);
  await once(socket, "listening");
  const selected = socket.address().port;
  socket.close();
  await once(socket, "close");
  return selected;
}

const port = await freePort(test ? 0 : 5392);
let site = await freePort(test ? 0 : 5393);
while (site === port) site = await freePort(0);
const url = `http://${host}:${port}`;
const name = "decision-firewall-" + randomBytes(6).toString("hex");
const local = resolve(".local");
mkdirSync(local, { recursive: true, mode: 0o700 });
const scratch = mkdtempSync(join(local, "convex-session-"));
const data = test ? scratch : join(local, "convex");
mkdirSync(data, { recursive: true, mode: 0o700 });
const env = {
  PATH: process.env.PATH,
  HOME: scratch,
  CI: "1",
  CONVEX_PROVISION_HOST: "http://127.0.0.1:1",
  CONVEX_VERSION_API_ORIGIN: "http://127.0.0.1:1",
  RUST_LOG: "error",
};
let backend;
let worker;
let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    worker?.kill();
    backend?.kill();
  });

async function nodeTask(args, cwd, extra) {
  if (stopping || backend.exitCode !== null || backend.signalCode)
    throw new Error("Local Convex stopped.");
  worker = spawn(process.execPath, args, {
    cwd,
    env: { ...env, ...extra },
    stdio: ["ignore", "inherit", "inherit"],
  });
  const [status] = await once(worker, "exit");
  worker = undefined;
  if (status !== 0) throw new Error("Local Convex task failed.");
}

async function ready() {
  for (let attempt = 0; attempt < 150; ++attempt) {
    if (stopping || backend.exitCode !== null || backend.signalCode) break;
    const response = await fetch(url + "/instance_name", {
      signal: AbortSignal.timeout(500),
      redirect: "error",
    }).catch(() => null);
    if (response) {
      if (response.ok && (await response.text()) === name) return;
      throw new Error("Unexpected service on the local Convex port.");
    }
    await sleep(100);
  }
  throw new Error("Could not start the local Convex backend.");
}

try {
  // Same ephemeral bootstrap as Convex's account-free dev mode. No key file,
  // inherited credentials, telemetry or public listener. The DB alone persists.
  const instance = [
    "--instance-name",
    name,
    "--instance-secret",
    randomBytes(32).toString("hex"),
  ];
  const init = spawnSync(binary, ["keygen", "admin-key", ...instance], {
    env,
    encoding: "utf8",
  });
  if (init.status !== 0 || !init.stdout.trim())
    throw new Error("Local Convex initialization failed.");
  backend = spawn(
    binary,
    [
      "--disable-beacon",
      "--control-plane-url",
      env.CONVEX_PROVISION_HOST,
      "--interface",
      host,
      "--port",
      String(port),
      "--site-proxy-port",
      String(site),
      ...instance,
      "--local-storage",
      "storage",
      "ledger.sqlite3",
    ],
    { cwd: data, env, stdio: ["ignore", "ignore", "inherit"] },
  );
  const exited = once(backend, "exit");
  backend.once("exit", () => worker?.kill());
  await ready();

  // The scratch project sees only our functions, shared verifier and manifest.
  copyFileSync("package.json", join(scratch, "package.json"));
  for (const dir of ["convex", "shared"])
    symlinkSync(resolve(dir), join(scratch, dir), "dir");
  await nodeTask(
    [
      resolve("node_modules/convex/bin/main.js"),
      "dev",
      "--once",
      "--typecheck",
      "disable",
      "--codegen",
      "disable",
      "--tail-logs",
      "disable",
    ],
    scratch,
    {
      CONVEX_SELF_HOSTED_URL: url,
      CONVEX_SELF_HOSTED_ADMIN_KEY: init.stdout.trim(),
    },
  );
  console.log(`Decision Firewall · Convex ready at ${url}`);
  if (test) {
    await nodeTask(
      sentryConnect
        ? ["--import", "tsx", "scripts/sentry-connect.ts", process.argv[3]]
        : pages
          ? ["--import", "tsx", "scripts/pages-data.ts"]
          : browserTest
            ? [
                "--import",
                "tsx",
                "scripts/browser.ts",
                ...(guideTest ? ["--guide"] : []),
              ]
            : ["--import", "tsx", "--test", "tests/convex.integration.ts"],
      process.cwd(),
      {
        DF_CONVEX_TEST_URL: url,
        ...(sentryConnect ? { DF_CONVEX_TEST_NAME: name } : {}),
        ...(browserTest
          ? {
              DF_SCREENSHOTS: process.env.DF_SCREENSHOTS,
              DF_CHROMIUM: process.env.DF_CHROMIUM,
            }
          : {}),
      },
    );
  } else if (withApp) {
    await nodeTask(
      ["--import", "tsx", "server/index.ts", "--convex"],
      process.cwd(),
      {
        DF_PORT: process.env.DF_PORT,
      },
    );
  } else {
    await exited;
    if (!stopping) throw new Error("Local Convex backend exited unexpectedly.");
  }
} catch (error) {
  if (!stopping) throw error;
} finally {
  if (backend && backend.exitCode === null && !backend.signalCode) {
    backend.kill();
    await once(backend, "exit");
  }
  rmSync(scratch, { recursive: true, force: true });
}
