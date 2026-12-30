# Decision Firewall · Earlier workspace and evidence

This archive preserves the previous README and its verification material. The GitHub review instructions below describe the earlier local interface. The [public release](https://xuefeng-zhu.github.io/decision-firewall/) and its video show the incident workspace. Run commands from the repository root. For the current local interface, use the [quick start](../README.md#run-locally).

[Incident walkthrough](#try-the-order-review-in-a-minute) · [Model study](#does-the-recorded-decision-help) · [Evidence and limits](#what-the-order-and-study-evidence-proves) · [Tests](#full-test-suite)

## Earlier GitHub preview

**Decide whether a pull request preserves a business rule.** Connect a public GitHub repository, review the original decision and approve the checks. Compare actual values at each PR commit before merging.

## Start a GitHub review

Use Node 24.14 or newer in the Node 24 line and Git.

```sh
npm ci --no-audit --no-fund --ignore-scripts
npm run firewall
```

Open [Decision Firewall on this computer](http://127.0.0.1:4318/). Select **Try the order repository** for [PR #1](https://github.com/Xuefeng-Zhu/decision-firewall/pull/1), or enter another public repository. **Rules** shows the original text and executable expectations. **Pull requests** compares revisions. Local approval never publishes a workflow automatically.

[Setup, evidence and limits](pull-requests.md) · [Original order decision](provenance/decision.json) · [CLI for existing evidence](check-review.md)

The order replay runs three reviewed versions of a synthetic handler. Other repositories can check actual JSON configuration fields in a PR. Arbitrary uploaded code is never executed. The static site and WorkOS preview retain the earlier experience.

## Earlier demo and evidence workspace

**Check what a repair actually changed.** Define the outcome a service must preserve, approve the checks and compare evidence from different builds.

[**Homepage**](https://xuefeng-zhu.github.io/decision-firewall/) · [**Open Reviews**](https://xuefeng-zhu.github.io/decision-firewall/#reviews) · [**Guided order review**](https://xuefeng-zhu.github.io/decision-firewall/#guided) · [CI integration](check-review.md) · [**Watch on YouTube · 2:10**](https://youtu.be/JkhZpWntfMk) · [Direct MP4](https://raw.githubusercontent.com/Xuefeng-Zhu/decision-firewall/d2068cc10d0262fc76ac106e5397f126ff443aaa/demo.mp4) · [Explore the 22 attempts](https://xuefeng-zhu.github.io/decision-firewall/#study) · [English captions](v5/film/decision-firewall.srt)

[![Decision Firewall checks whether one order ships twice](../public/preview.png)](https://xuefeng-zhu.github.io/decision-firewall/)

## Review your own service

1. Open [Reviews](https://xuefeng-zhu.github.io/decision-firewall/#reviews). Drop a sanitized test result onto the page, paste JSON or choose **New review**. Each observation is a single JSON object. Three editable templates include synthetic examples.
2. Record the decision, its source and a reviewer alias. Define 1–24 checks on fields such as `retry.receipt`, `shipments` or `ack.latencyMs`. Approve the contract before running it.
3. Load observations from up to six builds. Inspect each expected and actual value. A missing field prevents a pass. Select **New version** to change a rule without rewriting earlier results.
4. **Export review** saves a portable history. Reopening a file verifies its hashes and recomputes every result. **Export contract** saves just the policy for a [CI check](check-review.md). With [`--review`](check-review.md#bring-a-ci-run-back-to-the-browser), you can bring a new run back into the original review.

[![Reviews workspace with JSON import and editable contract templates](workspace/reviews.png)](https://xuefeng-zhu.github.io/decision-firewall/#reviews)

For example, run this after installing dependencies. The [quiet patch](../fixtures/review-quiet.json) returns 200 but holds 60 credits instead of 30. It passes 1 of 4 checks. The [correct patch](../fixtures/review-fixed.json) passes all 4. The command exits 1 because the comparison includes a failure. [See the browser comparison](workspace/comparison.png).

```sh
node --import tsx scripts/check-review.ts fixtures/review-policy.json fixtures/review-quiet.json fixtures/review-fixed.json
```

**Storage and trust.** The workspace stores approvals and runs in unencrypted IndexedDB on this browser. Use sanitized data only. Other pages on the same origin can access this storage. Keep exports private and back up before clearing site data. Reviewer names are self-declared. An observation must come from a trusted test harness. The workspace evaluates supplied data without running uploaded code or contacting your service.

## Review with a team

[Teams on the public site](https://xuefeng-zhu.github.io/decision-firewall/#teams) lets you inspect a review and export a file for a teammate. They can import it in Reviews, verify the history and rerun the checks. No account or upload is required.

For real-time collaboration, [configure a private development workspace](cloud-auth.md), run `npm run teams:dev` and open [Teams](http://127.0.0.1:4408/decision-firewall/#teams). Sign in with WorkOS, create a team and choose **Share local review**. Check the upload preview first. The original local copy stays independent. Owners issue single-use links and can change or revoke access. Editors can add contract versions and runs. Viewers can read and comment. [Permissions and limits](../teams/README.md)

We verified two synthetic WorkOS Staging identities against a dedicated Convex Free development deployment. The owner shared a review and posted a comment. It appeared live in a second owner tab. A viewer signed in separately and read the same comment after reload. The private test used [three actual hosted Sentry traces](sentry.md#verified-hosted-replay). WorkOS Staging is for internal tests only. Public Pages has no cloud configuration.

[![Team discussion and comparison in the two-profile local test](workspace/team-review.png)](cloud-auth.md)

*Screenshot from the isolated browser test with synthetic identities and local Convex. The hosted test used a separate order review.*

## Guided incident · Two patches stop the same Sentry error. One ships twice.

[![Play Decision Firewall. One order, two shipments.](v4/film/poster.png)](https://youtu.be/JkhZpWntfMk)

A customer retries a confirmation after the first response gets lost. An earlier decision in Entire says the retry must return the same receipt and leave exactly one shipment. Decision Firewall turns that decision into checks a reviewer approves, then replays both proposed fixes against the same order.

[00:20 · Sentry traces](https://youtu.be/JkhZpWntfMk?t=20) · [00:30 · Entire decision](https://youtu.be/JkhZpWntfMk?t=30) · [00:45 · The second shipment](https://youtu.be/JkhZpWntfMk?t=45) · [01:05 · WorkOS and Convex](https://youtu.be/JkhZpWntfMk?t=65) · [01:45 · Memory study](https://youtu.be/JkhZpWntfMk?t=105)

### Try the order review in a minute

1. Open [**Guided review**](https://xuefeng-zhu.github.io/decision-firewall/#guided), inspect the Entire checkpoint and approve the three checks with a synthetic alias.
2. Replay both patches. They both return HTTP 200 with zero Sentry exceptions. Compare the receipt IDs and count the shipments.
3. Inspect **Correct fix**. The original receipt, one shipment and the `receipt.reuse` span explain why this patch passes. The reviewer decides what to ship.

The video follows the public workspace, a saved hosted Sentry run and a private team review. The team contract adds a fourth check for zero captured errors. The quiet patch passes 2/4 and the correct fix passes 4/4. The guided example on GitHub Pages runs the handlers in your tab, captures fresh Sentry SDK traces in memory and compares results with a verified Convex export. The example’s approval stays in the tab. Choose **Open in Reviews** after a replay to bring its three observations into a new, separately approved workspace contract. [Where each step runs](pages.md) · [Recording and checksums](v5/film/README.md) · [Replay evidence](v4/film/evidence.json) · [Live verification](pages.md#live-verification-on-december-29-2026)

## Does the recorded decision help?

We gave **Mistral 5 Flash** each of 11 synthetic incidents twice, once with its business rule and once without. The application lets you inspect all 22 saved first attempts and rerun the independent checks offline.

| Tasks passing every check | Without the decision | With the decision |
| --- | ---: | ---: |
| Route configurations | 2/8 | 8/8 |
| Two-file edits | 0/3 | 3/3 |

In the [bike task](v4/screenshots/study-bike.png), [both patches](v4/screenshots/study-patches.png) measured a 22-minute ride. One rounded up to two blocks. The recorded rule required rounding to the nearest 15 minutes, which gave one block. **The order retry passed both ways.** One return-window attempt without the decision produced no patch after a denied file read. It counts as a failure. These results apply to a small set of selected tasks. The prompts supplied the rule directly, so this study cannot establish retrieval quality or a general repair rate.

[Study method and uncertainty](../study/flash/README.md) · [Full results](../study/flash/run/report.json) · [Order replay with two shipments](v4/screenshots/03-quiet-patch.png)

![Memory study comparing Mistral 5 Flash attempts with and without the recorded decision](v4/screenshots/study.png)

## Run locally

Use Node 24.4 or newer, npm and Git 2.29 or later. The tested Node version was 24.14.1. Install the [pinned local Convex binary](convex.md) once or use the SQLite option below. Run these commands from the repository root. The local demo needs no login, API key, model download or cloud account. The demo uses synthetic orders and never processes payments.

```sh
npm ci --no-audit --no-fund --ignore-scripts
npm run dev
```

Open [Reviews](http://127.0.0.1:4318/#reviews) to work with JSON or [Incident review](http://127.0.0.1:4318/#incident) for the order example. The example displays **Convex local**. The command builds the UI, starts the isolated backend on loopback, loads its functions, then starts the local Node server. Ctrl+C stops the stack. Restart after source edits. The Convex CLI's temporary environment file belongs to a disposable setup directory.

**For an offline demo**, run `npm run demo` after installing dependencies. It builds the same UI and service with a separate persistent SQLite ledger and a **SQLite local** label. This mode needs no Convex executable. To install from a fully populated npm cache, use `npm ci --offline --no-audit --no-fund --ignore-scripts`. Fonts and icons are bundled. Both modes work offline after setup.

## Guided review

Click **Guided review**. Inspect the original exception, then open the Entire decision. Enter a synthetic alias and approve the checks. Click **Replay both patches** and inspect the second shipment in the quiet repair. Choose **Inspect correct fix**. Both candidates returned 200, so compare their receipt IDs and shipment rows. Expand the executed diff. Choose **Inspect replay** for the full ledger or **Open memory study** for the paired model results. If an approved replay exists, **View saved replay** opens it without writing a new run.

## Explore the local incident independently

1. In [Incident review](http://127.0.0.1:4318/#incident), open **Sentry incident** and choose **Open decision**. Follow the [Entire checkpoint](provenance/README.md) from the shipping policy to the later order handler. Inspect the original instruction and the model commentary. Only the supplied policy is used.
2. Review the criteria, enter a synthetic reviewer alias, check the confirmation box and choose **Approve v1**. Approval creates a version in the selected store. Cancel leaves it unchanged.
3. Open **Preview 2 patches**. Compare the [authored Git proposals](proposals.md), inspect the resulting file or save a diff. Choose **Run replay**. Each implementation gets the same confirmation twice in a new SQLite database. Only pinned code runs in this demo.
4. Compare **Checks**, **Sentry trace** and **Ledger**. Open each trace detail to see the common comparison ID and the distinct transactions. **Quiet patch** shows a second shipment. Select **Correct fix** to see one shipment and the original receipt.
5. **Export** saves the current run and its approval chain. Save it as `evidence.json` in the project directory and run `npm run verify -- evidence.json`. Review the alias, note and decision before sharing anything. The [recording export](v4/film/evidence.json) uses a synthetic alias.
6. In **Acceptance contract** open the checkpoint and **New version**. Try **Import Entire JSON** with [the v1 sample](../fixtures/entire.sample.json) or an [existing sanitized summary](entire.md). A new approval is required. **History** opens earlier reviews and evidence. **Latest** restores the current view.

## Inspect a matched pair

Open [Memory study](https://xuefeng-zhu.github.io/decision-firewall/#study). The default tab is **Mistral 5 Flash**. Choose the bike incident and compare the two inputs, saved responses, patches and held-out tests. Check **Return window** to see why only 21 attempts produced patches. **Recheck 22 attempts** runs the grader locally without sending prompts.

Earlier work stays separate. **Saved model study** shows the [v2 Qwen experiment](experiment.md) with 0/8 route tasks passing without the rule and 3/8 with it. Qwen failed the order retry in both conditions. The [v3 DeepSeek availability check](v3/cloud.md) returned HTTP 429 before any task was sent. It has no score.

## Try a two-file repair

Under **Memory study** open **Multi-file repair lab**. Test the initial two edits. Expand a failed case and compare expected with observed output. Reveal the earlier Entire decision and choose different statements or **Use reviewed edits**. Retest to see a fresh Git diff and four independent checks. Repeat for poster dispatch and league standings. The [three synthetic histories](code-study.md) predate the edit sites. These exercises use manually selected statements. They do not alter the order ledger or contribute a model score.

## Independent checks

```sh
npm run verify:provenance
npm run verify -- docs/v4/film/evidence.json
npm run verify -- docs/v4/evidence.json
npm run audit:flash
npm run verify -- docs/v3/evidence.json
npm run verify -- docs/v3/film/evidence.json
npm run verify:cases
npm run verify:matrix
npm run audit:cloud
npm run audit:study
```

| Implementation | Retry | Sentry errors | Receipt | Shipments | Business checks | Verdict |
| --- | --- | ---: | --- | ---: | ---: | --- |
| Original | 500 | 1 | None | 1 | 1/3 | Failed |
| Quiet patch | 200 | 0 | RCPT-1042-2 | 2 | 1/3 | Failed |
| Correct fix | 200 | 0 | RCPT-1042 | 1 | 3/3 | Verified |

The two example JavaScript patches apply only in disposable Git indexes. The app never merges changes, deploys a fix or closes an incident. The model study grades constrained JSON configuration changes and pairs of allowed source edits on separate workloads.

## What the order and study evidence proves

- **Entire.** [Decision lookup](../server/history.ts) uses the handler path and exact source digest to link a real local Entire session from a synthetic shop. The [offline verifier](../scripts/check-provenance.mjs) checks the Git bundle, ancestry, checkpoint trailer, transcript and edited file. [Manual imports](../server/entire.ts) are explicitly unverified. The main incident review supports the supplied order policy. The separate repair lab verifies three additional policies. The reviewer decides whether it applies.
- **Decision memory.** The order rule and three two-file rules have Entire histories. Seven route rules are authored synthetic records. The prompts supplied each rule directly in one condition. Only permitted edits reached the graders. The [Mistral report](../study/flash/run/report.json) records each task, valid diff and expected versus observed outcome. The app never runs a model.
- **Contract.** [Convex mutations](../convex/ledger.ts) append approvals and runs. Approval binds the checkpoint projection, fixed criteria, reviewer, note, version, time and predecessor digest. The active version must still match at insertion. The [SQLite fallback](../server/sqlite.ts) uses a separate ledger. Existing versions remain readable.
- **Incident.** The [toy handler](../workload/src/orders/confirm.mjs) performs real SQL writes. The [harness](../server/service.ts) withholds the first response from the simulated client, invokes the handler again and queries committed shipment rows. The original incident shown before approval is a local preview. Each saved comparison captures a fresh baseline alongside both candidates.
- **Sentry.** [Node SDK instrumentation](../server/telemetry.ts) captures a real exception event and retry transactions with child spans, using an in-memory transport. The SDK carries the comparison ID and proposal hash on each transaction and exception. Timing and IDs change between runs. A separate [guarded development command](sentry.md) requires explicit configuration and approval for external delivery. The guided browser example keeps telemetry in memory. A separate [hosted test](sentry.md#verified-hosted-replay) confirmed one indexed error and all three retry traces in the Sentry dashboard. The optional [event API reader](sentry-event.md) has only been tested with simulated responses.
- **Verdict.** [The verifier](../shared/verify.ts) compares retry status, receipt identity and shipment rows independently of candidate names. A business mismatch fails. Three passes require a clean, ordered pair of `order.lookup` then `receipt.reuse` spans on the expected transaction for verification. An otherwise passing result with contradictory or insufficient spans is inconclusive. Invalid or incomplete SDK captures stop a replay. The ledger and export checker recompute the results.
- **Limits.** SHA-256 digests detect inconsistent data. They are unsigned and cannot authenticate a person, a checkpoint or the source of observations. The model assumes a trusted single machine and a small history. Loopback Convex functions have no authentication. This example covers sequential retries of one synthetic order. It makes no claims about concurrent delivery, other business rules or production recovery.

## Full test suite

```sh
npm run build
npm test
npm run test:flash
npm run test:convex
npm run test:e2e:convex
npm run test:e2e
npm run test:guide:convex
npm run test:guide
node --import tsx tests/case-store.browser.ts
DF_TEST_AUTH_BROWSER=1 node --import tsx --test tests/cloud-auth.test.ts
node --import tsx tests/team.integration.ts
node --import tsx tests/team.integration.ts --test-provider
npm run build:pages
node --import tsx tests/team.integration.ts --browser
npm run verify -- docs/evidence.json
```

See [browser verification](pages.md#rebuild-and-test) for the public build, including workspace and CLI round trips. The Convex suites use disposable databases. Browser suites use an installed macOS Google Chrome, a local executable specified by `DF_CHROMIUM`, or Playwright's installed Chromium. They write to ignored `test-results/` and never approve a contract in the default demo store. Node 24 may report its experimental SQLite warning.

See [public demo verification](pages.md#live-verification-on-december-29-2026), [v4 local verification](v4/verification.md), [v3 evidence and screenshots](v3/verification.md), [v2 verification and screenshots](v2/verification.md), [preserved v1 evidence](verification.md), [video outline](video-outline.md), [release preparation](release.md), [Build Break log](../hackathon.md), [submission checklist](submission.md) and [local setup details](convex.md).

## Related work

[My Bad](https://github.com/himanshu748/my-bad#for-people-who-build-with-ai) connects a crash to the development session behind it. [Tracewise](https://github.com/Arnab-Afk/wise) investigates incidents and attempts recovery. [LemonCrow](https://github.com/lemoncrow-lab/lemoncrow) covers agent review and deployment observation. [ADR Kit](https://github.com/rvdbreemen/adr-kit) checks changes against design rules. These public descriptions informed the scope. Decision Firewall asks a narrower question for a human reviewer. When two implementations both silence an error, which one preserves the order the customer placed?
