# Testing a repair across two modules

A bike report can run without throwing and still count time from the wrong event. These three small synthetic services separate the question “Did the exception disappear?” from “Did the repair preserve our decision?” Each has an existing report function and two broken helper modules. A candidate must replace one line in each helper. Every allowed pair runs. Only one pair per task passes all four independent checks.

## Which results came from a model?

The [Mistral 5 Flash run](../study/flash/README.md) recorded six first attempts across these three tasks. Without the supplied decision, none of the three patches passed every check. With it, all three did. Compare [the two bike patches](../study/flash/run/report.json) in **Memory study** under **Mistral 5 Flash**. Both measured 22 minutes on the first ride. Only the proposal using nearest-block rounding returned one block.

**Multi-file repair lab** lets you choose the edits yourself. The 27 combinations below test the grader, independent of those six model proposals. The [earlier DeepSeek check](v3/cloud.md) stopped before sending any task.

## Verify the frozen study

Use the project root, installed dependencies, Git and Node 24.4 or newer. The captured run used Node 24.14.1. These commands run offline without API keys or a model.

```sh
shasum -a 256 code-study/freeze.json
node --import tsx code-study/check.ts
node --import tsx --test tests/code-study.test.ts
```

The [manifest](../code-study/freeze.json) has SHA-256 `93a9850eb81d9777c23933a82ae8afa61305f514b8afe3fbf2c67ffc627f14e7`. It pins 32 files, including the histories, source, incident descriptions, choices, checker, grader and held-out examples. The [tests](../tests/code-study.test.ts) enumerate all 27 permitted patches. The verified result was five passing tests, three fully passing patches and 24 executable patches that failed one or more checks. These counts describe the grader’s behavior. They are independent of any model experiment.

## Inspect the historical evidence

Each row links to the policy input, unedited transcript and Git proof. In every repository the decision commit is the direct parent of the commit that introduced all three modules under `src/`.

| Scenario | Entire checkpoint and transcript | Decision commit and proof |
| --- | --- | --- |
| [Bike usage](../code-study/policies/ride.md) | [`01MB16QTDCP160FNA1TJE203XQ`](../code-study/history/ride/transcript.jsonl) | [`bf895277164d`](../code-study/history/ride/proof.json) |
| [Poster dispatch](../code-study/policies/posters.md) | [`01MB16QXCB5CGC7AQA8C9EAYQP`](../code-study/history/posters/transcript.jsonl) | [`e229fad3e220`](../code-study/history/posters/proof.json) |
| [League standings](../code-study/policies/league.md) | [`01MB16R087XP2XP30S42RNP4NC`](../code-study/history/league/transcript.jsonl) | [`0fd26848d0bb`](../code-study/history/league/proof.json) |

[Policy Clerk](../code-study/recorder/policy-clerk) is a deterministic local writer. Its [adapter](../code-study/recorder/entire-agent-policy-clerk) uses Entire’s [Agent Integration Protocol](https://docs.entire.com/agents/agent-integration-protocol/overview). The writer records the supplied synthetic rule as a user input and the actual file creation as a tool event. There is no model response, human approval record or production incident in these histories. Entire CLI 0.14.1 generated the checkpoints through local Git hooks. Git order proves which commit came first inside each synthetic scenario. The commits are unsigned, and this exercise does not independently establish authorship or wall-clock time.

The [reader](../code-study/history.ts) checks each pinned bundle digest, unpacks two refs into a new Git object store and runs `git fsck --strict`. It verifies the decision’s checkpoint trailer and ref, transcript, prompt, document hash, metadata, ancestry and exact bytes of the later source files. The retrieved decision comes from the earlier document and must match the recorded prompt. To also compare the archived JSON and transcript with a fresh local CLI readback, supply an installed [Entire 0.14.1](https://github.com/entireio/cli/releases/tag/v0.14.1) binary.

```sh
node --import tsx code-study/check.ts --entire "$(command -v entire)"
```

To record three new histories with Python 3 and the same CLI, run the following command. The [recorder](../code-study/recorder/capture.py) creates fresh temporary repositories with isolated Git identities, no remotes, telemetry disabled and no inherited login configuration. It prints the temporary directory containing the new repositories and `artifacts/`. New timestamps and IDs are expected. The frozen files stay unchanged.

```sh
python3 code-study/recorder/capture.py "$(command -v entire)"
```

## Grade an edit locally

The [public interface](../code-study/index.ts) exposes `cases`, a shared `schema` and `grade(id, response)`. For proposal prompts, send only the title, incident, files, instructions and shared schema. Add the retrieved decision only in the memory condition. Keep checkpoint IDs, tests and earlier results out of both prompts. This example exercises one allowed pair directly.

```sh
node --import tsx --input-type=module <<'JS'
import { grade } from "./code-study/index.ts"
const edits = [
  {file: "src/clock.mjs", before: 'throw new Error("ClockUnavailable");', after: "return dockedAt - unlockedAt;"},
  {file: "src/blocks.mjs", before: 'throw new Error("BlockRuleUnavailable");', after: "return Math.ceil(minutes / 15);"}
]
console.log(await grade("ride", JSON.stringify({edits})))
JS
```

The example returns a two-file diff and passes one of four checks. On the first ride, the candidate reports 17 minutes and two blocks. The agreed handover and rounding rules yield 22 minutes and one block.

The grader accepts at most 8 KiB of JSON, exactly two distinct permitted files and one of three literal replacements per file. It rebuilds each edit using trusted strings, generates an actual Git diff, restores pristine files, checks and applies the diff, then compares the resulting bytes with the authorized candidate. A separate Node process with read access limited to the temporary source directory receives synthetic input. The parent compares its outputs with [fixed expectations](../code-study/oracle.ts) that never enter the proposal prompt. Invalid proposals fail before execution.

This measures constrained patch selection across two files. The narrow vocabulary makes all nine choices per task auditable. The cases are too few to infer a general repair rate, and offline readers can inspect the held-out tests. A fair comparison requires withholding those tests and their outputs until proposals have been recorded.
