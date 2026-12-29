# Local verification

Recorded on 2026-12-29 UTC on Apple Silicon macOS with Node 24.14.1, npm 11.11.0, Convex 1.52.0, the [pinned local backend](convex.md) and Sentry Node 11.29.0. Each replay executed the synthetic service. Screenshots were captured with Playwright and installed Chrome using an isolated local Convex database. The reviewer aliases below were entered by automated tests.

| Check | Observed result |
| --- | --- |
| `npm run build` | TypeScript and Vite production build passed |
| `npm test` | 31 passed, 0 failed or skipped. Six Entire parser tests, four HTTP and persistence tests, seven service and telemetry tests, fourteen verifier and digest tests |
| `npm run test:convex` | 6 passed, 0 failed or skipped, including concurrent approvals and rehashed false verdicts |
| `npm run test:e2e:convex` | Passed. Two approvals, three replays, export and verification, rejection of edited JSON, old run inspection and return to latest |
| `npm run test:e2e` | Same browser flow passed on an independent SQLite ledger |
| `npm run verify -- docs/evidence.json` | Approval chain and all three recomputed outcomes matched the saved Convex run |

Both browser runs checked the page title, initial incident, disabled candidates, invalid JSON feedback, import, confirmation gate, actual results, trace comparison, read-back rows, reload and history. There were no app console errors, warnings, framework overlays or outgoing page requests outside loopback. Seven axe scans per store using the WCAG 2.0 and 2.1 A/AA tags reported no violations. Width checks included 320, 375, 390, 768, 1024, 1280 and 1440 CSS pixels. This is automated coverage on Chrome. It does not establish complete accessibility or physical-device behavior.

A separate clean copy installed with `npm ci --offline --no-audit --no-fund --ignore-scripts` from the populated npm cache. Chrome exercised the ordinary `npm run dev` entry point at `http://127.0.0.1:4317`. After shutting down and restarting both processes, run `15662c00`, the approval and the incident identifier matched. The working copy’s normal demo database was left unapproved.

## Evidence from the browser

The [JSON export](evidence.json) contains the first version and run `7767527f` shown here. Timings, dates and SDK IDs are specific to this execution. It is never loaded by the app as live evidence.

1. [Initial incident](screenshots/01-incident.png) shows the linked Sentry exception before approval.
2. [Human review surface](screenshots/02-approval.png) displays the sample provenance and rules.
3. [Quiet patch](screenshots/03-quiet-patch.png) records HTTP 200 and a second shipment.
4. [Trace comparison](screenshots/04-traces.png) shows the baseline exception and a new shipment in the quiet retry.
5. [Correct fix](screenshots/05-verified.png) passes all three checks and confirms receipt reuse.
6. [Phone layout](screenshots/06-mobile.png) shows the duplicate at 390 CSS pixels.
7. [Evidence timeline](screenshots/07-history.png) retains earlier versions and incidents.

Hosted Sentry ingestion, live Entire provenance, shared authentication, deployment and external submission were outside this run. The SDK tests used local event envelopes. The Entire parser tests used synthetic exports. No real orders or payments were involved.
