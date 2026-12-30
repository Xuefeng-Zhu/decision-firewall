# Decision Firewall

**Turn team decisions into pull request checks.** Both patches stop a Sentry error and return HTTP 200. One ships the order twice.

[**Review the order**](https://xuefeng-zhu.github.io/decision-firewall/#example) · [Watch on YouTube · 1:25](https://youtu.be/HwnNiOMcHgY) · [English subtitles](docs/v7/demo.srt) · [Build Break log](hackathon.md)

[![One order, two shipments. Watch the 85-second Decision Firewall demo.](public/demo-cover.png)](https://youtu.be/HwnNiOMcHgY)

Open **Trace and code** to see why the error stopped. Choose **View rule** to check what a retry must preserve. The [website](https://xuefeng-zhu.github.io/decision-firewall/) rechecks recorded evidence for a synthetic order in your browser. No login or keys required.

| Retry with the same key | HTTP | Receipt | Shipments | GitHub Actions · rule v1 |
| --- | --- | --- | ---: | ---: |
| Quiet patch | 200 | New | 2 | [1/3 passed](https://github.com/Xuefeng-Zhu/decision-firewall/actions/runs/52648942011/job/162929130780) |
| Correct fix | 200 | Original | 1 | [3/3 passed](https://github.com/Xuefeng-Zhu/decision-firewall/actions/runs/52649116972/job/162929732642) |

[PR #1](https://github.com/Xuefeng-Zhu/decision-firewall/pull/1) ran both handlers against the same [approved demo policy](docs/pull-requests.md#approved-fixture-runs) on an isolated public branch. [Inspect the job evidence](docs/v6/README.md).

[Trace the rule](https://xuefeng-zhu.github.io/decision-firewall/#example/rules) to an [Entire checkpoint](docs/provenance/README.md). The [Convex export](docs/v4/film/evidence.json) records the demo approval and [local Sentry traces](docs/sentry.md#offline-replay). The [hosted Sentry test](docs/sentry.md#verified-hosted-replay) ran separately.

## Run locally

Use Node 24.14 or later in the 24.x series, npm and Git.

```sh
git clone https://github.com/Xuefeng-Zhu/decision-firewall.git
cd decision-firewall
npm ci --no-audit --no-fund --ignore-scripts
npm run firewall
```

Open [Decision Firewall](http://127.0.0.1:4318/). The [order example](http://127.0.0.1:4318/#example) works offline after setup.

## Review a public repository

[Connect GitHub](http://127.0.0.1:4318/#github/connect) to scan commits and decision files. In [Rules](http://127.0.0.1:4318/#github/rules), verify the source and approve the exact checks. [Reviews](http://127.0.0.1:4318/#github/pulls) compares expected and observed values by PR revision. Approvals stay in local SQLite. To [add a GitHub Actions check](docs/pull-requests.md#install-checks-on-github), review and apply the generated patch.

The public site has no repository backend. Other repositories can check JSON configuration fields. Runtime replay supports only three reviewed order handlers.

## Related work

[Demo chapters and checksums](docs/video-outline.md) · [Earlier workspace, video and studies](docs/earlier-workspace.md) · [Credits](docs/earlier-workspace.md#related-work) · [Setup and verification](docs/pull-requests.md)
