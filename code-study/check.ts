import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { readHistory } from "./history.ts";
import { type TaskId, tasks } from "./tasks.ts";

const args = process.argv.slice(2);
if (args.length && !(args[0] === "--entire" && args.length === 2))
  throw new Error("Expected --entire /path/to/entire");
const manifest = JSON.parse(
  readFileSync(new URL("./freeze.json", import.meta.url), "utf8"),
);
for (const [path, expected] of Object.entries(manifest.sha256)) {
  assert.match(path, /^[a-zA-Z0-9_./-]+$/);
  assert.ok(!path.startsWith("/") && !path.includes(".."));
  const actual = createHash("sha256")
    .update(readFileSync(new URL(path, import.meta.url)))
    .digest("hex");
  assert.equal(actual, expected, "Study file changed: " + path);
}
for (const id of Object.keys(tasks) as TaskId[]) {
  const { checkpoint, files } = readHistory(
    id,
    args[1] ? resolve(args[1]) : undefined,
  );
  console.log(
    id,
    checkpoint,
    Object.keys(files).length + " source files",
    args[1] ? "Git + Entire CLI verified" : "Git verified",
  );
}
console.log("Frozen file hashes checked", Object.keys(manifest.sha256).length);
