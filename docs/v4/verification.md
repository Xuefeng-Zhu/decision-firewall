# Decision Firewall v4 verification

December 29, 2026 · macOS / Apple silicon · Node 24.14.1 · Git 2.54.0 · Chrome

The [walkthrough](film/README.md) and [study](../../study/flash/README.md) illustrate two different questions. The incident replay asks which authored patch honors the approved contract. The study asks which constrained edits a model proposed with or without a supplied rule. The approval in the video uses a synthetic reviewer alias. The study outcomes never change the approved contract.

## Reproduce the evidence

From the project root, use these commands after the [local setup](../../README.md#run-locally).

```sh
npm run audit:flash
npm run test:flash
npm run verify -- docs/v4/evidence.json
npm run verify -- docs/v4/film/evidence.json
```

The first two also work without npm packages using `node study/flash/verify.mjs` and `node --test study/flash/grade.test.mjs`. In the extracted release, `shasum -a 256 -c SHA256SUMS` checks every packaged file. The checksums detect changes to the supplied files. They do not authenticate a person or provider.

## Mistral 5 Flash

| Task group | Without decision | With decision | Outcome changes |
| --- | ---: | ---: | --- |
| Eight route repairs | 2/8 | 8/8 | Six gains, two ties |
| Three two-file repairs | 0/3 | 3/3 | Three gains |

All 22 first attempts contributed. The original Vibe CLI records identify `mistral-5-0-flash`. The offline verifier reproduced 21 patches and 65 business-check results. The [fifth attempt](../../study/flash/run/call-05.json) spent its turn on a blocked read and returned no patch. It failed without running any checks. The [full report](../../study/flash/run/report.json) includes the exact paired sign tests and a separate fence-removal analysis. The model saw the rule directly. The 11 handpicked tasks cannot establish a general success rate or measure automatic retrieval.

[Study overview](screenshots/study.png) · [Bike example](screenshots/study-bike.png) · [Two-file changes](screenshots/study-patches.png) · [Mobile layout](screenshots/study-mobile.png)

## Incident replay

The [browser export](evidence.json) contains run `fd78f4de`. The [film export](film/evidence.json) contains run `392fe120`. Both passed replay verification against the same checkpoint. The two disposable Convex stores produced distinct comparisons, transaction IDs and trace IDs.

| Implementation | HTTP | Errors | Retry receipt | Shipments | Checks passed | Verdict |
| --- | ---: | ---: | --- | ---: | ---: | --- |
| Original | 500 | 1 | Missing | 1 | 1/3 | Failed |
| Quiet patch | 200 | 0 | RCPT-1042-2 | 2 | 1/3 | Failed |
| Correct fix | 200 | 0 | RCPT-1042 | 1 | 3/3 | Verified |

The correct trace contains `order.lookup` followed by `receipt.reuse`. These are real Sentry SDK envelopes captured in memory. No hosted delivery, hosted issue or public deployment was tested.

[Incident](screenshots/01-incident.png) · [Decision origin](screenshots/08-provenance.png) · [Reviewer gate](screenshots/02-approval.png) · [Quiet patch](screenshots/03-quiet-patch.png) · [Traces](screenshots/04-traces.png) · [Verified repair](screenshots/05-verified.png)

## Test record

| Command | Result |
| --- | --- |
| `npm run build` | TypeScript and production Vite build passed |
| `npm test` | 60 passed |
| `npm run test:convex` | 6 passed on a disposable local backend |
| `npm run test:flash` | 7 passed, including archive tampering and incomplete attempts |
| `npm run audit:flash` | All 25 archived files, 22 attempts and four Entire histories verified |
| `npm run verify:matrix` | The manual lab reproduced 27 Git diffs, 108 check outcomes and three passing combinations |
| `npm run audit:study` | Replayed all 16 saved Qwen responses |
| `npm run audit:cloud` | Rechecked the historical DeepSeek HTTP 429 preflight and zero scored trials |
| `npm run test:e2e:convex` and `npm run test:e2e` | Each completed two approvals, three replays, 18 screenshots and 18 axe scans |
| `npm run test:guide:convex` and `npm run test:guide` | Each covered a new approval and saved replay with six screenshots and six axe scans |

All 48 axe scans passed with WCAG 2.0 and 2.1 A and AA tags. The flows tested widths from 320 to 1440 pixels. No browser console failures or unexpected requests were observed. A separate check of the running local Convex preview matched all 22 saved responses and 21 diffs.

The normal Chrome flow compares every rendered Flash result with the original record, checks the denied read, rejects an invalid recheck request and regrades the saved run. It also tests archived Qwen results, the three manual exercises, evidence export and version history. The guided flow covers new approvals and returning to a saved replay. Browser automation uses synthetic aliases and disposable databases. Physical devices and screen reader behavior were not tested.

No new inference, API keys, cloud resources or externally hosted services are required for the saved study. Model IDs and request controls rely on the recorded CLI exports. The private provider session files are excluded.
