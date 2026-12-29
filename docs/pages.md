# Browser demo

[Start a review](https://xuefeng-zhu.github.io/decision-firewall/) · [Open the 22 attempts](https://xuefeng-zhu.github.io/decision-firewall/#study) · [Play the 1:50 walkthrough](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4)

Select **Guided review**, inspect the verified Entire checkpoint and approve the checks with a synthetic alias. Replay both patches. Look for the second shipment on the quiet patch. Inspect the correct fix and compare it to the **Convex reference** below the replay.

## Where the evidence comes from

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

Use synthetic data only. Reviews survive refresh within the tab. Close it to end the review, subject to browser session restore. Exports remain wherever you save them. The app sends no aliases, notes, orders or traces to a backend. GitHub Pages serves static files and receives normal web requests. No hosted Sentry ingestion or model calls occur. The two-file lab rechecks a [matrix of 27 Git executions](v3/repair-matrix.json). The browser runs no uploaded source code.

## Rebuild and test

Install the [local prerequisites](convex.md) and Chrome. From the repository root run

```sh
npm ci --no-audit --no-fund --ignore-scripts
npm run test:pages
npm run build:pages
npx --no-install vite preview --mode pages --host 127.0.0.1 --port 4408 --strictPort
```

With the preview running, open another terminal in this repository.

```sh
npm run test:pages:browser -- http://127.0.0.1:4408/decision-firewall/
```

The build verifies the studies and the exhaustive Git matrix, writes temporary inputs under `hosted/generated/`, then produces `dist-pages/`. Only that output belongs on the `gh-pages` branch. It includes third-party notices, a captioned MP4 and an SRT file. The local server, database files, CLI logs and private session files stay off the site. To take the demo offline, unpublish the site in the repository's Pages settings.
