# Decision Firewall release draft

The public demo runs in the browser. Contest submission and social sharing remain pending.

## Entry copy

**Title** Decision Firewall

**Public demo** [Decision Firewall](https://xuefeng-zhu.github.io/decision-firewall/) · [Repository](https://github.com/Xuefeng-Zhu/decision-firewall)

**Short description** Replay a checkout error against a business rule from Entire. Compare fresh Sentry traces and shipment rows with a verified Convex reference.

**Summary**

> Two patches make the same checkout error disappear. One ships the order twice.
>
> Decision Firewall connects a real Entire checkpoint to a handler written later in a synthetic shop. A reviewer approves the retry rule. Local Convex keeps that version and the replay evidence. The public demo compares a fresh browser run with the published Convex export. Both authored patches return HTTP 200 with zero Sentry exceptions. Independent checks catch the second shipment. Only one patch returns the original receipt, leaves a single shipment and records receipt reuse in the trace.
>
> We also tested whether supplying the earlier decision helped Mistral 5 Flash on 11 synthetic tasks. Without the rule, 2 of 8 route configurations and 0 of 3 two-file edits passed every check. With the rule, 8 of 8 and 3 of 3 passed. One denied read produced no patch and counted as a failure. The order retry passed both ways. Inspect the prompts, outputs and tests for every pair offline. These small, selected groups cannot establish a general success rate.

**Demo** [Watch the walkthrough](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4) · [Jump to the Mistral study](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4#t=62) · [Captions](v4/film/decision-firewall.srt) · [Recording notes](v4/film/README.md) · [Replay evidence](v4/film/evidence.json) · [Study screenshot](v4/screenshots/study.png)

**Evidence** [Entire history](provenance/README.md) · [Git proposals](proposals.md) · [Sentry SDK capture](sentry.md) · [Convex ledger](../convex/ledger.ts) · [Mistral method](../study/flash/README.md) · [All attempts](../study/flash/run/report.json) · [Verification](v4/verification.md)

**How to judge it** Open **Guided review** and inspect the second shipment. Then open **Memory study** and select **Bike usage report**. Compare the two rounding rules under **Patches** and inspect the 22-minute test under **Checks**. Choose **Recheck 22 attempts** to reproduce the results without model access.

**Earlier results** The [v2 Qwen study](experiment.md) used different settings. The [v3 DeepSeek preflight](v3/cloud.md) stopped before any scored attempt. Neither contributes to the Mistral counts.

## Social draft

> The alert stopped. The order shipped twice. Decision Firewall checks a repair against the original business decision, then shows you the receipt, the trace and the shipment rows. You can also inspect 22 Mistral 5 Flash attempts to see when supplying the rule changed the outcome.

Add reviewed links and verify the Convex, Entire and Sentry mentions before sharing. Retain the [related-work credits](../README.md#related-work).

## Before entering

Check [entry availability and eligibility](submission.md). The [browser demo](pages.md) uses the verified local Convex export and stores new reviews within the tab. The [recorded walkthrough](v4/film/README.md) shows the local Node and Convex workflow. Keep both modes clear in any public description. Submission and social posting are separate decisions.
