# Decision Firewall walkthrough

[Play the local demo](v4/film/decision-firewall.mp4) · [Recording notes](v4/film/README.md) · [Inspect the replay export](v4/film/evidence.json)

Use a fresh local Convex ledger, a synthetic reviewer alias and the visible local SDK label. The sequence below is an outline. The recording notes document the actual cut.

| Screen | What to show | Suggested narration |
| --- | --- | --- |
| Guided review | First receipt, lost response and the retry exception | “The order already has a shipment. A lost response makes the customer try again. The retry returns 500.” |
| Entire decision | The earlier policy, later handler and approval controls | “Entire recorded this rule before the handler existed. A reviewer requires one shipment and the original receipt on retry. Convex keeps the approved version.” |
| Quiet patch | Replay both authored patches. Hold on HTTP 200, zero errors and the second ledger row. | “The exception disappears. The receipt changes and the order ships twice. Only the response check passes.” |
| Correct fix | Show the original receipt, one shipment and the reuse span | “This patch returns the first receipt. All three checks pass and Sentry records receipt reuse.” |
| Memory study | Open **Mistral 5 Flash**. Compare the bike patches with their hidden test results. | “We also tested whether supplying the decision helps a model. Both patches measured 22 minutes. Rounding up gives two blocks. The policy requires rounding to the nearest block, so the correct answer is one.” |
| Study results | Show the two groups separately and inspect the return-window failure | “Without the decision, two of eight route tasks and none of the three two-file tasks passed. With it, eight and three passed. One denied read counted as a failure. The order retry passed both ways. This is a small synthetic study.” |
| Evidence | Recheck the saved attempts and verify the incident export | “You can inspect every attempt and replay the checks offline. Nothing merges automatically.” |

Run `npm run audit:flash` for the saved [study](../study/flash/README.md) and `npm run verify -- docs/v4/film/evidence.json` for the recorded order comparison. Keep personal paths, local configuration and unrelated windows out of frame.
