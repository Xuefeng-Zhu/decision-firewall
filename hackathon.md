# Hackathon log

- **Project:** Decision Firewall
- **Event:** Build Break
- **What it does:** Replays a synthetic order incident against an approved business contract and identifies a patch that silences the error while creating a second shipment.
- **Live app:** https://xuefeng-zhu.github.io/decision-firewall/
- **Repo:** https://github.com/Xuefeng-Zhu/decision-firewall
- **Frontend:** GitHub Pages
- **Convex deployment:** local guided ledger and a separate Convex Free development deployment for authenticated teams
- **Components:** none
- **Partner stack:** convex, workos, entire, sentry
- **Convex features:** schema, tables, indexes, queries, mutations, actions, reactive subscriptions
- **Auth:** WorkOS AuthKit in private staging. Public Pages works without an account.
- **AI models:** mistral-5-0-flash (v4 study), qwen2.5-0.5b-instruct (v2 study). The app replays saved results offline.
- **Started:** 2026-12-29T06:59:21Z
- **Last updated:** 2026-12-29T21:33:51Z

## Partner evidence

- **Convex:** Local database stores versioned approvals and replay evidence. Mutations check the latest approval and recompute verdicts before appending runs. The browser build reads back one verified comparison from an isolated database (`scripts/pages-data.ts`, `convex/schema.ts`, `convex/ledger.ts`, `server/convex.ts`, `scripts/convex.mjs`).
- **WorkOS:** AuthKit signs synthetic owners and viewers into the private workspace. Convex verifies their identity and enforces team roles (`src/cloud-auth.tsx`, `teams/convex/auth.config.ts`, `teams/convex/team.ts`).
- **Entire:** Links four local CLI checkpoints to later handlers in synthetic histories. The separate summary importer keeps sample and unverified labels (`scripts/check-provenance.mjs`, `server/history.ts`, `server/entire.ts`, `code-study/history.ts`).
- **Sentry:** Node and browser SDKs capture the retry exception and transaction spans in memory with comparison IDs and proposal hashes. Optional hosted delivery requires a matching approval. A dedicated synthetic replay was verified in the Sentry dashboard (`hosted/observe.ts`, `server/orders.ts`, `server/service.ts`, `server/telemetry.ts`, `server/sentry-dev.ts`).

## Log

### 2026-12-29 - working tree

Built a local review flow from a checkpoint summary to an approved contract, a three-way replay and an exportable verdict (`src/main.tsx`, `src/Review.tsx`, `shared/verify.ts`).
The quiet patch returned success and created two shipments. Only receipt reuse passed all three business checks and the trace requirement.
Verified 31 application tests, six local Convex tests, and browser flows against both stores (`tests/`, `scripts/browser.ts`, `docs/verification.md`).
Times come from local file metadata and saved evidence because this first session preceded the initial commit.

### 2026-12-29 - working tree

Recorded an Entire session for the shipping policy before adding the handler in another module. Verified the original transcript with the CLI and bound it to the reviewed source (`docs/provenance/`, `scripts/check-provenance.mjs`).
Applied both authored repairs in temporary Git repositories. The quiet repair failed the receipt and shipment checks. The other passed all checks and returned the original receipt (`server/proposals.ts`, `shared/verify.ts`).
Ran sixteen local model trials across eight synthetic incidents. Zero tasks passed without the decision and three passed with it. The order task failed both ways. The small study is inconclusive (`experiments/run.ts`, `src/Study.tsx`, `docs/experiment.md`).
Verified 46 application tests, six local Convex tests and both browser workflows. The local verification record and file times date this session (`docs/v2/verification.md`).

### 2026-12-29 - working tree

Added guided incident review, explicit contract approval and a step-by-step comparison of the two authored patches. The local Convex run ties Sentry transactions to receipt and shipment outcomes (`src/GuideFlow.tsx`, `server/replay.ts`, `convex/ledger.ts`).
Captured three more Entire histories with a deterministic writer. Verified 27 permitted two-file repairs against independent cases. These were verifier tests, with no model generation (`code-study/`, `server/repair.ts`, `src/Lab.tsx`).
The OpenCode free-tier availability check stopped at HTTP 429 before any cloud trial. Archived replies remain separately labeled (`cloud/preflight/`, `cloud/run.mjs`, `src/Study.tsx`).
Verified 60 application tests, six local Convex tests and four browser workflows. Recorded a captioned walkthrough with matching export (`docs/v3/verification.md`, `scripts/film.mjs`). Local file and capture times date this work.

### 2026-12-29 - working tree

Recorded 22 Mistral 5 Flash first attempts on 11 synthetic tasks. A denied file read left one return-window attempt without a patch. It counted as a failure (`study/flash/run/`).
Without the recorded decision, 2 of 8 route tasks and 0 of 3 two-file tasks passed. With it, 8 of 8 and 3 of 3 passed. The order retry passed both ways (`study/flash/run/report.json`).
Verified four Entire histories and replayed 65 check results offline. All seven study tests passed. The CLI exports date the study (`study/flash/verify.mjs`, `study/flash/grade.test.mjs`).
The default Memory study view compares prompts, Git diffs, responses and check results. Rechecking the archive uses no provider calls (`src/FlashStudy.tsx`, `server/flash.ts`).
Recorded the local Convex walkthrough and the separate Mistral comparison. The refreshed browser tests matched each saved reply and all 21 diffs (`scripts/film.mjs`, `docs/v4/film/`, `docs/v4/verification.md`).

### 2026-12-29 - browser release

Built the public demo from a verified local Convex export. Each tab approves its own contract and runs the same Git-pinned order handlers with new Sentry Browser SDK traces (`scripts/pages-data.ts`, `hosted/request.ts`, `hosted/observe.ts`).
The browser rechecks all 22 archived Mistral attempts. The two-file lab uses the 27 recorded Git executions (`hosted/study.ts`, `hosted/study.test.ts`).
A local replay exposed inconsistent timing in very short spans. The Node harness now reads all span boundaries from one monotonic clock (`server/telemetry.ts`, `tests/service.test.ts`).

### 2026-12-29 - 4727a42 and ed56ec3

Published the source on GitHub and the browser demo on GitHub Pages. The published files matched an offline rebuild of the source commit (`docs/pages.md`).
Three isolated tabs on the live site ran four comparisons with 12 distinct Sentry Browser SDK traces. All four exports passed independent verification. Eleven automated accessibility scans found no violations (`scripts/pages-browser.ts`, `scripts/verify.ts`).
GitHub Pages serves a read-only Convex reference. New approvals stay in the tab. No hosted Convex deployment, hosted Sentry ingestion or model inference is connected to the site.

### 2026-12-29 - 562c210

Published a narrated 100-second walkthrough of the approved rule, two repairs and the separate Mistral study. The build verifies the video and subtitle hashes before publishing them together (`scripts/pages-assets.mjs`, `docs/v4/film/`).
The build checked all 27 repair combinations and read the same approved replay back from a fresh local Convex instance. All 26 public assets matched the build (`scripts/pages-data.ts`, `docs/pages.md`).
Repeated the public desktop and mobile-width review. Four runs produced 12 distinct Sentry SDK traces. The study rechecked 22 attempts and the 11 automated accessibility scans passed (`scripts/pages-browser.ts`).

### 2026-12-29 · Reviews workspace

Added independent JSON reviews alongside the [guided order replay](https://xuefeng-zhu.github.io/decision-firewall/#guided). A reviewer can approve a contract, compare one to six builds, version the checks and re-open earlier results. The browser rechecks exported histories and stores completed work in IndexedDB. The guided example keeps its original Sentry SDK capture and Convex reference.

The [offline CLI](docs/check-review.md) can append a comparison to an exported review. The browser checks its history and outcomes before accepting the new run. The synthetic credit retry with two holds passes one check out of four. The repaired version passes all four.

### 2026-12-29 · Team review

Added [WorkOS Staging sign-in](docs/cloud-auth.md), authenticated [Convex team functions](teams/README.md), role-based collaboration and explicit review sharing. A second test identity joined as a viewer via a one-use link. Confirmed one indexed Sentry error and three distinct traces against a [synthetic replay](docs/sentry.md#verified-hosted-replay). A separate four-check team contract rejected the duplicate shipment despite a successful response. Pages supports file handoff and keeps hosted services disabled. The original 100-second walkthrough predates this work.

### 2026-12-29 · Shared navigation and team walkthrough

Moved Guided review and Memory study into the same workspace in [961efae](https://github.com/Xuefeng-Zhu/decision-firewall/commit/961efae). Public browser tests covered history, reload, the guide and study at five widths. The homepage, workspace, order study and navigation suites passed 59 automated accessibility scans. All 45 deployed files matched the local build.

The [updated walkthrough](https://youtu.be/JkhZpWntfMk) shows the landing page, Sentry issue and three trace views, approval, both patches and the [private team preview](docs/cloud-auth.md). A comment appeared live in the second owner tab. A viewer then signed in separately and could still see it after reload. The study uses the same 22 recorded attempts. [Chapters and verification](docs/v5/film/README.md)
