# Reviewing local patches

The two proposed repairs are deliberately authored examples. Both apply to the same [order handler](../workload/src/orders/confirm.mjs) as the edit in the [synthetic shop history](provenance/shop.bundle). Their behavior is measured by running the staged source. Model-generated edits in the decision-memory evaluation are a separate experiment.

| Proposal | Edit | Observed retry behavior |
| --- | --- | --- |
| Original | No diff | Raises a duplicate-order exception and returns HTTP 500 |
| [Quiet patch](../workload/patches/quiet.patch) | Deletes the duplicate-order branch | Returns a new receipt and inserts a second shipment |
| [Correct fix](../workload/patches/fixed.patch) | Returns the existing receipt when the key matches | Returns the original receipt and leaves one shipment |

## Reproduce without an account

From the project root, use Node 24, Git 2.29 or later and the locked npm dependencies. The commands below use only local files, fresh temporary directories, SQLite and the in-memory Sentry transport.

```sh
node scripts/check-provenance.mjs
node --import tsx --test tests/proposals.test.ts tests/service.test.ts
```

To print a fresh staged diff and the resulting ledger for each proposal, run the following in a POSIX shell.

```sh
node --import tsx --input-type=module <<'NODE'
import { observe } from "./server/service.ts"
const comparison = crypto.randomUUID()
for (const candidate of ["broken", "quiet", "fixed"]) {
  const { proposal, retry, shipments, trace } = await observe(candidate, comparison)
  console.log(candidate, proposal.hash, proposal.baseBlob, proposal.resultBlob)
  console.log(proposal.diff || "Unchanged handler")
  console.log(retry, shipments, trace.correlation)
}
NODE
```

## What is bound to a replay

1. The [provenance checker](../scripts/check-provenance.mjs) compares the workload's bytes with the handler blob from the later commit in the bundled synthetic repository. The decision lives in an earlier commit under `decisions/fulfillment.md`. The handler receives no decision, candidate label or acceptance tests.
2. [Proposal preparation](../server/proposals.ts) verifies the baseline and proposed patch against fixed SHA-256 digests. A disposable Git repository receives just the original handler through `hash-object`, `update-index` and `checkout-index`. A candidate uses `git apply --index`. Git's full staged diff must match the proposed patch byte for byte. The result must match its own pinned digest. No remote, credential, hook, parent index, branch update or merge is involved.
3. The temporary checkout is removed on success or failure. [The loader](../server/orders.ts) imports exactly the checked bytes from memory. The app can only run the three trusted built-ins. This is ordinary Node execution with no sandbox for arbitrary code. Never route file uploads or unrestricted model outputs to this loader.
4. [The harness](../server/service.ts) runs each variant against a fresh shipment table. It reads committed rows after the second request, independently of the handler's HTTP response. Sentry records the comparison ID and proposal digest on each retry. [The verifier](../shared/verify.ts) checks the pinned proposal, trace binding and business assertions.
5. Each new observation preserves the exact source before and after, staged diff, Git blob identifiers and SHA-256 digests. The export contains the same evidence as the local ledger. A reviewer can inspect the text without executing it. Older exports predate patch evidence. Hashes check consistency and do not authenticate authors.

Changing the approved examples requires an explicit source review and updating the corresponding pins. The fixed candidates demonstrate one sequential retry and establish no general claim about arbitrary repairs.
