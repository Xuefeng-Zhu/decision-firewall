# Decision Firewall · Build Break Week 3

[Open the entry form](https://buildbreak.sh/submit) · [Readiness checklist](submission.md) · [Build log](../hackathon.md)

## Entry fields

| Form field | Value |
| --- | --- |
| App name | Decision Firewall |
| One-line summary | Two fixes stop the same Sentry error. Both return HTTP 200. One ships the order twice. Decision Firewall turns an Entire decision into three checks. Compare the Convex replay with two real GitHub Actions runs on a synthetic order. No login needed. |
| Live URL | https://xuefeng-zhu.github.io/decision-firewall/ |
| Public GitHub repo | https://github.com/Xuefeng-Zhu/decision-firewall |
| App image | [One order, two shipments](../public/demo-cover.png) · 1920 × 1080 PNG · 1,013,922 bytes |
| Demo video link | https://youtu.be/HwnNiOMcHgY |
| Built with | Convex, WorkOS, Entire, Sentry |

[Watch the 85-second demo](https://youtu.be/HwnNiOMcHgY) · [Direct MP4](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4) · [English captions](v7/demo.srt) · [Chapters and checksums](video-outline.md)

## Judge walkthrough

1. Open the [order comparison](https://xuefeng-zhu.github.io/decision-firewall/#example). A customer retries after losing a confirmation. Both patches return HTTP 200. The first creates a second shipment.
2. Expand **Trace and code**. Compare the saved Sentry SDK spans and the two handler diffs. The [hosted Sentry test](sentry.md#verified-hosted-replay) used a separate synthetic replay in a development project.
3. Open [View rule](https://xuefeng-zhu.github.io/decision-firewall/#example/rules). Check the [Entire decision](provenance/README.md) and the [local Convex approval](v4/film/evidence.json). The rule requires HTTP 200, the original receipt and one shipment.
4. Follow the GitHub Actions links on [PR #1](https://github.com/Xuefeng-Zhu/decision-firewall/pull/1). The [quiet patch](https://youtu.be/HwnNiOMcHgY?t=55) passed 1/3. The [correct fix](https://youtu.be/HwnNiOMcHgY?t=65) passed 3/3. The CI policy uses a separate synthetic reviewer approval. The [runner](v6/README.md) checks SQLite rows independently.

The public site rechecks saved evidence without a login. [Guided review](https://xuefeng-zhu.github.io/decision-firewall/#guided) runs an additional in-browser replay. [Review another repository locally](pull-requests.md) using JSON checks or the reviewed order handlers. WorkOS sign-in and team sync run only in [private staging](cloud-auth.md). The [previous walkthrough](v5/film/README.md) shows that flow.

## What the study measured

We gave Mistral 5 Flash each of 11 selected synthetic tasks twice. One prompt in each pair included the earlier rule. Without it, 2 of 8 route configurations and 0 of 3 two-file edits passed all checks. With it, 8 of 8 and 3 of 3 passed. A denied read produced no patch and counted as a failure. The order retry passed in both conditions. These small groups test the effect of supplying the rule directly. They cannot establish retrieval quality or a general repair rate.

[Method and uncertainty](../study/flash/README.md) · [All attempts](../study/flash/run/report.json) · [Order evidence](v4/film/evidence.json) · [Credits](../README.md#related-work)

## Social draft

> Both patches stopped the alert. One shipped the order twice. Try Decision Firewall and see which repair preserves the original receipt. Built for Build Break with Convex, WorkOS, Entire and Sentry. https://xuefeng-zhu.github.io/decision-firewall/

Attach the [finished demo](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4) and tag the official Convex, WorkOS, Entire and Sentry accounts on the chosen platform. This is a draft.
