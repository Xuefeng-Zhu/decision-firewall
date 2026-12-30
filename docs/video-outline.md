# Decision Firewall · One order, two shipments

[Watch on YouTube](https://youtu.be/HwnNiOMcHgY) · [MP4](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4) · [English captions](v7/demo.srt) · [Cover](../public/demo-cover.png) · [Previous edition](v5/film/README.md)

The 85-second film follows one synthetic order. The recorded product views and illustrated shipping receipts show what happened to that order at two revisions of a real public pull request.

| Chapter | Evidence |
| --- | --- |
| [00:00 · One order, two shipments](https://youtu.be/HwnNiOMcHgY?t=0) | Start at [the order comparison](https://xuefeng-zhu.github.io/decision-firewall/#example). A customer retries a confirmed order after the response is lost. |
| [00:15 · Sentry](https://youtu.be/HwnNiOMcHgY?t=15) | The original retry returns HTTP 500. The [separate recorded ingestion](sentry.md#verified-hosted-replay) includes one synthetic error and three transactions from a development project. |
| [00:30 · Entire and Convex](https://youtu.be/HwnNiOMcHgY?t=30) | The [decision](provenance/README.md) requires one shipment and the original receipt. Local Convex preserved the [reviewed version and replay](v4/film/evidence.json). |
| [00:50 · The quiet patch](https://youtu.be/HwnNiOMcHgY?t=50) | The [fixture policy](pull-requests.md#approved-fixture-runs) has its own demo approval. The [first job](https://github.com/Xuefeng-Zhu/decision-firewall/actions/runs/52648942011/job/162929130780) sees HTTP 200 and two shipments. Only one check passes. |
| [01:05 · The correct fix](https://youtu.be/HwnNiOMcHgY?t=65) | The [next job](https://github.com/Xuefeng-Zhu/decision-firewall/actions/runs/52649116972/job/162929732642) finds the original receipt and one shipment. All three checks pass. The reviewer decides what to merge. |

## Verify the film

The master has 2,550 frames at 1920 × 1080 and 30 fps with stereo AAC. Its 22 English captions are visible in the picture. The web player also provides an optional subtitles track. The repository includes the exact MP4 and SRT used in both builds.

| File | SHA-256 |
| --- | --- |
| [MP4](v7/demo.mp4) | `f7ae3266e28519289d2d4634171635e2c20dd69d6e24d8eb1f5ba4408c6f5de0` |
| [SRT](v7/demo.srt) | `e097c87edca8b6608ce11ca637664148ee6aaac53c275428eb0a71a1e84ca022` |
| [Cover](../public/demo-cover.png) | `392f8ff862f61d91789363f1ac5a5d1ba538e1008190299f9785131293120a89` |

Run `npm run build` and `npm run test:example` after [setup](../README.md#run-locally). The [recording tests](../tests/recording.test.ts) compare both GitHub logs with fresh local handler executions. The [saved results](v6/README.md) distinguish the approval used by the CI runner from the earlier Convex record.
