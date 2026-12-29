# Local verification for version 0.2.0

Tested on Apple Silicon macOS on December 29, 2026 UTC. Node 24.14.1, npm 11.11.0, Git 2.54.0, Entire 0.14.1, Convex 1.52.0 with the [pinned local backend](../convex.md), Sentry Node 11.29.0 and Chrome. The Playwright reviewer aliases exercise the human confirmation workflow automatically. No real reviewer identity or authorization is asserted by this saved example.

| Check | Observed result |
| --- | --- |
| `npm run build` | TypeScript and production Vite build passed |
| `npm test` | 46 passed, 0 failed or skipped |
| `npm run test:convex` | 6 passed, 0 failed or skipped using isolated local Convex |
| `npm run test:e2e:convex` | 2 approvals, 3 replays, 11 screenshots, 11 axe scans, 0 reported violations |
| `npm run test:e2e` | Same flow on SQLite, 11 screenshots and 11 axe scans with 0 reported violations |
| `npm run verify:provenance` | Validated Git objects, checkpoint ancestry, session, transcript, policy and later source bytes |
| `npm run verify:provenance -- --entire .local/entire-lab/bin/entire` | Installed CLI independently read back matching metadata and transcript. Executable excluded from the release |
| `npm run audit:study` | Reconstructed the paired inputs, applied the 16 recorded replies and regraded 22 cases per arm. All saved files matched |
| `npm run verify -- docs/v2/evidence.json` | Verified checkpoint, proposal pins, comparison linkage, approval chain and all three outcomes |
| `npm run verify -- docs/evidence.json` | Legacy run `7767527f` still verifies without newer fields |

Both browser runs used isolated stores and blocked outside requests. Neither reported a page error, console warning or unapproved network request. The tests exercised initial preview, disabled actions, decision references, file and diff views, diff download, positive approval, ledger rows, linked Sentry traces, negative and positive outcomes, reload, export, a deliberately inconsistent export, legacy sample import, malformed input, prior version inspection, repeat replay, both study prompts and offline regrading. The browser compared the downloaded repair with the executed diff. Width checks covered 320 to 1440 CSS pixels. Axe used the WCAG 2.0 and 2.1 A/AA tags. These checks cover automated Chrome behavior only. Physical devices, screen reader use, public hosting and hosted Sentry processing remain unverified.

## Saved comparison

The [browser export](evidence.json) contains run `5ed5609f11b2924f73ce073492c03ce1bdcb00b39816b0333e967612404956a7`. Comparison `1f4105a6-7726-483b-acd8-e2b600904266` was read back from the Sentry SDK. The app generates a new comparison on every replay.

| Implementation | Trace prefix | HTTP | Errors | Receipt | Shipments | Verdict |
| --- | --- | ---: | ---: | --- | ---: | --- |
| Original | `f2a1660a` | 500 | 1 | None | 1 | Failed 1/3 |
| Quiet patch | `73f02002` | 200 | 0 | RCPT-1042-2 | 2 | Failed 1/3 |
| Correct fix | `1ea44727` | 200 | 0 | RCPT-1042 | 1 | Verified 3/3 with receipt reuse |

The [study](../experiment.md) uses a separate set of generated configuration patches. The three authored replay variants above have no role in its denominator. Version 0.1.0’s [original export](../evidence.json) and [screenshots](../verification.md) remain available separately.

## Screenshots from local Convex

[Initial incident](screenshots/01-incident.png) · [Entire decision](screenshots/08-provenance.png) · [Approval](screenshots/02-approval.png) · [Git proposal](screenshots/09-patches.png) · [Quiet patch](screenshots/03-quiet-patch.png) · [Trace comparison](screenshots/04-traces.png) · [Verified repair](screenshots/05-verified.png) · [Review history](screenshots/07-history.png) · [Mobile review](screenshots/06-mobile.png) · [Memory study](screenshots/10-study.png) · [Mobile study](screenshots/11-study-mobile.png)
