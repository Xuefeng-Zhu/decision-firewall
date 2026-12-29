# Archived v2 study with Qwen2.5 0.5B

Open **Saved model study** in [Memory study](http://127.0.0.1:4318/#study) to inspect these responses. The default tab shows a [separate Mistral 5 Flash run](../study/flash/README.md). Mistral reused the ordered task messages and checks, with different generation settings and a second group of two-file edits. Compare the two conditions within each run. These experiments do not rank the models.

On eight synthetic incidents, one small local model produced a fully passing patch for **3/8 with a decision** and **0/8 without one**. Five pairs failed both ways. The order retry is one of those failures. Even given the actual checkpoint rule, the model issued a new receipt. The independent verifier matters in both conditions.

These were 16 first-attempt model generations, one per incident and condition. They changed JSON service configurations. The manually authored repair demonstration and this experiment are separate workloads.

| Incident | No memory | With memory | What the decision changed |
| --- | ---: | ---: | --- |
| Order retry | 2/3 | 2/3 | Both proposals returned 200 and preserved one shipment, but replaced the receipt. |
| Pass renewal | 0/2 | 1/2 | Recovered 28 days, still counted from purchase. |
| Return window | 2/3 | 3/3 | Switched to delivery and the 21-day window. |
| Waitlist release | 1/3 | 2/3 | Recovered the six-hour hold, selected the wrong person. |
| Digest recovery | 1/3 | 1/3 | Sent one issue, still chose the oldest. |
| Stock refill | 0/3 | 3/3 | Used the five-unit trigger and 24-unit target. |
| Booking collision | 1/2 | 1/2 | Both responses returned 409 and displaced the existing occupant. |
| Dispatch cutoff | 1/3 | 3/3 | Recovered the inclusive 14:00 UTC deadline. |
| **Checks passed** | **8/22** | **16/22** | A task passes only when every check passes. |

## How to interpret the gap

The observed full-task difference was +37.5 percentage points. Three incidents changed from fail to pass, zero changed from pass to fail, and five failed in both arms. **Only three pairs were discordant.** An exact two-sided paired sign test gives p = 0.25 under equally likely independent directions for those three pairs. The 22 checks are correlated within tasks. Counting them as independent trials would overstate the evidence.

This is a small, deliberately selected panel with one model and one seed. The result cannot establish a general advantage. Several policies contain numbers the model would otherwise have to guess. Each decision was supplied directly by task ID. The experiment measures the value of providing that context under these conditions. It does not measure retrieval quality, an autonomous agent, unconstrained programming, or performance on production incidents.

## What changed between arms

- The same local Qwen2.5-0.5B-Instruct Q8_0 model ran both arms with greedy temperature 0, seed 1042, 130 output tokens, a 60-second timeout, no tools, no repair attempts and no grading feedback. The runner alternated which arm went first. Every response completed normally. The server reported zero cached prompt tokens throughout.
- Each pair used the same incident text, original JSON file, allowed fields and response schema. Only the final recorded-decision slot changed from `(none)` to the corresponding rationale. Input length therefore changed. Total input/output tokens were 1,271/165 without memory and 1,503/155 with it.
- The order rationale comes from the [Entire checkpoint projection](provenance/decision.json) for the disposable shop. The other seven decisions are [authored synthetic records](../experiments/decisions/). All eight are separate from the [original route files](../experiments/routes/). The order task is a configuration-based analogue of the shop incident.
- The model generated all fields of a constrained merge patch, with 12–64 valid combinations per route. The evaluator validated types and allowed values, applied the patch to a separate copy and executed a [deterministic handler](../experiments/runtime.ts). The [held-out cases](../experiments/oracle.ts) check response values and side effects. Invalid or incomplete proposals fail and stay in the denominator. There was exactly one fully passing configuration for each route under these checks.
- The runner saved the [plan](../experiments/measured/plan.json) before the first inference, including source hashes, constraints, order and exact request bodies. Only each request object reached the model. The scoring module loaded after all first responses were saved. The hidden cases are public for audit and were never placed in the prompts. Local files and hashes are inspectable records, not a signed or independently timestamped preregistration.

## Audit offline

From the project root with dependencies installed, use Node 24 and Git. No model or network is required.

```sh
node --import tsx experiments/audit.ts
node --import tsx --test tests/experiment.test.ts
```

The audit reconstructs the requests, checks the first-attempt files, regenerates each patch and replays every case. Tests also apply each saved diff with `git apply --no-index` in a disposable directory and compare the resulting files with the returned model JSON. The [raw reply bodies](../experiments/measured/raw/), [unified diffs](../experiments/measured/patches/), [patched routes](../experiments/measured/routes/), [expected and observed case values](../experiments/measured/results.json) and [summary used by the UI](../experiments/summary.json) are included. Checkpoint authenticity should be reviewed separately using the provenance verifier.

## Optional local replication

Use an already installed [llama.cpp build 13718](https://github.com/ggml-org/llama.cpp/commit/5595b906d) and the [public Qwen Q8_0 file](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/blob/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q8_0.gguf). The weights are excluded. Set `QWEN_GGUF` to the local path. Confirm SHA-256 `ca59ca7f13d0e15a8cfa77bd17e65d24f6844b554a7b6c12e07a5f89ff76844e` before running.

```sh
shasum -a 256 "$QWEN_GGUF"
llama-server -m "$QWEN_GGUF" --alias qwen2.5-0.5b-instruct \
  --host 127.0.0.1 --port 4898 -c 8192 -np 1 --no-webui --no-warmup --offline
```

In a second terminal, choose a new directory name for each replication.

```sh
node --import tsx experiments/run.ts replication-01
node --import tsx experiments/audit.ts replication-01
```

The runner contacts only the fixed loopback URL, rejects redirects and requires the expected model alias. Audit checks the runtime fingerprint. There is no remote fallback. A different numerical runtime may change outputs. Existing run directories are never overwritten, and a replication will not change the reported UI summary.
