# Decision Firewall · Build Break Week 3

[Open the entry form](https://buildbreak.sh/submit) · [Readiness checklist](submission.md) · [Build log](../hackathon.md)

## Entry fields

| Form field | Value |
| --- | --- |
| App name | Decision Firewall |
| One-line summary | Two patches stop the same Sentry error. One ships twice. Decision Firewall checks each fix against a rule from Entire. Try the replay without an account. In private staging, reviewers sign in with WorkOS and share evidence through Convex. |
| Live URL | https://xuefeng-zhu.github.io/decision-firewall/ |
| Public GitHub repo | https://github.com/Xuefeng-Zhu/decision-firewall |
| App image | [One order, two shipments](v4/film/poster.png) · 1920 × 1080 PNG · 686,969 bytes |
| Demo video link | https://youtu.be/JkhZpWntfMk |
| Built with | Convex, WorkOS, Entire, Sentry |

The [narrated walkthrough](https://youtu.be/JkhZpWntfMk) runs 2 minutes 10 seconds. [Direct MP4](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4) · [English captions](v5/film/decision-firewall.srt) · [Chapters and verification](v5/film/README.md)

## Judge walkthrough

1. **Reproduce the incident.** Open [Guided review](https://xuefeng-zhu.github.io/decision-firewall/#guided). The first confirmation created a shipment, but the customer never got the response. A retry now throws a duplicate order error.
2. **Review the earlier decision.** Verify the [Entire checkpoint](provenance/README.md). A reviewer approves three tests for a retry with the same key. Return HTTP 200, reuse the original receipt and store exactly one shipment.
3. **Compare the two authored repairs.** Both silence the exception. The [quiet patch](https://youtu.be/JkhZpWntfMk?t=45) passes one check and creates a second shipment. The [correct fix](https://youtu.be/JkhZpWntfMk?t=55) passes all three, and the trace records receipt reuse. The reviewer chooses what to ship.
4. **See the team review.** The [private staging segment](https://youtu.be/JkhZpWntfMk?t=65) shows WorkOS Test SSO, a Convex-backed review and a comment visible to a second reviewer. An explicit zero-error check makes the team results 2/4 and 4/4. The [recorded Sentry issue and traces](https://youtu.be/JkhZpWntfMk?t=20) came from synthetic traffic in a development project.
5. **Inspect a separate experiment.** In [Memory study](https://xuefeng-zhu.github.io/decision-firewall/#study), select **Bike usage report**. Read the two diffs under **Patches**. Compare how each one rounds a 22-minute ride under **Checks**. Choose **Recheck 22 attempts** to replay the saved results.

The public walkthrough runs the handlers in the browser, checks [in-memory Sentry SDK traces](../hosted/observe.ts) and compares the result with a reference verified by Convex at build time. Approvals stay in the tab. Live team access requires a [separate private setup](cloud-auth.md). [Execution and storage details](pages.md)

The [workspace](https://xuefeng-zhu.github.io/decision-firewall/) also accepts independent test results. After a guided replay, choose **Open in Reviews**, review its suggested rules, and compare the same three observations. This creates a separate record in browser storage. [Run the checks in CI](check-review.md).

## What the study measured

We gave Mistral 5 Flash each of 11 selected synthetic tasks twice. One prompt in each pair included the earlier rule. Without it, 2 of 8 route configurations and 0 of 3 two-file edits passed all checks. With it, 8 of 8 and 3 of 3 passed. A denied read produced no patch and counted as a failure. The order retry passed in both conditions. These small groups test the effect of supplying the rule directly. They cannot establish retrieval quality or a general repair rate.

[Method and uncertainty](../study/flash/README.md) · [All attempts](../study/flash/run/report.json) · [Order evidence](v4/film/evidence.json) · [Credits](../README.md#related-work)

## Social draft

> Both patches stopped the alert. One shipped the order twice. Try Decision Firewall and see which repair preserves the original receipt. Built for Build Break with Convex, WorkOS, Entire and Sentry. https://xuefeng-zhu.github.io/decision-firewall/

Attach the [finished demo](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4) and tag the official Convex, WorkOS, Entire and Sentry accounts on the chosen platform. This is a draft.
