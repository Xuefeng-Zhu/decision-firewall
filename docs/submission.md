# Build Break Week 3 readiness

**Release status** · Public source and a browser build. No contest submission has been made.

Checked [Build Break](https://buildbreak.sh/) and [Convex’s official event listing](https://luma.com/convex-h7da) on December 29, 2026 UTC. The live prize panel listed Sentry's Alpha Industries jacket. The published stack rule requires Convex and at least one partner. Sentry and Entire both appear on the partner list. No separate Sentry-only judging condition was found in those rules.

Week 3 runs December 28, 2026 through **Sunday, January 3, 2027 at 11:59 PM Pacific** (January 4, 07:59 UTC). One app per person or team that week. Entries must be new for the event. Solo builders and teams of two are eligible subject to the organizer’s age, employment and location restrictions. Confirm eligibility and weekly entry status before any submission.

| Item | Status | Evidence or next step |
| --- | --- | --- |
| New local project | Ready | Separate project created during Week 3 with synthetic data |
| Convex and at least one partner | Ready locally | [Convex ledger](../convex/ledger.ts), [Sentry SDK capture](../server/telemetry.ts), [verified Entire history](provenance/README.md) |
| Reproducible review | Ready locally | [Runbook](../README.md), [recorded comparison](v4/film/evidence.json) and [verification](v4/verification.md) |
| Mistral 5 Flash evidence | Local records | [Method](../study/flash/README.md) and [22 attempts](../study/flash/run/report.json). Run `npm run audit:flash` and `npm run test:flash` offline |
| Demo materials | Local drafts | [Walkthrough](v4/film/decision-firewall.mp4), [recording notes](v4/film/README.md), [study screenshot](v4/screenshots/study.png) and [entry copy](release.md) |
| Root build log | Included | [hackathon.md](../hackathon.md) at repository root |
| Public GitHub repository | Public | [Xuefeng-Zhu/decision-firewall](https://github.com/Xuefeng-Zhu/decision-firewall) |
| Public live URL | Awaiting live verification | [GitHub Pages](https://xuefeng-zhu.github.io/decision-firewall/) · [Execution and storage](pages.md) |
| Eligibility, registration and entry availability | Unverified | Confirm the event requirements and weekly entry status before entering |
| Submission and social sharing | Pending | No submission, registration or social post was attempted |

Confirm registration and eligibility before entering. The [submission page](https://buildbreak.sh/submit) accepts the app URL and public repository. The event instructions also request a social post tagging Convex and relevant partners. These actions remain outside the local build.

The Sentry Node SDK captured local events and traces. Hosted delivery remains unverified and requires separate authorization for a dedicated development project. The synthetic Entire histories and Mistral records can be audited locally. The [earlier Qwen study](experiment.md) and [unsent DeepSeek tasks](v3/cloud.md) remain separate from the Mistral results.
