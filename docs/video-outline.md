# Decision Firewall · 100-second demo

[Watch the film](https://youtu.be/A-WxZ7Lu1vY) · [MP4](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4) · [English transcript with timings](v4/film/decision-firewall.srt) · [Recording notes](v4/film/README.md)

| Chapter | What the viewer can check |
| --- | --- |
| [00:00 · One order, two shipments](https://youtu.be/A-WxZ7Lu1vY?t=0) | Both patches silence the error. The customer still needs the original order to ship exactly once. |
| [00:10 · Lost confirmation](https://youtu.be/A-WxZ7Lu1vY?t=10) | The first shipment exists. The retry returns 500 and the Sentry SDK captures a duplicate order error. |
| [00:20 · Decision and approval](https://youtu.be/A-WxZ7Lu1vY?t=20) | Follow the Entire checkpoint to the earlier policy. A reviewer approves the checks. Local Convex stores version 1. |
| [00:40 · Quiet patch](https://youtu.be/A-WxZ7Lu1vY?t=40) | HTTP 200 and zero errors hide a second receipt and shipment. The patch fails two of three checks. |
| [00:50 · Correct fix](https://youtu.be/A-WxZ7Lu1vY?t=50) | The handler reuses the original receipt and keeps one shipment. The trace confirms reuse. |
| [01:00 · Paired study](https://youtu.be/A-WxZ7Lu1vY?t=60) | A separate experiment asks whether supplying the rule changes the repairs Mistral 5 Flash proposes on 11 synthetic tasks. |
| [01:10 · Bike usage](https://youtu.be/A-WxZ7Lu1vY?t=70) | Both edits agree on 22 minutes. Only one follows the nearest-block rounding decision. |
| [01:20 · Results and limits](https://youtu.be/A-WxZ7Lu1vY?t=80) | Compare the two groups separately. Recheck all 22 attempts, including one that produced no patch. The final frame invites viewers to try Guided review. |

Run `npm run verify -- docs/v4/film/evidence.json` to inspect the [order comparison](v4/film/evidence.json). Run `npm run audit:flash` to reproduce the [study results](../study/flash/README.md) offline. The study tested direct access to the decision on a small selected sample. The two checkout repairs in the first minute were authored examples.
