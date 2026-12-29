# Check a repair in CI

Use the same [rule evaluator](../shared/assessment.ts) in the browser and in a terminal. Give it a reviewed policy and one JSON observation per candidate. It checks recorded outcomes offline. Your test harness is responsible for running each candidate against an equivalent starting state and collecting trustworthy evidence.

## Try the credit reservation example

Install the [project prerequisites](../README.md#run-locally) and npm dependencies once. These commands run at the repository root without service credentials, a database or network access.

```sh
node --import tsx scripts/check-review.ts fixtures/review-policy.json fixtures/review-fixed.json
```

The command exits with code 0. The [policy](../fixtures/review-policy.json) requires a retry to return 200, keep the original reservation ID, leave one hold and reserve exactly 30 credits. Four checks pass for the [fixed candidate](../fixtures/review-fixed.json).

```sh
node --import tsx scripts/check-review.ts fixtures/review-policy.json \
  fixtures/review-quiet.json fixtures/review-fixed.json
```

The comparison exits with code 1. The [quiet candidate](../fixtures/review-quiet.json) returns 200, but it issues a new reservation and places a second hold.

| Field | Expected | Quiet | Fixed |
| --- | --- | --- | --- |
| `retry.status` | 200 | 200 | 200 |
| `retry.reservationId` | Same as `original.reservationId` | hold-02 | hold-01 |
| `holds` | 1 item | 2 | 1 |
| `credits.held` | 30 | 60 | 30 |

## Bring a CI run back to the browser

1. In the [workspace](https://xuefeng-zhu.github.io/decision-firewall/#reviews), open a review with an approved contract. Select **Export review** and save the file as `exported-review.json`.
2. Collect sanitized observations for the current service and the proposed repair in `current.json` and `proposed.json`. Use a separate output filename. Shell redirection overwrites its target before the command starts.

```sh
node --import tsx scripts/check-review.ts --review exported-review.json \
  current.json proposed.json > checked-review.json
```

3. In the original review, select **Import run** and choose `checked-review.json`. Inspect the candidate verdicts and select **Append run**. The workspace rechecks the evidence and accepts exactly one new run on the matching history. If another run or approval has landed, export the current review and rerun the command.

The CLI verifies the existing review and evaluates all new evidence against its latest approved contract. It never approves a policy or changes a prior run. Supply one to six evidence files. Their filenames, including extensions, become candidate labels and must be distinct ignoring case, each 1 to 80 characters long. The full review, including all evidence, must fit within 5 MiB. Keep the export private.

The new run alone determines the exit code. Standard error carries a summary. Standard output contains the complete, rechecked review as compact JSON for all three valid outcomes. Exit 0 means every candidate passed. Exit 1 means at least one failed, including a failing baseline paired with a successful repair. Exit 2 means evidence is incomplete or the input is invalid. Invalid input produces no standard output, so skip importing an empty file.

## Use your own policy

1. Review a business requirement independently of the patch. Write a policy like the example or export the policy JSON from the [workspace](https://xuefeng-zhu.github.io/decision-firewall/#reviews). Keep the policy in version control and record who reviewed the rule. Use a direct policy object as the first file.
2. In an isolated test, capture one sanitized observation as a JSON object. Include the original and retried values when testing identity. Keep credentials, personal data and customer records out of the files.
3. Run the command below for a candidate. Archive the resulting JSON and the exact policy revision with the test run. Limit access because matched fields can appear in the report.

```sh
node --import tsx scripts/check-review.ts approved-policy.json candidate.json > assessment.json
```

The process exits nonzero on every outcome except a complete pass. In CI, preserve its exit status and use a separate artifact upload step if a failed job must still publish diagnostics.

### Policy format

The top-level object requires `name`, `service`, `reviewer`, `rationale` and `rules`. The optional `source` string can identify a decision record or commit. Name, service and reviewer have a 120-character limit each. Rationale allows 2,000 characters and source allows 500. Unknown properties are rejected.

Provide 1 to 24 rules. Each has a `path`, `op` and string `value`. Paths use dots to descend into JSON and zero-based indexes for arrays, for example `holds.0.id`. Paths allow up to 256 characters and 32 segments. Use key names starting with an ASCII letter, underscore or dollar sign, followed by letters, digits, underscores, dollar signs or hyphens. Numeric segments use decimal integers without leading zeros. Flatten or rename other keys while preparing evidence. Paths cannot execute expressions or traverse inherited fields.

| Operator | Value in policy JSON | Requirement |
| --- | --- | --- |
| `eq` | `"200"` | Exact number 200. A response containing the string `"200"` fails. |
| `same` | `"original.reservationId"` | Both distinct paths contain equal non-null scalar values of the same type. |
| `count` | `"1"` | An array with exactly one element. |
| `lte` | `"250"` | A number at most 250. |
| `gte` | `"0"` | A number at least zero. |
| `exists` | `""` or omitted | Present and non-null. Zero, false and an empty string are present. |

For `eq`, the value string can contain a JSON number, boolean, null or quoted string. Ordinary words like `ready` also match strings. Use `"value": "\"200\""` to require the **string** `"200"`. Use `"value": "null"` for explicit null. A missing path cannot satisfy that rule. Values are limited to 500 characters.

### Evidence and results

Each policy or evidence file must contain one UTF-8 JSON object with at most 32 levels and 50,000 values. The file and its normalized JSON representation must each fit within 512 KiB. Duplicate keys and the reserved names `prototype`, `constructor` and `__proto__` are rejected. Use finite JSON numbers within JavaScript precision. Use strings for large identifiers and integer units for measurements that require exact equality.

With a standalone policy, the CLI writes one JSON document to standard output. Each entry in `assessments` contains `file`, `verdict` and `results`. Each result includes the rule, a status of `pass`, `fail` or `missing`, and display strings for `expected` and `actual`. Long values are abbreviated for display after the full comparison.

| Exit | Top-level verdict | Meaning |
| --- | --- | --- |
| 0 | `passed` | Every rule passed for every input. |
| 1 | `failed` | At least one check failed. A definite mismatch takes precedence over missing data. |
| 2 | `incomplete` | Some required data is missing and no rule definitively failed. |
| 2 | `invalid` | The invocation, policy or input file is invalid. The response contains an `error` field. |

This evaluator checks the supplied facts. A reviewer alias and a source string do not authenticate an approval. A passing result alone cannot attest to how the evidence was generated. For the bundled order example, use [the separate order verifier](v4/film/README.md#verify-this-take) to check the Entire checkpoint, Git changes and Sentry trace relationships.
