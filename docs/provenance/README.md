# Where the one-shipment decision came from

This is a real local Entire checkpoint from an intentionally synthetic repository. On December 29, 2026, the [Order Scribe writer](order-scribe) sent one supplied policy to local Qwen2.5 0.5B Instruct and asked for a short risk explanation. It wrote the policy and model response to `decisions/fulfillment.md`. The [custom adapter](entire-agent-order-scribe) used Entire’s [Agent Integration Protocol](https://docs.entire.com/agents/agent-integration-protocol/overview) to report the session, turn and file write. Entire CLI 0.14.1 installed the Git hooks and created the checkpoint during the decision commit. No account or hosted repository was involved.

| Evidence | Pinned value |
| --- | --- |
| Decision commit | `07dfefeb2a87aa7694cf4219b0680bd1de3d2f7e` |
| Entire checkpoint trailer | `01MB149B67G0C52NTDDV8NA9EX` |
| Checkpoint object | `f87872919bef133598935ccae397073692473051` |
| Later handler commit | `2f8e07cfd1472b4497265ef06d107ec2fd7f4936` |
| Original transcript SHA-256 | `3fecef22f16d85e5aa0c110a5baf9756e3eac90ce6f81a20d2653c15bcec116f` |

The later commit adds only [the incident handler](../../workload/src/orders/confirm.mjs). The decision predates that file in the demo history. The order IDs, customer risk and role names belong to the scenario. The deliberately supplied prompt contains the rule. Qwen’s comment speculates that a second delivery loses the original receipt ID. The historical rule makes no such claim. [The review projection](decision.json) uses only the supplied policy and its rationale. The comment remains in [the unedited transcript](transcript.jsonl) for inspection. A reviewer still decides whether to approve the acceptance criteria.

## Verify offline

From the project root, with Node 24 and Git installed, run the first command. The second command also re-reads the checkpoint with an existing [Entire 0.14.1 binary](https://github.com/entireio/cli/releases/tag/v0.14.1). The executable is excluded from the archive.

```sh
node scripts/check-provenance.mjs
node scripts/check-provenance.mjs --entire .local/entire-lab/bin/entire
```

The [checker](../../scripts/check-provenance.mjs) unpacks [both refs](shop.bundle) into a temporary Git object store. It validates the bundle digest, Git object integrity, commit ancestry, trailer, [CLI export](explain.json), stored prompt, document hash, raw transcript and independent handler bytes. The CLI check compares `entire checkpoint explain --commit … --json` and `--transcript` with the stored evidence. Use the full `0/full.jsonl` for this adapter. Entire’s compact rendering lacks the message bodies. No generated Entire summary is needed for this path. The original [summary importer](../entire.md) is a separate feature.

These checks establish internal consistency for the recorded run. The synthetic author commits are unsigned. Neither Git nor a recorded model alias proves who operated the machine or which weights a server loaded.

## Recreate a new checkpoint

Use the local model setup from [the experiment](../experiment.md), listening only at `127.0.0.1:4898` with alias `qwen2.5-0.5b-instruct`. The weight file used here had SHA-256 `ca59ca7f13d0e15a8cfa77bd17e65d24f6844b554a7b6c12e07a5f89ff76844e`. Supply the path to your existing Entire executable below. On Apple Silicon the official release archive `entire_darwin_arm64.tar.gz` had SHA-256 `fa2508148b53ef7c6639999b9fb39bde593fdcec03792e7cb6887b2a1622c751`.

The following commands create a new, isolated repository with Python 3, local Git identity, no remote, no inherited login configuration and [telemetry opted out](https://docs.entire.com/security). Only this new repository receives hooks and commits. The agent has a fixed loopback endpoint and writes one document. Inspect the draft before the decision commit. A repeat run will produce its own timestamps, IDs and possibly different wording.

```sh
export ENTIRE_BIN="$PWD/.local/entire-lab/bin/entire"
(
  set -eu
  root="$PWD"
  lab=$(mktemp -d)
  mkdir "$lab/bin" "$lab/home" "$lab/shop"
  cp "$ENTIRE_BIN" "$lab/bin/entire"
  cp docs/provenance/order-scribe docs/provenance/entire-agent-order-scribe "$lab/bin/"
  chmod +x "$lab/bin/"*
  cd "$lab/shop"
  isolated() {
    env -i PATH="$lab/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin" \
      HOME="$lab/home" GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
      ENTIRE_TELEMETRY_OPTOUT=1 ENTIRE_NO_UPDATE_CHECK=1 GIT_TERMINAL_PROMPT=0 \
      HTTPS_PROXY=http://127.0.0.1:1 HTTP_PROXY=http://127.0.0.1:1 NO_PROXY=127.0.0.1 "$@"
  }
  isolated git init -b main
  isolated git config user.name 'Demo Builder'
  isolated git config user.email demo@example.invalid
  printf '.order-scribe/\n.entire/\n' > .gitignore
  isolated git add .gitignore
  isolated git commit -m 'Initialize isolated synthetic order history'
  isolated entire enable --agent order-scribe --agent-help-skill=false --telemetry=false \
    --skip-push-sessions --checkpoint-backend refs --local --import-history=false
  isolated order-scribe
  cat decisions/fulfillment.md
  isolated git add decisions/fulfillment.md
  isolated git commit -m 'Record order retry policy before implementing fulfillment'
  decision=$(isolated git rev-parse HEAD)
  mkdir -p src/orders
  cp "$root/workload/src/orders/confirm.mjs" src/orders/
  isolated git add src/orders/confirm.mjs
  isolated git commit -m 'Introduce the synthetic checkout handler in the orders module'
  isolated entire checkpoint explain --commit "$decision" --json
  isolated entire checkpoint explain --commit "$decision" --transcript > "$lab/readback.jsonl"
  cmp "$lab/readback.jsonl" .order-scribe/*.jsonl
  isolated git for-each-ref refs/entire/checkpoints/
  printf 'Fresh local history in %s\n' "$lab/shop"
)
```

The integration follows Entire’s [command contract](https://docs.entire.com/agents/agent-integration-protocol/commands), [event lifecycle](https://docs.entire.com/agents/agent-integration-protocol/lifecycle) and [data model](https://docs.entire.com/agents/agent-integration-protocol/data-model).
