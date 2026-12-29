# V3 verification record

Tested on Apple Silicon macOS on December 29, 2026 UTC. The build used Node 24.14.1, npm 11.11.0, Git 2.54, Entire 0.14.1, Sentry Node 11.29.0, Convex 1.52.0 and [the local backend](../convex.md). The four Chrome workflows drove the application UI with synthetic aliases on disposable stores. They exercised the review gate without asserting a real person signed these approvals.

| Command | Observed |
| --- | --- |
| `npm run build` | TypeScript and Vite production build passed |
| `npm test` | 60 passed, 0 failed or skipped |
| `npm run test:convex` | 6 passed, 0 failed or skipped |
| `npm run test:e2e:convex`, `npm run test:e2e` | Each store passed the full review and lab flow with two approvals, three replays, 14 screenshots and 14 axe scans |
| `npm run test:guide:convex`, `npm run test:guide` | Each store passed the fresh and saved guided flow with one approval, one replay, six screenshots and six axe scans |
| `npm run verify:provenance`, `npm run verify:cases` | Order history plus three additional histories verified with Git. The CLI also read back each captured transcript and checkpoint |
| `npm run verify:matrix` | 27 distinct two-file Git patches applied and run. 108 check outcomes saved. Each exercise had one fully passing combination |
| `npm run audit:cloud` | Free provider returned HTTP 429 before any scored task. Original requests and output schemas matched the plan. Zero complete cloud pairs and no cloud score |
| `npm run audit:study` | Regraded all 16 archived v2 Qwen responses from saved files only |
| `npm run verify -- docs/v3/evidence.json` | Browser evidence for run `d8b78471` matched the approval, transcript, patches, transaction IDs and recomputed verdicts |
| `npm run verify -- docs/v3/film/evidence.json` | The recorded walkthrough’s independent run `8317b97c` reproduced the same verdicts |

No app console errors, unexpected page requests or axe violations appeared across the four browser workflows. Tests covered widths from 320 to 1440 pixels. The 40 axe scans used WCAG 2.0/2.1 A and AA tags. Physical devices and manual screen reader behavior remain unverified.

## Inspect the actual comparison

The [export](evidence.json) links comparison `3f7adfc2-c477-409e-b6f2-7d7fb78f8e4f` to the approved Entire decision. The service captured a real SDK exception with the original trace and two quiet transactions. Only the last one preserved both the receipt and a single shipment. The traces below are local SDK envelopes. No hosted issue or intake response was observed.

| Handler | Trace prefix | Retry | Receipt | Rows | Checks |
| --- | --- | ---: | --- | ---: | --- |
| Original | `ebed41c3` | 500 | Missing | 1 | 1/3 failed |
| Quiet | `70fda9c5` | 200 | RCPT-1042-2 | 2 | 1/3 failed |
| Correct | `2195aead` | 200 | RCPT-1042 | 1 | 3/3 verified |

## Walkthrough and screenshots

- [Play the captioned recording](film/decision-firewall.mp4) · [captions and metadata](film/README.md)
- [Original exception](screenshots/guide-1.png) · [decision review](screenshots/guide-2.png) · [approval](screenshots/guide-2-approved.png) · [quiet rejection](screenshots/guide-3.png) · [executed diff](screenshots/guide-3-details.png) · [verified outcome](screenshots/guide-4.png)
- [Incident](screenshots/01-incident.png) · [checkpoint references](screenshots/08-provenance.png) · [review](screenshots/02-approval.png) · [proposal](screenshots/09-patches.png) · [quiet repair](screenshots/03-quiet-patch.png) · [trace comparison](screenshots/04-traces.png) · [correct repair](screenshots/05-verified.png) · [mobile](screenshots/06-mobile.png) · [history](screenshots/07-history.png)
- [Archived study](screenshots/10-study.png) · [mobile study](screenshots/11-study-mobile.png) · [failed module edits](screenshots/12-lab.png) · [mobile lab](screenshots/13-lab-mobile.png) · [passing edits](screenshots/14-lab-verified.png)

See the [cloud preflight](cloud.md), [exhaustive local results](repair-matrix.json), [hosted verification procedure](../sentry.md) and [release checklist](../submission.md). The release archive includes a file manifest. From its extracted project directory run `shasum -a 256 -c SHA256SUMS` before installing dependencies.
