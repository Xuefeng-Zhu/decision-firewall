import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { validatePolicy, type Rule } from "../shared/assessment.ts";
import {
  checkName,
  orderPath,
  orderRules,
  sourceUrl,
  type Decision,
  type Binding,
} from "../shared/pr.ts";
import type { Candidate } from "../shared/discover-rules.ts";

export const digest = (text: string) =>
  createHash("sha256").update(text).digest("hex");
export function decide(
  repo: string,
  branch: string,
  source: Candidate,
  version: number,
  approval: {
    reviewer: string;
    rules: Rule[];
    target: Binding;
    confirmed: boolean;
    resolved?: boolean;
  },
): Decision {
  if (
    approval.confirmed !== true ||
    (source.conflict && approval.resolved !== true)
  )
    throw Error(
      "Confirm the decision and resolve any conflicting sources first.",
    );
  const { mode, file } = approval.target;
  if (
    !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) ||
    !/^[-\w./]{1,160}$/.test(branch) ||
    branch.includes("..")
  )
    throw Error("Use a simple branch name to install a check.");
  if (mode !== "order" && mode !== "json")
    throw Error("Choose a supported check.");
  if (
    mode === "json" &&
    (!/^[A-Za-z0-9_][A-Za-z0-9._\/-]{0,185}\.json$/.test(file) ||
      file.split("/").some((s) => !s || s === "." || s === ".."))
  )
    throw Error(
      "Choose a repository-relative JSON file, for example config/limits.json.",
    );
  const policy = validatePolicy({
    name: source.title,
    service: repo,
    source: sourceUrl(repo, source),
    rationale: source.quote,
    reviewer: approval.reviewer,
    rules: approval.rules,
  });
  if (
    mode === "order" &&
    (file !== orderPath ||
      JSON.stringify(policy.rules) !== JSON.stringify(orderRules) ||
      JSON.stringify(source.rules) !== JSON.stringify(orderRules))
  )
    throw Error("Order replay requires the three original retry checks.");
  const target = { mode, file };
  const id = digest(JSON.stringify({ repo, branch, policy, target, version }));
  return {
    id,
    repo,
    branch,
    source,
    policy,
    target,
    approvedAt: new Date().toISOString(),
    version,
  };
}

// Generate a read-only workflow. Only trusted base blobs are materialized as
// programs. The candidate is a single blob, never a checkout or install script.
export function bundle(decision: Decision): Record<string, string> {
  const { repo, branch, id, target } = decision;
  return files(repo, branch, target, checkName(id), decision);
}

export function pendingOrderExample() {
  return files(
    "Xuefeng-Zhu/decision-firewall",
    "df-acceptance",
    { mode: "order", file: orderPath },
    "Awaiting rule approval · order evidence",
  );
}

function files(
  repo: string,
  branch: string,
  target: Binding,
  jobName: string,
  decision?: Decision,
): Record<string, string> {
  const policy = decision?.policy;
  const policyText = JSON.stringify(policy, null, 2) + "\n";
  // The public synthetic fixture has a known Entire export. A changed or
  // withdrawn base decision needs review, even if the PR handler is correct.
  const orderExport =
    decision?.source.sha === "4727a4281cde24a0b78feed25bdd01a3dddb41dc" &&
    decision.source.path === "docs/provenance/decision.json" &&
    target.mode === "order";
  const guards = decision
    ? `          echo "Rule v${decision.version} · ${decision.id} · base $BASE · target $TARGET" | tee -a "$GITHUB_STEP_SUMMARY"
          if ! echo '${digest(policyText)}  policy.json' | shasum -a 256 -c -; then
            echo '## Incomplete — approved policy changed' >> "$GITHUB_STEP_SUMMARY"
            exit 2
          fi
${
  orderExport
    ? `          if [ "$(git rev-parse "$BASE:docs/provenance/decision.json")" != "d89f8b0a62afdb05f486ccbc2e5fc4406c2aa691" ]; then
            echo '## Incomplete — review the changed Entire decision' >> "$GITHUB_STEP_SUMMARY"
            exit 2
          fi
`
    : ""
}`
    : "";

  // On a long-lived PR the event's base.sha can refer to the older
  // common ancestor. Bind to both parents of GitHub's event commit and
  // require that neither live ref moved. Never check out the combined tree.
  const refs = decision
    ? `          git fetch --quiet --no-tags --filter=blob:none --depth=1 origin "refs/heads/${branch}:refs/df/base" "refs/pull/$PR_NUMBER/head:refs/df/head" "refs/pull/$PR_NUMBER/merge:refs/df/event"
          BASE=$(git rev-parse refs/df/base)
          PARENTS=$(git cat-file commit refs/df/event | sed -n '2,3s/^parent //p' | paste -sd ' ' -)
          if [ "$(git rev-parse refs/df/event)" != "$GITHUB_SHA" ] || [ "$(git rev-parse refs/df/head)" != "$DF_HEAD_SHA" ] || [ "$PARENTS" != "$BASE $DF_HEAD_SHA" ]; then
            echo '## Incomplete — base or PR changed after the event' >> "$GITHUB_STEP_SUMMARY"
            exit 2
          fi
`
    : `          git fetch --quiet --no-tags --filter=blob:none --depth=1 origin "$BASE:refs/df/base" "refs/pull/$PR_NUMBER/head:refs/df/head"
          test "$(git rev-parse refs/df/base)" = "$BASE"
          test "$(git rev-parse refs/df/head)" = "$DF_HEAD_SHA"
`;
  const workflow = `name: Decision Firewall
on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review]
    branches: [${JSON.stringify(branch)}]
permissions:
  contents: read
jobs:
  acceptance:
    if: github.event.repository.private == false && github.repository == '${repo}'
    name: "${jobName}"
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/setup-node@249970729cb0ef3589644e2896645e5dc5ba9c38 # v6
        with:
          node-version: '24'
          package-manager-cache: false
      - name: Test the pull request against the approved base
        env:
${decision ? "" : "          BASE: " + "$" + "{{ github.event.pull_request.base.sha }}\n"}          DF_HEAD_SHA: \${{ github.event.pull_request.head.sha }}
          PR_NUMBER: \${{ github.event.pull_request.number }}
          TARGET: '${target.file}'
        shell: bash
        run: |
          set -euo pipefail
          git init -q
          git remote add origin "https://github.com/$GITHUB_REPOSITORY.git"
${refs}          mkdir -p engine shared
          for file in engine/run.mjs shared/assessment.ts${policy ? " policy.json" : ""}; do
            git show "$BASE:.decision-firewall/$file" > "$file"
          done
          echo "Decision Firewall · PR #$PR_NUMBER · $DF_HEAD_SHA"
${guards}          if ! [[ "$(git ls-tree "$DF_HEAD_SHA" -- "$TARGET" | cut -d' ' -f1)" =~ ^100(644|755)$ ]] || ! git cat-file -s "$DF_HEAD_SHA:$TARGET" | awk '$1 <= ${target.mode === "order" ? 65536 : 524288} { ok=1 } END { exit !ok }'; then
            echo '## Incomplete — target missing or oversized' >> "$GITHUB_STEP_SUMMARY"
            exit 2
          fi
          git cat-file blob "$DF_HEAD_SHA:$TARGET" > candidate
          node engine/run.mjs ${policy ? "policy.json" : "--observe-order"} candidate${target.mode === "json" ? " json" : ""}
`;
  return {
    ".github/workflows/decision-firewall.yml": workflow,
    ...(policy
      ? {
          ".decision-firewall/policy.json": policyText,
        }
      : {}),
    ".decision-firewall/engine/run.mjs": readFileSync(
      new URL("../firewall/run.mjs", import.meta.url),
      "utf8",
    ),
    ".decision-firewall/shared/assessment.ts": readFileSync(
      new URL("../shared/assessment.ts", import.meta.url),
      "utf8",
    ),
  };
}

// Only replace an exact prior installation. Git must reject overwriting
// user-edited files, even if the files happen to have the same names.
export function installedManifest(files: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(files).map(([path, text]) => [
      path,
      createHash("sha1")
        .update("blob " + Buffer.byteLength(text) + "\0" + text)
        .digest("hex"),
    ]),
  );
}
export function installer(
  decision: Decision,
  previous: Record<string, string> = {},
) {
  return Object.entries(bundle(decision))
    .map(([path, data]) => {
      if (previous[path] === data) return "";
      const old = previous[path]?.replace(/\n$/, "").split("\n") ?? [];
      const lines = data.replace(/\n$/, "").split("\n");
      return [
        "diff --git a/" + path + " b/" + path,
        ...(old.length
          ? ["--- a/" + path]
          : ["new file mode 100644", "--- /dev/null"]),
        "+++ b/" + path,
        "@@ -" +
          (old.length ? "1," + old.length : "0,0") +
          " +1," +
          lines.length +
          " @@",
        ...old.map((line) => "-" + line),
        ...lines.map((line) => "+" + line),
        "",
      ].join("\n");
    })
    .join("");
}
