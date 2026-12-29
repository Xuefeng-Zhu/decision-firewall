import {
  readFileSync,
  writeFileSync,
  existsSync,
  copyFileSync,
  mkdtempSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { isDeepStrictEqual } from "node:util";
export const model = "deepseek-v4.1-flash-free";
export const canonical = "deepseek/deepseek-v4.1-flash-1214";
export const url = "https://opencode.ai/inference/openai/v1/chat/completions";
export const catalog = "https://opencode.ai/zen/v1/models";
export function eligible(m) {
  return (
    m?.id === model &&
    m.canonical_id === canonical &&
    m.name === "DeepSeek V4.1 Flash 1214 Free" &&
    m.api?.["chat-completions"]?.base_url + "/chat/completions" === url &&
    isDeepStrictEqual(m.cost, {
      text: { input: { price: 0, cache: { read: 0 } }, output: { price: 0 } },
    })
  );
}
export function body(messages, schema) {
  return {
    model,
    messages,
    stream: true,
    stream_options: { include_usage: true },
    max_completion_tokens: 4096,
    temperature: 0,
    seed: 1042,
    thinking: { type: "disabled" },
    response_format: {
      type: "json_schema",
      json_schema: { name: "patch", strict: true, schema },
    },
  };
}
export function collect(dir, request) {
  mkdirSync(dir, { mode: 0o700 });
  const record = (name, bytes) =>
    writeFileSync(join(dir, name), bytes, { flag: "wx", mode: 0o600 });
  const root = mkdtempSync(join(tmpdir(), "dfw-trial-"));
  const env = {
    PATH: process.env.PATH,
    HOME: join(root, "home"),
    OPENCODE_DISABLE_AUTOUPDATE: "1",
    OPENCODE_DISABLE_PROJECT_CONFIG: "1",
    OPENCODE_DISABLE_DEFAULT_PLUGINS: "1",
    OPENCODE_DISABLE_LSP_DOWNLOAD: "1",
    OPENCODE_DISABLE_CLAUDE_CODE: "1",
  };
  for (const name of ["CONFIG", "DATA", "CACHE", "STATE"])
    env["XDG_" + name + "_HOME"] = join(root, name);
  const cwd = join(root, "workspace");
  const config = join(root, "CONFIG", "opencode");
  for (const name of [env.HOME, cwd, join(config, "plugins")])
    mkdirSync(name, { recursive: true });
  const meta = {
    catalog,
    url,
    startedAt: new Date().toISOString(),
    version: null,
    error: null,
  };
  try {
    const client = {
      cwd,
      env,
      encoding: "utf8",
      timeout: 20000,
      stdio: ["ignore", "pipe", "pipe"],
    };
    meta.version = execFileSync("opencode", ["--version"], client).trim();
    if (meta.version !== "opencode v2.6.7") throw Error("CLI version changed");
    const inventory = JSON.parse(
      execFileSync(
        "curl",
        [
          "-q",
          "-fsS",
          "--max-time",
          "15",
          "-H",
          "Cache-Control: no-cache",
          catalog,
        ],
        { ...client, maxBuffer: 8 * 1024 * 1024 },
      ),
    ).data;
    const entry = inventory.find((m) => m.id === model) ?? null;
    meta.checkedAt = new Date().toISOString();
    record("catalog.json", JSON.stringify(entry, null, 2));
    if (!eligible(entry) || request.model !== model)
      throw Error("Exact free model unconfirmed");
    const { temperature, seed, thinking, response_format } = request;
    const settings = {
      update: "disable",
      share: "disabled",
      snapshots: false,
      warming: false,
      permissions: [{ action: "*", resource: "*", effect: "deny" }],
      agents: {
        bench: { mode: "primary", system: request.messages[0].content },
      },
      providers: {
        opencode: {
          models: {
            [model]: { body: { temperature, seed, thinking, response_format } },
          },
        },
      },
    };
    writeFileSync(join(config, "opencode.json"), JSON.stringify(settings));
    writeFileSync(
      join(env.HOME, "trial.json"),
      JSON.stringify({ ...meta, request }),
    );
    copyFileSync(
      new URL("./observer.js", import.meta.url),
      join(config, "plugins", "observe.js"),
    );
    const out = spawnSync(
      "opencode",
      [
        "run",
        "--standalone",
        "--format",
        "json",
        "--title",
        "Synthetic comparison",
        "--agent",
        "bench",
        "-m",
        "opencode/" + model,
        request.messages[1].content,
      ],
      { ...client, timeout: 100000, maxBuffer: 8 * 1024 * 1024 },
    );
    meta.exit = out.status;
    const read = (name) =>
      existsSync(join(env.HOME, name))
        ? readFileSync(join(env.HOME, name), "utf8")
        : null;
    const events = (out.stdout || "")
      .trim()
      .split("\n")
      .flatMap((line) => {
        try {
          return [JSON.parse(line)];
        } catch {
          return [];
        }
      });
    meta.costs = events
      .filter((e) => e.type === "step_finish")
      .map((e) => e.part?.cost ?? null);
    meta.cliErrors = events
      .filter((e) => e.type === "error")
      .map((e) => e.error?.type ?? "unknown");
    meta.sentAt = read("sent.txt");
    meta.receivedAt = read("received.txt");
    meta.http = Number(read("status.txt")) || null;
    for (const file of ["request.json", "response.sse"]) {
      const path = join(env.HOME, file);
      if (existsSync(path)) {
        const raw = readFileSync(path);
        if (
          /Bearer [a-zA-Z0-9_./+-]{10,}|\/Users\/|sk-[a-zA-Z0-9]{24,}|-----BEGIN PRIVATE KEY/.test(
            raw.toString(),
          )
        )
          throw Error("Unexpected private data");
        record(file, raw);
      }
    }
    meta.error =
      read("blocked.txt") ??
      (out.error
        ? "CLI timeout or process failure"
        : !meta.sentAt
          ? "No captured request"
          : !meta.receivedAt
            ? "No captured response"
            : meta.http !== 200
              ? "Provider error"
              : null);
  } catch (e) {
    meta.error = [
      "Exact free model unconfirmed",
      "CLI version changed",
      "Unexpected private data",
    ].includes(e.message)
      ? e.message
      : "Catalog or client initialization error";
  } finally {
    meta.endedAt = new Date().toISOString();
    record("meta.json", JSON.stringify(meta, null, 2));
    rmSync(root, { recursive: true, force: true });
  }
  return meta;
}
