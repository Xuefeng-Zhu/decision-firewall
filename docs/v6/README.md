# One order, two fixes

A client loses the response to a confirmed order. On retry, both patches return HTTP 200. One creates a second shipment. A reviewer can use the [original decision](https://github.com/Xuefeng-Zhu/decision-firewall/blob/4727a4281cde24a0b78feed25bdd01a3dddb41dc/docs/provenance/decision.json#L4) to explain why that patch needs changes.

[Compare both fixes](comparison.png) · [Review the failed revision](rejected.png) · [Review the passing revision](accepted.png)

## Evidence for PR #1

[The public PR](https://github.com/Xuefeng-Zhu/decision-firewall/pull/1) is a synthetic test on isolated branches. The owner authorized this rule for the demo. **Synthetic demo reviewer** is a self-declared alias. There is no verified maintainer signature, production approval or automatic merge.

| Revision | HTTP | Original receipt | Retry receipt | Shipments | Checks | Runner evidence |
| --- | ---: | --- | --- | ---: | --- | --- |
| [Quiet patch](https://github.com/Xuefeng-Zhu/decision-firewall/commit/36b2794154912752b83d1e6a51ce20e3584e4d04) | 200 | RCPT-1042 | RCPT-1042-2 | 2 | 1/3 | [Failed job](https://github.com/Xuefeng-Zhu/decision-firewall/actions/runs/52648942011/job/162929130780) · [Log excerpt](52648942011.txt) |
| [Correct fix](https://github.com/Xuefeng-Zhu/decision-firewall/commit/e6bd5283c0af0e5a6bf97705ada0cc53453afda6) | 200 | RCPT-1042 | RCPT-1042 | 1 | 3/3 | [Passed job](https://github.com/Xuefeng-Zhu/decision-firewall/actions/runs/52649116972/job/162929732642) · [Log excerpt](52649116972.txt) |

The [v1 policy](https://github.com/Xuefeng-Zhu/decision-firewall/blob/b90790ee8feff15b94ae2584cdec70f10d6fdae7/.decision-firewall/policy.json) applies to `workload/src/orders/confirm.mjs`. The [workflow](https://github.com/Xuefeng-Zhu/decision-firewall/blob/b90790ee8feff15b94ae2584cdec70f10d6fdae7/.github/workflows/decision-firewall.yml) takes its evaluator from the base. Only an allowlisted handler can execute. It submits the same key twice to a fresh SQLite database, then reads committed rows independently. Other public repositories can check JSON fields. Runtime support for another service needs a trusted harness.

The [job snapshot](ci.json) includes the policy ID, policy and handler SHA-256 digests, commits, timestamps, job IDs and measured rows. The first two jobs only collected evidence. [Run 52648582682](https://github.com/Xuefeng-Zhu/decision-firewall/actions/runs/52648582682) stopped during setup with exit 128. None of those three runs issued a business verdict. See the [full sequence](../pull-requests.md#approved-fixture-runs).

## Where the evidence comes from

- **Sentry** recorded the synthetic baseline error and the replay traces through the local SDK transport. The earlier [hosted ingestion test](../sentry.md#verified-hosted-replay) is separate. The Actions jobs measure HTTP responses and database rows directly.
- **Entire** recorded [checkpoint 01MB149B67G0C52NTDDV8NA9EX](../provenance/README.md) in the synthetic decision repository. A committed export lets the reviewer read the rationale offline.
- **Local Convex** recorded the [original demo contract and replay](../v4/film/evidence.json). The PR approval lives in the local review database and the isolated GitHub base policy. The two evidence sets contain matching handler bytes and outcomes.
- **GitHub Actions** ran both checks on the public repository using standard `ubuntu-latest`, read-only contents and no uploaded artifacts, package cache, secrets or model calls. [GitHub's billing guide](https://docs.github.com/en/billing/concepts/product-billing/github-actions) covers this runner.

## Reproduce without keys

After [local setup](../../README.md#run-locally), open **Review order example**. Check **Trace and code**, follow **View rule**, then return to the comparison. Local and static builds show the saved Actions results without fetching GitHub. The connected workspace in the recording uses an existing local approval with synchronized PR history. A clean workspace starts without that approval. [Connecting a repo](../pull-requests.md#try-a-real-pull-request) is optional and requires network access.

Run from the project root with Node 24.14 or later in the 24.x series.

```sh
npm run verify:provenance
node --import tsx --test tests/recording.test.ts
npm test
npm run build
npm run test:example
npm run test:firewall
```

The recording tests check the two log excerpts against the stored policy, replay both allowlisted handlers in fresh SQLite databases and compare every result. These offline tests prove consistency. Follow the job links to inspect the independent GitHub record.

## Earlier screen recording and review

The English walkthrough follows one continuous Chrome session. It shows the recorded incident and decision, then the active demo rule and the synchronized PR results. The two Actions jobs finished before capture. The historical review and the PR approval are visible as records. No new approval is made on camera.

| Time | What to check |
| --- | --- |
| 00:00 | Start at the product entry and compare the fixes. |
| 00:15 | Inspect the error, retry traces and handler diff. |
| 00:29 | Read the Entire rationale and Convex record. |
| 00:45 | Compare Actions outcomes and inspect the approved rule. |
| 01:00 | Distinguish earlier observations from the two policy runs. |
| 01:05 | Reject the duplicate shipment even though HTTP succeeded. |
| 01:15 | Keep the version that reuses the receipt. Leave the PR open. |

The [current public film](../video-outline.md) uses this earlier local recording as source footage. The MP4, English subtitles and checksums are in `.local/film6/delivery/` on the capture machine. Source frames, event timestamps and Cirro screenplay remain under `.local/film6/take2/`. These generated files are excluded from Git. The [previous film](../v4/film/README.md) remains intact.

To reproduce the edit on the capture machine with Cirro and FFmpeg installed, run `sh .local/film6/render.sh .local/film6/review-copy` from the repository root with a fresh destination. This reuses the original capture, recorded events, zooms and captions. To check the delivered files, run `(cd .local/film6/delivery && shasum -a 256 -c SHA256SUMS)`.

### Local QA

| Verification | Observed |
| --- | --- |
| `npm test`, `npm run test:convex`, `npm run test:pages` | 138, 6 and 5 tests passed respectively |
| `npm run build`, `npm run build:pages` | Passed locally |
| `npm run test:example` | 16 local and 20 static accessibility scans, four widths, no API requests |
| `npm run test:firewall` | 27 scans with mock GitHub reads and real local approvals, SQLite and evaluation |
| `npm run test:e2e` | 18 scans, two contracts and three replays in the earlier SQLite flow |
| Connected workspace after sync | 42 grouped checks and 18 scans across 320, 390 and 1440 pixels in Chrome, using the recorded PR state |

The accessibility results are automated axe checks. They do not establish full accessibility conformance.

### Release checklist

- [x] Check the exact GitHub head, base, handler, policy and result for both jobs.
- [x] Keep the early observations, setup failure and missing or stale evidence distinct.
- [x] Check the desktop and mobile example, keyboard navigation, reload and PR links.
- [x] Review both jobs, the candidate screens and the [new film](../video-outline.md).
- [x] Scope the public release to the product, film and existing entry. Keep PR #1 unmerged.
