# Reading Sentry evidence

## Verified hosted replay

One opt-in run used a disposable local Convex ledger and a dedicated Sentry Developer project. Sentry returned HTTP 200 for the synthetic exception and each of the three retry transactions. The verified local receipt matched the Convex record. In Sentry’s event detail, the indexed `DuplicateOrderError` had the same trace ID and comparison ID as the baseline in that record.

We opened all three matching trace IDs in Sentry’s trace explorer. Each contained `order.lookup`. The broken handler recorded `receipt.conflict`, the quiet patch recorded `shipment.create` and `receipt.issue`, and the correct fix recorded `receipt.reuse`. HTTP 200 by itself would establish only intake. Business acceptance still depends on the independently checked receipts and shipments. The public guided review captures SDK events in memory. The [walkthrough](video-outline.md) also shows the previously hosted test, including the issue, three traces and saved receipt. Watching the video or trying the public replay sends no events to Sentry.

The [internal team preview](cloud-auth.md#review-a-recorded-sentry-incident) imported the verified replay. A new approval checked HTTP status, receipt equality, shipment count and the absence of retry errors. The broken, quiet and correct variants passed 1/4, 2/4 and 4/4 respectively. The original guided contract has three business checks plus a separate trace requirement. Its scores remain 1/3, 1/3 and 3/3.

## Optional REST reader

The hosted check used Sentry’s dashboard. The [REST reader](sentry-event.md) remains unconfigured for live use. Once configured, the private team action or local CLI can read an existing synthetic development error without another upload.

## Offline replay

The guided order example uses a memory transport. The Node SDK receives a reserved `.invalid` placeholder DSN so it can build envelopes without a real key. The transport never opens a connection in this mode, even when a shell has a standard Sentry DSN set. Nothing in the UI changes this.

After installing dependencies, run the isolated checks from the repository root.

```sh
node --import tsx --test tests/service.test.ts
```

The [replay harness](../server/service.ts) invokes the same [in-process POST handler](../workload/src/orders/confirm.mjs) twice with the same synthetic order and idempotency key. The first response goes to the verifier alone, simulating a lost response. Each variant starts with its own in-memory SQLite database. An independent query reads the stored shipment rows after the retry. These rows and both responses are recorded together with the Sentry evidence in the run.

| Implementation | Retry                      | Shipment rows | Retry evidence                                                          |
| -------------- | -------------------------- | ------------- | ----------------------------------------------------------------------- |
| Broken         | HTTP 500                   | 1             | Failed `receipt.conflict` span and a linked `DuplicateOrderError` event |
| Quiet patch    | HTTP 200, new receipt      | 2             | Successful `shipment.create` and `receipt.issue` spans, zero errors     |
| Fixed          | HTTP 200, original receipt | 1             | Successful `receipt.reuse` span, zero errors                            |

[telemetry.ts](../server/telemetry.ts) uses the [Node SDK tracing API](https://docs.sentry.io/platforms/javascript/guides/node/tracing/instrumentation/) for the retry and its child spans. It sets the [trace lifecycle and transport options](https://docs.sentry.io/platforms/javascript/guides/node/configuration/options/) explicitly. Static tracing collects children in one transaction envelope. The SDK associates a captured exception with the active trace. The recorder joins envelopes by trace ID and requires a completed transaction with child spans. A missing incident for a failed response stops collection.

The preview has its own event. Each saved replay gets a fresh baseline. The harness sets two [scope tags](https://docs.sentry.io/platforms/javascript/guides/node/enriching-events/tags/) on the exception and transactions. `df.comparison` is the replay UUID. `df.proposal` binds the baseline, diff and resulting source for that variant. The recorder checks these tags on the actual envelope items. The three variants keep distinct trace, root span and transaction IDs. Expand each trace row or inspect [the captured comparison](v3/evidence.json). The linked exception carries the baseline trace ID.

Trace IDs and timings come from the SDK and change on every replay. Durations measure this process, including instrumentation overhead. The demo exercises one sequential retry. It does not establish correctness under concurrent database writers or real delivery failures.

## One-time developer intake with a disposable ledger

This step sends telemetry. Use a dedicated synthetic development project only after confirming the organization is on Sentry’s [free Developer plan](https://sentry.io/pricing/), no paid overages apply and quota remains for one error and at least ten spans. The UI asks you to confirm these account facts. It cannot inspect billing. The [local Convex prerequisites](convex.md) are required.

```sh
node scripts/convex.mjs --sentry-connect --project="${DEV_PROJECT_ID:?Confirm the numeric project ID}"
```

Open the loopback URL labeled **One-time confirmation form**, enter the numeric organization ID and paste the public project DSN in the masked field. Check the exact historical order decision and approval digest, development target and quota, then choose **Send once to Sentry**. The form expires after 15 minutes. The DSN is used in memory. Never paste an authentication token into this form.

The launcher uses an empty temporary Convex database. It verifies the [recorded contract](v4/film/evidence.json) against the pinned replay, Entire decision and proposal digests, then imports the existing approval upon confirmation. The recorded reviewer label is unsigned. A fresh SDK replay sends one error and three retry transactions. A successful result requires four HTTP success responses and a matching Convex read-back.

The local file `.local/teams/hosted-sentry.attempt` prevents duplicate attempts, including after interrupted delivery. Do not automatically retry a failed or interrupted send. Check Sentry first. Successful runs also save `.local/teams/hosted-sentry-receipt.json` with the IDs and statuses and `.local/teams/hosted-sentry.json` with the synthetic approval and replay. Keep the files private. Check the export with `npm run verify -- .local/teams/hosted-sentry.json` and [confirm the indexed event](sentry-event.md) separately. The temporary ledger is removed when the worker exits.

## Optional delivery to a dedicated development project

**External action.** Obtain separate permission for an upload and verify quota before using this command. It sends synthetic data and can consume Sentry quota. Only use an existing dedicated development project you control. The command checks the target ID and hostname. It cannot check whether the project is used for production.

1. Supply the existing project’s public DSN via the `DECISION_FIREWALL_SENTRY_DEV_DSN` environment variable in a private shell. Leave it out of source, screenshots and command history.
2. Set `DEV_PROJECT_ID` to the numeric project ID confirmed independently in that project's settings. The utility accepts hosted HTTPS DSNs for the standard, US and DE regional Sentry ingestion domains.
3. Start `npm run dev` on the v3 local Convex instance. Approve the original verified Entire checkpoint in the app. Open the approved contract, check its full digest and set `DF_APPROVED_CONTRACT_SHA256` to that value. The CLI rejects an empty ledger, a stale contract, a sample or an unsigned manual import without the pinned proof.
4. Run once from the repository root after confirming the project and free capacity for all envelopes.

```sh
node --import tsx server/sentry-dev.ts --send-synthetic --project="${DEV_PROJECT_ID:?Confirm the dedicated project ID first}"
```

This separate process replays the three variants with the SDK's HTTPS transport. The expected output is three transaction envelopes and one exception envelope. The transmitted fields include synthetic exception type and message, route, variant, development environment, comparison IDs, proposal hashes, trace and event identifiers, timings, operation names and statuses. The projection excludes raw stack traces, request bodies, headers, user context, hostnames, source files, decisions, approvals and database records.

Use the printed trace IDs and error ID to confirm processing in the Sentry development project. A successful intake response alone does not verify indexing. Delivery may stop after a partial upload. Inspect the project before retrying. After successful intake of all four envelopes, the CLI appends the new replay to local Convex under the existing approval. The saved observation includes each HTTP intake status. Web replays continue to use memory only. If the approval changes during the run, the ledger refuses the stale write. Intake might already have occurred.

## Verify in Sentry after an authorized run

Search the dedicated development project’s Issues for the printed baseline event ID. Open that event and check its trace ID and the `df.comparison` and `df.proposal` tags. In the trace view find all three transaction IDs under the same comparison. Match the quiet insertion and receipt reuse to the exported ledger using `npm run verify -- path/to/export.json`. Record the issue link, environment and indexing time separately. A 2xx intake response alone proves neither issue visibility nor business correctness.

Keep the hosted receipt, event links and project identifiers private. Share the outcome of the comparison without publishing those records.
