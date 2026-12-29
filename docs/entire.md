# Decision provenance from Entire

The default **Entire checkpoint** comes from a real local Entire CLI session in a dedicated synthetic repository. [Inspect the captured session, Git bundle, original transcript and commands](provenance/README.md). Run `npm run verify:provenance` to validate the pinned history with Git alone. The server matches the exact path and bytes of the later handler to the earlier decision. It verifies that link again at approval and replay. The rule was supplied in the original instruction. Model commentary is displayed separately and excluded from the contract.

## Additional sources

The optional [sample checkpoint](../fixtures/entire.sample.json) is an authored example in Entire’s JSON format. Its ID and time are synthetic. The team’s design choice in this scenario is to reuse the receipt for an already confirmed order. A retry can then recover a lost response without dispatching a second shipment.

The [importer](../server/entire.ts) reads an existing summary as context for a human reviewer. Imported text cannot supply expectations, results or approval. A reviewer should check that the text describes the same behavior before approving a version. The contract hash binds the selected text and timestamp. It cannot authenticate who wrote them or prove that a file came from Entire.

## Try the sample offline

Choose `fixtures/entire.sample.json` in the checkpoint importer. Reimporting that checkpoint ID keeps the sample label. No CLI, network or API key is needed. The tests use synthetic records shaped according to the public Entire CLI schema.

## Import from an existing checkpoint

Use only a sanitized, synthetic toy repository you control. The app accepts the following JSON files up to 64 KiB.

- A single-session export from `entire checkpoint explain CHECKPOINT_ID --json`. The export must include `checkpoint_id`, `session_count: 1` and a single object under `sessions` with `created_at`, `summary.intent` and `summary.outcome`.
- An individual session’s `metadata.json` with `checkpoint_id`, `created_at` and the two summary fields at the top level under `summary`. For a checkpoint with multiple sessions, select the relevant session’s metadata explicitly.

Use an existing local file for offline import. The Entire CLI may fetch missing metadata from a remote. Do not generate a new summary for this demo. Summary generation can send text to a provider and spend tokens. Never include a transcript, prompt archive, private repository content or real order data.

If you already have a single-session CLI export named `checkpoint.json`, this optional local command creates a smaller file for review.

```sh
jq -e '
  select(.session_count == 1 and (.sessions | length) == 1)
  | select((.partial or .error or .tasks_error or .sessions[0].error) | not)
  | {checkpoint_id, session_count,
     sessions: [.sessions[0] | {index, created_at, summary: (.summary | {intent, outcome})}]}
' checkpoint.json > decision.json
```

Review the output manually before importing it. A simple filter catches some sensitive patterns but cannot guarantee privacy. Only the checkpoint ID, timestamp, title and rationale survive import, plus a source label. The importer accepts 12-hex IDs and ULIDs, normalizes RFC 3339 timestamps to UTC milliseconds, collapses whitespace and limits the intent to 200 characters and the outcome to 1,600. Missing summaries, partial reads and ambiguous sessions fail closed.

## Format references

- [Entire’s guide to inspecting checkpoints](https://docs.entire.com/guides/checkpoints/inspect-checkpoints) and [privacy guidance](https://docs.entire.com/security).
- The public CLI’s [single-checkpoint JSON export types](https://github.com/entireio/cli/blob/512b70bc1ebd7909ac2f5982ba4e073c9f748a8b/cmd/entire/cli/explain_export.go#L475-L571) and [session metadata and summary types](https://github.com/entireio/cli/blob/512b70bc1ebd7909ac2f5982ba4e073c9f748a8b/api/checkpoint/metadata.go#L469-L736).
