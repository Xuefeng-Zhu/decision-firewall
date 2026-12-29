# The alert stopped. Did the order ship twice?

[Watch the walkthrough](decision-firewall.mp4) · [Read the captions](decision-firewall.srt) · [Inspect the order export](evidence.json) · [Inspect the 22 attempts](../../../study/flash/run/report.json)

[![The quiet repair recorded two shipments. The correct repair recorded one.](poster.png)](decision-firewall.mp4)

**1 minute 50 seconds** · 1600 × 900 · 30 fps · H.264 · 7,169,420 bytes

MP4 SHA-256 `ca6b119abb675026ce6dec61049894c12e54e8658ac1414e3c88294cb4cca661`

## Follow the evidence

| Time | What to check |
| --- | --- |
| 00:05 | The order already has a receipt. A lost response triggers a second request and a Sentry SDK exception. |
| 00:11 | The Entire decision requires the original receipt and one shipment. Inspect the decision file and later handler. |
| 00:22 | The demo reviewer accepts the three criteria. Local Convex saves the version before any replay. |
| 00:35 | The quiet patch returns HTTP 200 with no exception. The new receipt and second shipment break the contract. |
| 00:44 | The correct repair returns the original receipt. The trace confirms receipt reuse and the ledger has one shipment. |
| 00:52 | Read the executed Git diff, then compare the verdicts on the two authored candidates. |
| 01:02 | Switch to the separate Mistral 5 Flash study. The order retry passed either way. The whole route panel moved from 2/8 to 8/8 with the supplied rule. |
| 01:13 | The return-window attempt without the decision used its turn on a blocked read. It counts as a failure. |
| 01:19 | Both bike edits measure 22 minutes. The policy requires nearest-block rounding, which gives one block. |
| 01:27 | Compare the exact edits. One rounds up and reports two blocks. The other rounds to the nearest block. |
| 01:33 | The two-file group went from 0/3 to 3/3. Recheck all 22 first attempts locally. |
| 01:44 | The recheck finishes. Every saved verdict matched, including failed attempts. |

These were small synthetic tasks. Giving the rule to the model directly tests its use of that information. The experiment does not evaluate automatic retrieval. The camera briefly enlarges the bike evidence. The video is silent with embedded captions. The SRT supplies a text alternative.

## Verify this take

From the project root after the [local setup](../../../README.md#run-locally), run

```sh
npm run verify -- docs/v4/film/evidence.json
npm run audit:flash
```

The first command verifies the exported order replay for run `392fe120`, visible in the comparison. The recording used a fresh local Convex store. Browser automation entered the alias `Demo reviewer` and checked the approval box. The demo does not authenticate a reviewer. The synthetic order service emitted local Sentry SDK envelopes with fresh IDs. No hosted issue was created.

The second command verifies the [separate study archive](../../../study/flash/README.md). The app replays saved responses offline. No model ran during the recording. The two JavaScript patches in the incident review were authored examples. The Mistral attempts used constrained JSON settings or a pair of allowed edits.

## Record a new take

The [recording script](../../../scripts/film.mjs) uses the project's browser test setup, the [pinned local Convex backend](../../convex.md), Chrome, FFmpeg with libx264, ffprobe and the Codex demo-videos 0.3.1 skills. Use the installed Chrome binary or set `DF_CHROMIUM`. Set `DF_FILM_SKILLS` if the skills are installed outside the default path. The script expects the verified Cirro release and checksum manifest in `.local/film/demo-videos-cache/0.2.2-d5112491a2af/`. These recording tools are separate from the release. Playback and saved verification work without them.

```sh
node scripts/film.mjs pilot
node scripts/film.mjs rehearse
node scripts/film.mjs record
# Use the take name printed by the preceding command.
node scripts/film.mjs render record-XXXXXX
```

Each take uses an isolated browser and database. The recorder keeps real Chrome frames, pointer timing and an action journal in the ignored film directory. Cirro checks the continuous cut and renders the captions and pointer. FFmpeg converts the master to H.264 MP4. New takes get new times and identifiers. They leave this take unchanged.
