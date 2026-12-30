# Build Break Week 3 readiness

**Project ready for review.** [Entry fields](release.md) · [Live app](https://xuefeng-zhu.github.io/decision-firewall/) · [Watch the demo](https://youtu.be/HwnNiOMcHgY) · [Official submission form](https://buildbreak.sh/submit)

Week 3 closes **Sunday, January 3, 2027 at 11:59 PM Pacific** (January 4 at 07:59 UTC). Each person or team may enter one app this week. The form allows edits until closing and sends an edited entry back for review.

## Project checklist

| Requirement | Evidence |
| --- | --- |
| New project | Decision Firewall began during Week 3. The [build log](../hackathon.md) records the work and its scope. |
| Public source and live URL | [GitHub repository](https://github.com/Xuefeng-Zhu/decision-firewall) and [GitHub Pages](https://xuefeng-zhu.github.io/decision-firewall/) with the order comparison, rule and PR evidence |
| Convex and at least one partner | [Local Convex schema](../convex/schema.ts) and [mutations](../convex/ledger.ts), [Entire decision history](provenance/README.md), [WorkOS AuthKit](cloud-auth.md) and [Sentry SDK capture](sentry.md) |
| Build log | [hackathon.md](../hackathon.md) at the repository root |
| App name and one-line summary | [Ready to copy](release.md#entry-fields) within the 80 and 280 character limits |
| Gallery image, optional | [Wide PNG](../public/demo-cover.png) under the form’s 5 MB limit |
| Video, optional | [YouTube link](https://youtu.be/HwnNiOMcHgY) with English narration and captions. The film runs 1:25 within the three-minute limit. [Chapters and verification](video-outline.md) |
| Reproducibility | [Live browser checks](pages.md#live-verification-on-december-29-2026), [order export](v4/film/evidence.json) and [65 checks on 22 saved attempts](../study/flash/run/report.json) |

The [official event](https://luma.com/convex-h7da) and [Build Break FAQ](https://buildbreak.sh/#faq) were checked on December 29, 2026. The [weekly prize](https://buildbreak.sh/#week-3) features Sentry. The published stack requirement is Convex plus at least one partner. The materials describe the exact roles of all four tools so judges can evaluate the implementation.

The [Pages build](../scripts/pages-data.ts) loads a reference into a disposable local Convex backend, validates the contract and replay and reads them back. The separate guided browser review compares new in-tab results to that reference. The local Convex mode records replays. The local PR workflow saves approvals in SQLite. Sentry SDK data stays in memory. No hosted Convex database, hosted Sentry ingestion or fresh model inference is required to try the demo.

The [team workspace](cloud-auth.md) in the [previous video](v5/film/README.md) was tested separately with two synthetic WorkOS accounts, a Convex Free development backend and [hosted Sentry traces](sentry.md#verified-hosted-replay). The public entry continues to work without those accounts.

## Entrant checks

- At least one team member needs to register on [Luma](https://luma.com/convex-h7da) and sign in to [Build Break](https://buildbreak.sh/). Check [the profile](https://buildbreak.sh/profile) for an existing Week 3 entry.
- Confirm the organizer’s eligibility terms before entering, including age 18 or older, location, employment and immediate-family restrictions. Enter solo or with one teammate.
- Use the [official form](https://buildbreak.sh/submit) and verify that the profile shows the saved entry. Registration alone does not enter the project.
- The organizers also ask entrants to share on X or LinkedIn and tag Convex and the partners used. A [draft](release.md#social-draft) is available.

The project checklist records technical readiness. It does not certify personal eligibility, submission or organizer acceptance.
