# Can a quiet retry ship an order twice?

[Watch the one-minute walkthrough](decision-firewall.mp4) · [Read the timed captions](decision-firewall.srt) · [Inspect the recorded evidence](evidence.json)

[![The quiet patch stores two shipments and fails. The correct fix stores one and passes.](poster.png)](decision-firewall.mp4)

The demo follows synthetic order `ORD-1042` in Chrome. It uses the local Sentry SDK transport, the project’s recorded Entire checkpoint and a fresh local Convex database. An automated browser enters the example alias `Demo reviewer`, acknowledges the three criteria and clicks **Approve v1**. Approval records the alias and contract version. It does not authenticate the reviewer.

| Time | What to look for |
| --- | --- |
| 00:05 | After the first response is lost, the retry triggers `DuplicateOrderError` and returns HTTP 500. |
| 00:11 | Entire checkpoint `01MB149B67G0C52NTDDV8NA9EX` links an earlier decision file to the later edit in the order handler. |
| 00:22 | The reviewer approves the checks. Convex records the contract before replay. |
| 00:30 | Each authored Git patch runs against an empty ledger in a disposable repository. |
| 00:34 | The quiet patch returns HTTP 200 and logs zero errors. The receipt changes to `RCPT-1042-2` and two shipment rows remain. One of three checks passes. |
| 00:42 | The correct fix reuses `RCPT-1042`. All three checks pass and the trace shows `order.lookup` followed by `receipt.reuse`. |
| 00:50 | Inspect the executed diff and compare the verdicts. |

## Check this exact take

From the project root, after installing the project dependencies, run

```sh
npm run verify -- docs/v3/film/evidence.json
```

The evidence comes from the recorded database immediately after the walkthrough. The run hash begins with `8317b97c`, matching the final comparison. The opening incident is a preview. Replay captures fresh Sentry IDs for all three variants. The run contains no hosted Sentry ingestion, cloud deployment or merged change.

The silent MP4 runs 60.533 seconds at 1600 × 900 and 30 fps. Its SHA-256 is `6771d3d5cbb5bc4576fd930ea7a5fbe5836ed0f6a26547161bd7e1cb8e8f94fd`. The linked poster is the last Chrome frame before Cirro added the cursor.

## Record a new take locally

The MP4 plays independently. Re-recording uses the [local Convex backend](../../convex.md), Chrome, Node 24, the installed project dependencies, FFmpeg with libx264, ffprobe and the Codex demo-videos 0.3.1 skills. The skills and Cirro binary are separate tools. They are excluded from this archive.

The script defaults to the macOS Chrome executable and the standard demo-videos 0.3.1 skills directory. Override these with `DF_CHROMIUM` and `DF_FILM_SKILLS` if needed. Place the existing pinned Cirro archive for this machine and its `SHA256SUMS` under `.local/film/demo-videos-cache/0.2.2-d5112491a2af/` before recording. The launcher checks the cache before invoking the Cirro wrapper.

```sh
node scripts/film.mjs pilot
node scripts/film.mjs rehearse
node scripts/film.mjs record
# Replace record-XXXXXX with the directory name printed by the record command.
node scripts/film.mjs render record-XXXXXX
```

Each take builds its own Vite output and uses a disposable copy of the browser-test launcher. The script checks for an empty database, drives the real app through Playwright and verifies both outcomes against Convex. It preserves original Chrome compositor frames, timestamps, real pointer events and the evidence under `.local/film/`. Frames are sorted by Chrome’s presentation timestamps before encoding because their delivery order may vary.

Cirro validates and renders a continuous, normal-speed walkthrough with captions and cursor indicators. FFmpeg converts the silent WebM master to H.264 MP4. The caption file is a text alternative to the embedded captions. New takes receive fresh IDs, times and hashes. Files in this directory remain unchanged when running the script.
