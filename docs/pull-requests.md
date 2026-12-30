# Check a pull request against a past decision

The local app has two views. **Rules** links an executable expectation to its source. **Reviews** shows the evidence for each revision and links to the matching GitHub job when available. You control when a suggestion becomes an active policy.

## Start

Use Node 24.14 or a newer Node 24 release and Git. Run these from the repository root.

```sh
npm ci --no-audit --no-fund --ignore-scripts
npm run firewall
```

Open [the local workspace](http://127.0.0.1:4318/). The app binds to loopback. For an existing GitHub CLI login, use `DF_USE_GH=1 npm run firewall` instead. Change the port with `DF_PORT`. GitHub reads need a network connection. The workspace never asks you to paste credentials, writes to GitHub or runs a model. It uses the public REST API or your opted-in CLI for bounded reads and checks public visibility before reading the repository. The older no-key [order replay](http://127.0.0.1:4318/#guided) still runs offline.

## Start with the recorded example

Choose **Review order example**. The comparison opens without a login, model or GitHub call. It verifies a pinned synthetic replay recorded with local Convex, checks the versioned rule and recomputes the verdicts. **Trace and code** reveals the SDK events, shipment IDs and patch diffs. **View rule** opens the Entire decision and the demo reviewer’s approval. This does not approve anything in your workspace. The public PR below ran the same two handler files independently.

The [public site](https://xuefeng-zhu.github.io/decision-firewall/#example) has the same example. A static site cannot run the local GitHub review service. **Set up locally** explains how to start it. Earlier imports, studies, and team settings remain under **Evidence & tools**.

## Try a real pull request

1. Choose **Connect GitHub**, then **Connect the order repository**. If a project is already selected, enter the repository and branch below. The example connects to the public `Xuefeng-Zhu/decision-firewall` repository and its isolated `df-acceptance` base branch. [PR #1](https://github.com/Xuefeng-Zhu/decision-firewall/pull/1) changes one synthetic order handler.
2. Follow the [historical source](https://github.com/Xuefeng-Zhu/decision-firewall/blob/4727a4281cde24a0b78feed25bdd01a3dddb41dc/docs/provenance/decision.json#L4). It points to a [recorded Entire checkpoint](provenance/README.md) from an earlier synthetic repository. The GitHub commit and the checkpoint commit have distinct identities. The scanner reads the exported decision. It does not claim to authenticate the author or fetch a private session.
3. Review the three proposed checks. Decide whether the service must return 200, reuse the original receipt and leave one shipment after a retry. Provide a reviewer alias, confirm the scope and select **Approve and check PRs** only if you agree. This creates a local approval. A reviewer alias is self-declared. The app does not verify identity.
4. Choose a revision to compare the expected and actual values. **Inspect evidence** shows the exact commit, content digest and observed database rows. When there is one open PR, the first assessment also attempts to recover its immediately preceding revision from the first 30 commits if the list ends at the current head. Each revision gets its own clean SQLite database.
5. Read the GitHub job separately. The workspace never treats a successful unrelated CI job as evidence that the business rule passed. A local approval does not publish anything. See the installation step below to apply it on the hosted runner.

### Approved fixture runs

The task owner authorized a single demo rule. The local reviewer alias **Synthetic demo reviewer** is self-declared. It applies only to `workload/src/orders/confirm.mjs` on `df-acceptance`. The [v1 policy](https://github.com/Xuefeng-Zhu/decision-firewall/blob/b90790ee8feff15b94ae2584cdec70f10d6fdae7/.decision-firewall/policy.json) requires HTTP 200, the original receipt and one shipment. The [snapshot](v6/ci.json) binds these two GitHub jobs to the same policy, target and base commit. The recorded Convex review is a separate earlier run.

| PR head | HTTP | Retry receipt | Shipments | Checks passed | Actions |
| --- | --- | --- | ---: | ---: | --- |
| `36b27941` | 200 | RCPT-1042-2 | 2 | 1/3 | [Failed · 52648942011](https://github.com/Xuefeng-Zhu/decision-firewall/actions/runs/52648942011/job/162929130780) |
| `e6bd5283` | 200 | RCPT-1042 | 1 | 3/3 | [Passed · 52649116972](https://github.com/Xuefeng-Zhu/decision-firewall/actions/runs/52649116972/job/162929732642) |

[An earlier installation attempt](https://github.com/Xuefeng-Zhu/decision-firewall/actions/runs/52648582682) stopped before evaluation with exit 128. The event referenced an older base without the policy. The corrected workflow compares both parents of GitHub’s event commit with the target branch and PR head before reading files. A mismatch makes the evidence incomplete. The workflow never checks out the combined tree or merges the PR.

The offline example shows saved GitHub results. The local PR workspace attaches those check counts only when the job, decision, target, commits, handler bytes and measured results match. A new review creates its own local approval. Its ID can differ from the demo policy.

### Public observations before approval

The first two runs used an evidence-only workflow. It returned code 2 and GitHub displayed failure for both runs. No business verdict was issued. The checkout and branch remain isolated from main and Pages.

| PR head | HTTP on retry | First receipt | Retry receipt | Shipment rows | GitHub run |
| --- | --- | --- | --- | --- | --- |
| `6294ca81` | 200 | RCPT-1042 | RCPT-1042-2 | 2 | [First run](https://github.com/Xuefeng-Zhu/decision-firewall/actions/runs/52628586475) |
| `ea69b1d8` | 200 | RCPT-1042 | RCPT-1042 | 1 | [Second run](https://github.com/Xuefeng-Zhu/decision-firewall/actions/runs/52628810533) |

An independent local replay of both commit blobs reproduced the same observations. For comparison, the first revision matched one of the three suggested conditions. The second matched all three. These counts describe a local preview before approval.

## Use your own public repository

Enter `owner/repo` or the HTTPS GitHub repository URL and optionally a base branch. The scanner reads up to 30 recent commit messages and four distinct decision documents. It prefers the historical decision export, then ADRs, decision documents and user transcript lines. It links each file to the commit where that file last changed. It skips marked examples and rejected or withdrawn material where recognized. Heuristics can miss or misunderstand requirements. Check for newer decisions and read the original source before approval.

For example, add a line like this to a Markdown file in `docs/decisions/` to check a configuration value.

> orders.retryLimit must be at most 3.

Write the sentence as ordinary text in the file. The scanner ignores Markdown blockquotes. In **Rules**, map it to a tracked file such as `config/limits.json`. Confirm the field `orders.retryLimit`, comparison `at most` and expected value `3`. A commit containing `{"orders":{"retryLimit":6}}` will fail. This evaluates actual JSON configuration only. It does not prove what a service does at runtime. Missing values are incomplete. Do not use files containing secrets or personal data. Visible expected and actual values appear in job output.

The order runner only executes three explicitly reviewed JavaScript blobs. It verifies the exact bytes before loading a handler, then measures the outcome independently. An unknown handler stays incomplete. Supporting a new service's runtime behavior requires a trusted test harness. This is not a general test generator for arbitrary code.

## Install checks on GitHub

One policy with up to 24 checks is active for a repository and branch. In the approved rule or the PR sidebar open **Install automatic checks on GitHub**. Review the downloaded patch, including the reviewer alias and source text that would become public. In a clean checkout of the target branch run

```sh
git apply --check decision-firewall.patch
git apply decision-firewall.patch
```

The workflow is in `.github/workflows/decision-firewall.yml`. The policy and two dependency-free verifier files live under `.decision-firewall/`. Review and land the generated changes through your normal process. The downloaded patch alone has no effect on GitHub. Rescan after installing or replacing the policy. The app only generates in-place updates for an exact previously generated installation it recognizes. It will refuse to overwrite other files.

The [pull_request trigger](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request) listens for creation, new commits, reopening and marking ready for review. It uses the target branch's policy and runner, reads a single file from the requested head, verifies the head did not move, and writes expected versus actual values to the job summary. The workflow uses a standard [GitHub-hosted public repository runner](https://docs.github.com/en/billing/concepts/product-billing/github-actions), read-only contents permission and no uploaded artifacts, cache or external AI calls. No branch protection, merge rule or auto-merge is configured. A change to the workflow itself still needs separate review.

| Exit | Meaning |
| --- | --- |
| 0 | All selected checks passed. |
| 1 | At least one measured result violated the policy. |
| 2 | Incomplete evidence or missing approval. An infrastructure error can also make a GitHub job red. Inspect the summary before drawing a conclusion. |

## Local state and verification

Approval versions, check results and GitHub job status are stored separately in `.local/pull-requests.sqlite`. Only one connection is active at once. Disconnecting leaves local records intact. The local polling view shows the latest five open PRs and 50 reports, refreshing while visible every minute in CLI mode or every ten minutes for anonymous reads. The GitHub workflow operates independently of the browser. If a base change removes the source or changes a conflict, the local app asks for a new review. The installed workflow checks the exact policy bytes. For this fixture it also checks the exported Entire decision. A changed export requires review. For other repositories the workflow uses the installed policy until a maintainer updates it.

```sh
npm run build
npm test
npm run test:example
npm run test:firewall
```

The example test blocks API and external requests and checks keyboard navigation and reloads. The repository browser test replaces GitHub responses with synthetic data and uses the real server, SQLite database, rule editor and evaluator. It requires Chrome or a configured Playwright Chromium. The installer tests execute the generated shell step against disposable Git repositories with file-only transport. These tests do not change the public repository.
