# Mistral 5 Flash paired repair study

On December 29, 2026, Mistral 5 Flash attempted each of 11 synthetic incidents twice. One prompt included the recorded decision. The other left the decision field empty with a `(none)` marker. Each task passed only if every held-out business check passed.

| Panel | Without decision | With decision | Gains / losses | Exact paired p |
| --- | ---: | ---: | ---: | ---: |
| Route configuration | 2/8 | 8/8 | 6 / 0 | 0.03125 |
| Two-file repairs | 0/3 | 3/3 | 3 / 0 | 0.25 |

All 22 first attempts count. In [call 5](run/call-05.json), Vibe blocked a request to read the synthetic return route. The one-turn limit left no patch, so the attempt failed. The other 21 outputs were valid JSON. Fence removal changed no result. A post-hoc comparison restricted to route pairs with two valid patches gives 2/7 versus 7/7 and p = 0.0625.

## Replay offline

Use Node 24.14.1 and Git from the project root. No package installation, account, key or inference is needed.

```sh
node study/flash/verify.mjs
node --test study/flash/grade.test.mjs
```

The [verifier](verify.mjs) pins the [manifest](manifest.json), checks all 25 archived files and compares every prompt with the [frozen plan](../../cloud/snapshot/plan.json). It verifies four local Entire histories, the remaining supplied rules, model and controls, session identities, response hashes and completion states. The first four records predate the denial field. The [grader](grade.mjs) replays the original [route checks](../../experiments/score.ts) and [restricted two-module edits](../../code-study/index.ts) in disposable workspaces, then compares the recomputed [report](run/report.json) byte for byte. This reproduces 21 diffs and 65 check results.

## Method and limits

- The [protocol](run/protocol.json) reused only the 22 ordered system and user message pairs. The comparison alternated arm order within each panel. The [controls](run/controls.json) record Vibe 3.2.9, requested alias `mistral-5-flash`, resolved model `mistral-5-0-flash`, temperature 1, thinking off and one turn per fresh session. Vibe added instructions and tool descriptions. No tool executed. No response schema or random seed was forced.
- The [shipping decision](../../docs/provenance/README.md) and [three module decisions](../../docs/code-study.md) have synthetic Git histories with real Entire checkpoints. The other seven route rules are [authored examples](../../experiments/decisions/). The model received decision text directly. Retrieval accuracy and unrestricted coding ability remain unmeasured.
- Each panel uses an unadjusted two-sided sign test on task pairs with different outcomes. The reported 95% interval is for the share of gains among those pairs. These small, deliberately selected tasks each had a single sample per condition. Some prompts omit policy values that are hard to infer. Results describe this run only.
- The manifest detects changes to the archived evidence. Model identity, added instructions and completion states rely on captured CLI metadata. The archive contains no provider authentication, raw session logs or live invocation code. A fresh model run may give different results.
