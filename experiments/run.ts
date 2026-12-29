import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { json, key, model, protocol, root, sha, type Raw } from "./protocol.ts";

// One explicitly supplied run label. No CLI or environment override can
// select a hosted model. Repeated runs cannot replace the first capture.
const label = process.argv[2] ?? "";
if (!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(label))
  throw Error("Usage: node --import tsx experiments/run.ts NEW_RUN_NAME");
const folder = join(root, label);
const base = "http://127.0.0.1:4898/v1";
const models = await fetch(base + "/models", {
  redirect: "error",
  signal: AbortSignal.timeout(3000),
});
const available = await models.json();
if (
  !models.ok ||
  available.data?.length !== 1 ||
  available.data[0].id !== model
)
  throw Error("Expected one local Qwen model");
const plan = protocol();
mkdirSync(folder);
for (const dir of ["raw", "patches", "routes"]) mkdirSync(join(folder, dir));
const seal = {
  startedAt: new Date().toISOString(),
  hash: sha(json(plan)),
  protocol: plan,
};
writeFileSync(join(folder, "plan.json"), json(seal), { flag: "wx" });
console.log("Locked first-attempt plan", seal.hash, seal.startedAt);
for (const call of plan.calls) {
  const startedAt = new Date().toISOString();
  const request = json(call.request);
  let raw: Raw = { requestHash: sha(request), startedAt, status: 0, body: "" };
  try {
    const response = await fetch(base + "/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      redirect: "error",
      body: request,
      signal: AbortSignal.timeout(60000),
    });
    raw = { ...raw, status: response.status, body: await response.text() };
  } catch {
    raw.body = "Local inference transport failed.";
  }
  writeFileSync(join(folder, "raw", key(call) + ".json"), json(raw), {
    flag: "wx",
  });
  console.log(key(call), raw.status);
}
// The grading module is imported only after the last proposal is on disk.
const { audit } = await import("./audit.ts");
const { rows, ...summary } = audit(label, true);
console.log(summary);
