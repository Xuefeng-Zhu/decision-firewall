# DeepSeek V4.1 Flash 1214 experiment status

**No model comparison took place on the cloud provider.** OpenCode’s [official free listing](https://opencode.ai/docs/zen/) and [public catalog](https://opencode.ai/zen/v1/models) identified `opencode/deepseek-v4.1-flash-free` as `deepseek/deepseek-v4.1-flash-1214`. The [captured model entry](../../cloud/preflight/catalog.json) listed zero input, cache-read and output prices at 2026-12-29 15:31:59 UTC. An arithmetic request through the official OpenCode 2.6.7 client one second later returned HTTP 429, `FreeUsageLimitError`. Availability on a price list does not guarantee free capacity. [Neon’s catalog](https://neon.com/models.json) listed the 1214 Fast route at nonzero rates. No fallback was used.

| Evidence | Observed |
| --- | --- |
| Availability check | [Exact JSON body](../../cloud/preflight/request.json), [raw response body](../../cloud/preflight/response.sse) and [timings, status and client error](../../cloud/preflight/meta.json) |
| Original routes | 8 pairs planned, 16 requests unsent, 0 complete pairs |
| Two-module incidents | 3 pairs planned, 6 requests unsent, 0 complete pairs |
| Provider usage | No completion, generated patch, token count or billable usage returned. No account or payment credential supplied. No spend observed. No billing dashboard checked |
| Result | No cloud pass rate, effect size or inferential statistic. The preflight failure is excluded from scoring |
| Offline fallback | Regrade [the unchanged v2 records](../experiment.md) only. The manual [repair matrix](repair-matrix.json) contains deterministic verifier runs. Neither is DeepSeek output |

## What is frozen

The [22-call plan](../../cloud/snapshot/plan.json) was assembled after the unscored availability check and before any trial. Its digest is `78297cab006e6a1c02f1a1732bcb69101702377cd5dc654f5618d542af99634a`. The [status report](../../cloud/snapshot/report.json) enumerates every unsent arm. The clock and hashes are local evidence, not independent attestations.

- The first panel copies every message, task, arm order and output schema from the earlier frozen plan. The OpenCode transport wraps the unchanged schema in the provider’s JSON-schema field. The second panel uses the [three new Entire histories](../code-study.md). Its separate schema asks for two literal line replacements. Only a fixed vocabulary of trusted statements can enter the executable.
- Within a pair only the recorded-decision text changes. Prompt length can differ. The provider, revision, temperature 0, requested seed 1042, disabled thinking, 4,096 completion-token ceiling, streaming and 100-second process deadline are shared. No tools, grading feedback, follow-up attempts or paid route. The token ceiling differs from v2. Provider support for all generation parameters could not be demonstrated with a successful completion.
- Each [official client invocation](../../cloud/client.mjs) uses an empty working directory and isolated configuration. The [session observer](../../cloud/observer.js) checks the endpoint and exact request body against the plan and prevents follow-up calls. It excludes automatic model and workstation context. The recorded body is the original decompressed JSON. The response is the original application body, including streaming chunks if received. Request headers and credentials are excluded.
- Only synthetic messages and the response schema reach the provider. Test cases, decision identifiers, commit history and private project files are excluded. The model receives the supplied rationale in the memory condition. This would test the effect of supplying that context, not retrieval quality. The public oracles run after collection.
- A missing price, model mismatch, failed request, incomplete stream or unavailable usage stops collection. The raw record is retained. A pair with missing provider evidence is excluded from both denominators. An invalid patch or a model that exhausts its budget counts as a failed attempt in a complete pair. Both panels are reported separately. A future small panel would support descriptive comparisons only.

## Verify the unavailable run offline

```sh
npm run audit:cloud
npm run audit:study
npm run verify:cases
npm run verify:matrix
```

The first command checks the retained catalog entry, timestamps, request and provider response against the report. It reconstructs all planned calls and validates the frozen source and oracle hashes. No command in this block runs a model.

## Optional future cloud trial

Run only after the free limit has reset, with permission for synthetic inference. Use the same installed OpenCode 2.6.7 client, Git, curl and Node 24.4 or newer. Pick a fresh label. The runner rechecks pricing before every inference, refuses to overwrite a trial and stops if the arithmetic preflight fails. Never use a new identity to evade a usage limit.

```sh
npm run study:cloud -- trial-01 --allow-free-synthetic
npm run audit:cloud -- trial-01
```

The first command can send one preflight and up to 22 synthetic requests. The second regrades saved outputs offline. Files stay under `.local/cloud/trial-01/`. Repetition never replaces the captured project report or updates the UI automatically. The live successful-response path remains unverified. The offline parser was tested with synthetic stream fragments.
