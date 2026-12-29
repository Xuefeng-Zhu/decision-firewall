# Read one indexed Sentry event

**Verification status.** The [one-time hosted replay](sentry.md#verified-hosted-replay) received four HTTP 200 responses. A dashboard check confirmed the indexed baseline error matched the local Convex record by trace and comparison ID. Trace explorer also showed all three retry traces and the expected spans. The REST reader described here remains unconfigured and has only been tested with simulated Sentry responses. The public guided review continues to capture events in memory.

Use this integration for **synthetic errors in a dedicated development project**. The server reads an existing event by its 32-character Sentry event ID. It makes one authenticated GET, with no retries or changes to Sentry. It never asks the user for a token in the browser.

The [project event API](https://docs.sentry.io/api/events/retrieve-an-event-for-a-project/) requires a server-side bearer token. Use the least privilege listed for this endpoint, `project:read`. A public ingestion DSN cannot read events. The project must have no customer or production records because Sentry returns the full event to the reader before the reader filters the response.

## Configure privately

Use an existing authorized token and development organization. Put these values in the private process environment for CLI use or in the dedicated team backend’s server environment for cloud reads. Never put them in frontend build variables, source files, logs or screenshots.

| Server variable | Value |
| --- | --- |
| `DF_SENTRY_ORG` | Organization slug |
| `DF_SENTRY_PROJECT_ID` | Numeric ID of the dedicated development project |
| `DF_SENTRY_REGION` | Optional `global` default, `us` or `de`. See [regional API hosts](https://docs.sentry.io/api/). |
| `DF_SENTRY_READ_TOKEN` | Existing read token |
| `DF_SENTRY_TEAM_ID` | For cloud reads only, the Convex team ID allowed to access the project |

The [team action](../teams/convex/sentry.ts) checks the WorkOS user’s current membership before and after the request. Only an owner or editor of the configured team may read a Sentry event. The status query returns a Boolean configuration flag. It does not test the token or promise a successful lookup. Cloud access defaults to disabled. Removing the server-side team binding disables it for everyone. The project ID must exceed 1 for cloud use.

## Read from the CLI

Install the [project prerequisites](../README.md#run-locally). Set `DEV_PROJECT_ID` from an independent check of the development project's settings. Copy the error event ID into `EVENT_ID`. Use a new, private destination file.

```sh
node --import tsx scripts/sentry-event.ts --project="${DEV_PROJECT_ID:?}" --event="${EVENT_ID:?}" > sentry-event.json
```

Open [Reviews](https://xuefeng-zhu.github.io/decision-firewall/#reviews) and load the resulting JSON. The reader checks the project and event IDs, issue ID, trace, development environment and `synthetic=true` tag. Only a small set of identifiers, timestamps, the constructed Sentry issue URL, synthetic marker and permitted comparison tags remain. The projection excludes arbitrary message text, stack frames, headers and user details. It still contains project and issue identifiers. Keep it private.

For a [one-time replay](sentry.md#one-time-developer-intake-with-a-disposable-ledger), use the existing private `.local/teams/hosted-sentry.json` file as the replay input. For the [persistent local ledger](sentry.md#optional-delivery-to-a-dedicated-development-project), export the run after delivery. Set `EVENT_ID` to the baseline error ID and replace `order-export.json` below with the appropriate path. The optional replay argument verifies the approval chain, intake responses, event, trace, comparison ID and proposal hash.

```sh
node --import tsx scripts/sentry-event.ts --project="${DEV_PROJECT_ID:?}" --event="${EVENT_ID:?}" --replay=order-export.json > correlated-event.json
```

The combined JSON contains the baseline receipt, retry status and shipment records from the verified replay. It fits the **One shipment per order** template. Without the replay, business fields remain absent. An indexed baseline error alone cannot establish that a proposed fix worked, or that the other transactions were indexed. The CLI exits 2 without printing a report on invalid input, a missing event, a denied request, rate limiting or mismatched evidence. Check the exit status before importing.

## Cost and verification

Reading an event does not ingest telemetry. Standard Sentry API limits and Convex function quotas apply. Check the actual organization plan and remaining quotas before enabling ingestion. [Sentry pricing](https://sentry.io/pricing/) lists 5,000 errors and 5 million spans for the free Developer plan, one Sentry user and no paid excess volume on that plan. Check the current dashboard in case terms change. Do not enable paid plans, add Sentry seats or use an account with billable overages for a zero-spend workflow. Team collaboration in Decision Firewall does not require inviting anyone to Sentry.

The offline tests substitute a simulated Sentry response and exercise the same CLI, access checks and import path. Their results do not establish a live hosted connection.

```sh
node --import tsx --test tests/sentry-read.test.ts tests/delivery.test.ts
```
