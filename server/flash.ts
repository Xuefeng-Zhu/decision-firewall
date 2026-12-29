import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { readEvidence } from "../study/flash/verify.mjs";
type Call = Pick<
  typeof import("../study/flash/run/call-01.json"),
  | "index"
  | "model"
  | "content"
  | "usage"
  | "startedAt"
  | "endedAt"
  | "finish"
  | "responseHash"
>;

export function flash() {
  const files = readEvidence();
  const parse = (name: string) => JSON.parse(files.get(name)!);
  const report: typeof import("../study/flash/run/report.json") =
    parse("report.json");
  const protocol: typeof import("../study/flash/run/protocol.json") =
    parse("protocol.json");
  const calls: Call[] = report.rows.map(({ index }) =>
    parse("call-" + String(index).padStart(2, "0") + ".json"),
  );
  return { report, protocol, calls };
}

// Re-read the original fixtures on every audit. Concurrent reviewers can share a run.
// The subprocess accepts no client data, model configuration or project credentials.
let running: Promise<void> | undefined;
export function recheckFlash() {
  const verification = fileURLToPath(
    new URL("../study/flash/verify.mjs", import.meta.url),
  );
  return (running ??= promisify(execFile)(process.execPath, [verification], {
    timeout: 45000,
    env: { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR },
  })
    .then(() => {})
    .finally(() => {
      running = undefined;
    }));
}
