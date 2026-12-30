# Browser workspace and guided review

[Homepage](https://xuefeng-zhu.github.io/decision-firewall/) · [Open Reviews](https://xuefeng-zhu.github.io/decision-firewall/#reviews) · [Guided review](https://xuefeng-zhu.github.io/decision-firewall/#guided) · [Open the 22 attempts](https://xuefeng-zhu.github.io/decision-firewall/#study) · [Play the narrated 1:25 demo](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4)

## Review the pull request

On the homepage, choose **Review order example**. The [comparison](https://xuefeng-zhu.github.io/decision-firewall/#example) shows the synthetic replay alongside two GitHub Actions jobs on [PR #1](https://github.com/Xuefeng-Zhu/decision-firewall/pull/1). Open **Trace and code** for SDK evidence or **View rule** for the Entire decision and local Convex approval. The [PR policy](pull-requests.md#approved-fixture-runs) has a separate demo approval. The example works from recorded evidence without a GitHub request. **Watch demo** plays the [85-second film](video-outline.md) on demand.

**Set up locally** explains how to run the GitHub review backend. **Evidence & tools** links to the earlier workflows.

## Earlier workspace and guided example

On the [earlier homepage](https://xuefeng-zhu.github.io/decision-firewall/#archive), choose **How it works** and switch between **Quiet patch** and **Correct fix**. Both return HTTP 200 with zero Sentry errors. Only the second preserves the receipt and ships once. The page runs the [verifier](../shared/verify.ts) on [recorded synthetic observations](v4/film/evidence.json). **Run guided review** lets you approve the rule and replay the service yourself. **Open workspace** takes you directly to your own reviews.

**Watch demo** loads the video on demand with English captions. The research chart links to the 22 individual attempts. The integration links explain where each service runs, including the separate private team preview. Brand assets come from [Sentry](https://sentry.io/branding/), [Entire](https://entire.io/brand/), [Convex](https://www.convex.dev/brand) and [WorkOS](https://workos.com/brand-guidelines).

## Your own reviews

The workspace works in both builds and requires no account. JSON observations are evaluated on the device. The [browser and CLI](check-review.md) share a deterministic evaluator. The workspace accepts a policy, a single observation, a full review backup or an order replay export. A contract import requires fresh approval. A backup retains all versions and runs after validation. **Import run** accepts one new run from the CLI only if its history matches the current review. Concurrent changes in another tab cause a conflict instead of overwriting newer work.

Each approval binds a reviewer alias, decision rationale, source, checks and the preceding history. Each run binds the applicable approval and the actual inputs. The [file reader](../shared/cases.ts) replays the chain and recomputes every result. A hash cannot establish who made a decision or whether an input is true. Recheck the data source before acting on a result.

Use non-sensitive data only. Saved workspace records live in unencrypted IndexedDB, shared with other pages on the same origin. Drafts and unsubmitted inputs are lost on refresh. Storage can be cleared or evicted. Export a private backup before switching devices. **Delete review** removes the browser copy and keeps any downloads. The workspace does not upload data, authenticate a team, fetch production telemetry or execute uploaded code.

## Share work

In [Teams](https://xuefeng-zhu.github.io/decision-firewall/#teams), choose a local review, inspect the contents and export it. Give the file only to someone who can see every observation, reviewer label and version. They can open it in Reviews. File copies do not sync.

For internal tests, the [private team preview](cloud-auth.md) uses WorkOS and a separate authenticated Convex deployment. It runs at a different origin. To bring a local review across, export and import it explicitly. Sign-in, sync and the saved hosted Sentry replay are disabled on GitHub Pages. Build the public site into `dist-pages/` and keep the private `dist-teams/` directory off the public branch.

## Guided order example

In the workspace sidebar, choose **Guided review**. Close the walkthrough to inspect [the order and its trace](https://xuefeng-zhu.github.io/decision-firewall/#incident). **Memory study** opens the saved attempts in the same workspace. On small screens use the navigation menu to switch views.

To run the example, select **Guided review**, inspect the verified Entire checkpoint and approve the checks with a synthetic alias. Replay both patches. Look for the second shipment on the quiet patch. Inspect the correct fix and compare it to the **Convex reference** below the replay.

After the replay, **Open in Reviews** checks the original history and starts a separate contract with all three observations. The suggested rules check status, receipt identity, shipment count and error count. The original guided verdict also checks ordered trace spans. The generic workspace checks only the rules its reviewer approves.

## Where the order evidence comes from

| Step | Public browser demo | Local Convex mode |
| --- | --- | --- |
| Historical decision | The build checks the Git history, transcript and edit site. The browser checks the pinned reference. | The Node service checks the Entire proof and allows a separate labeled import. |
| Approval | Each tab maintains its own chain in session storage. | Convex appends versions and rejects stale updates. |
| Order retry | The browser executes the same three source-pinned handlers. Each gets a fresh in-memory row store supporting the two shipment queries. | Node applies Git patches in isolated indexes. Each handler gets a new SQLite database. |
| Telemetry | Sentry Browser SDK with in-memory transport | Sentry Node SDK with in-memory transport |
| Verdict | The shared verifier evaluates fresh checks and traces, then compares the outcomes with the published reference. | Convex independently re-evaluates the verdict when recording a run. |
| Model study | The browser replays the route logic and regrades the recorded two-file executions against independent checks. | Node also verifies the archived records, Git sources and Entire history and can execute the allowed two-file edits again. |

The [release build](../scripts/pages-data.ts) takes one approved replay from the [recorded demo](v4/film/evidence.json), pins its digest and loads it into a **new, disposable local Convex deployment**. The two [ledger mutations](../convex/ledger.ts) must accept it. A query must then return the identical decision and run. That result supplies the public reference, including the Git proposals. The build never reads the developer's working ledger. The live site has no cloud database or public write API.

**Reference** downloads the original Convex export for run `392fe120`. **Export** downloads your own approval chain and selected comparison. Their timestamps and Sentry IDs should differ. The browser [replay](../hosted/observe.ts) includes task scheduling in its timing. Compare receipts, shipments and ordered spans. These timings are unsuitable for performance claims. Verify either download with `npm run verify -- /path/to/export.json`. The checks establish internal consistency. The files are unsigned and reviewer aliases are self-declared.

Use synthetic data only. The guided example survives refresh within the tab. Close it to end the review, subject to browser session restore. Exports remain wherever you save them. The app sends no aliases, notes, orders or traces to a backend. GitHub Pages serves static files and receives normal web requests. No hosted Sentry ingestion or model calls occur. The two-file lab rechecks a [matrix of 27 Git executions](v3/repair-matrix.json). The browser runs no uploaded source code.

## Rebuild and test

A clean checkout includes the [85-second walkthrough](video-outline.md), English captions and cover. Vite pins the video and subtitle hashes and emits the MP4, SRT and WebVTT for both local and public builds.

Install the [local prerequisites](convex.md) and Chrome. From the repository root run

```sh
npm ci --no-audit --no-fund --ignore-scripts
npm run test:pages
npm run build:pages
npx --no-install vite preview --mode pages --host 127.0.0.1 --port 4470 --strictPort
```

With the preview running, open another terminal in this repository.

```sh
DF_EXAMPLE_URL=http://127.0.0.1:4470/decision-firewall/ npm run test:example
npm run test:resources -- http://127.0.0.1:4470/decision-firewall/
npm run test:landing -- http://127.0.0.1:4470/decision-firewall/
npm run test:pages:browser -- http://127.0.0.1:4470/decision-firewall/
npm run test:workspace -- http://127.0.0.1:4470/decision-firewall/
node --import tsx tests/case-store.browser.ts
```

The build verifies the studies and the exhaustive Git matrix, writes temporary inputs under `hosted/generated/`, then produces `dist-pages/`. Only that output belongs on the `gh-pages` branch. It includes third-party notices, a narrated MP4 and matching English SRT and WebVTT files. The local server, database files, CLI logs and private session files stay off the site. To take the demo offline, unpublish the site in the repository's Pages settings.

## Live verification on December 29, 2026

The [narrated release](https://github.com/Xuefeng-Zhu/decision-firewall/tree/562c210a3a47cddf3db4c0f2c688094164afae52) replaced only the video and subtitle track. All 26 served files matched the rebuilt site byte for byte. Chrome played the [earlier MP4](v4/film/decision-firewall.mp4) at 1920 × 1080 with a duration of 100.011 seconds including AAC padding. The [YouTube version](https://youtu.be/A-WxZ7Lu1vY) has the same narration, custom thumbnail and timed English captions. See the [film notes](v4/film/README.md) for hashes and chapters.

The original [source commit](https://github.com/Xuefeng-Zhu/decision-firewall/commit/4727a4281cde24a0b78feed25bdd01a3dddb41dc) produced [this Pages tree](https://github.com/Xuefeng-Zhu/decision-firewall/tree/ed56ec32987cc7aaaf8f8f270795c160ce8f13ff). Rebuilding from a clean Git archive with the offline npm cache reproduced all 27 files. The 26 web assets served over HTTPS matched the build byte for byte. The remaining file, `.nojekyll`, is a publishing directive.

```sh
npm run test:pages:browser -- https://xuefeng-zhu.github.io/decision-firewall/
npm run verify -- test-results/pages/manual-v2.json
```

The [browser test](../scripts/pages-browser.ts) ran three isolated tabs, including a 320px mobile viewport, across two Chrome contexts. Four comparisons produced 12 distinct SDK traces and four independently verified exports. The first version remained linked after a second approval. The quiet repair failed with two shipments in every run. The correct repair passed all three checks. The live study rechecked 22 attempts and the lab reproduced a failing and a passing edit pair. All 11 automated accessibility scans passed. The test observed 67 same-site GET requests, no external requests and no writes. Physical devices and screen readers were not tested.

The source release passed 61 application tests, six local Convex tests, seven study tests and five browser study unit tests. The local Convex browser flow and SQLite guided flow also passed. The [earlier verification record](v4/verification.md) describes the previous local release.

## Workspace release checks

The rebuilt site passed both browser suites against the local production preview in Chrome at 1440 and 320 CSS pixels. The [workspace suite](../scripts/workspace-browser.ts) checked a new review, reapproval, history, deletion, restore, conflicting imports and a complete browser → CLI → browser comparison. The [guided suite](../scripts/pages-browser.ts) also compared every field of the three fresh SDK observations after transferring them to Reviews. The new contract required fresh approval and returned failed, failed and passed in that order. All 15 workspace and 11 guided accessibility scans passed. These are automated checks.

The local release checks passed 77 application tests, 6 Convex checks, 5 browser study tests and 7 model study tests. The [two-tab browser test](../tests/case-store.browser.ts) also checked conflicting creates, updates, stale deletes, reload and isolation of corrupted records.

## Team handoff release checks

The public workspace test now checks both Teams layouts at 1440 and 320 pixels. It exports a review, verifies that every field matches the original and opens the source review again. It also tests the empty state and checks that WorkOS sign-in is absent. The local production preview passed 19 workspace and 11 guided accessibility scans. [Private collaboration checks](cloud-auth.md#hosted-test-on-december-29-2026) use a separate build.

## Homepage release checks

The [homepage test](../scripts/landing-browser.ts) checks both patches against the recorded order, the research counts against the saved study, video playback with all caption cues (22 for the PR demo), navigation and keyboard dismissal. It includes 14 automated accessibility scans across 1440, 375 and 320 CSS pixels.

During release testing, 2 of 300 local browser replays gave an inconclusive verdict for the correct fix. The end of the lookup span appeared about 0.24 microseconds after the start of receipt reuse. The [browser adapter](../hosted/observe.ts) now timestamps every boundary using the [same monotonic clock](../shared/span-time.ts) as the Node adapter. The verifier still rejects any overlap. In 10 new local Chrome contexts, all 500 subsequent comparisons produced the expected three verdicts and ordered spans. The [guided browser test](../scripts/pages-browser.ts) checks the span order in each exported replay.
