# The alert stopped. Did the order ship twice?

[Watch on YouTube](https://youtu.be/A-WxZ7Lu1vY) · [Direct MP4](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4) · [MP4 in this checkout](decision-firewall.mp4) · [English captions](decision-firewall.srt) · [Order evidence](evidence.json) · [All 22 study attempts](../../../study/flash/run/report.json)

[![One order, two shipments. Play the 100-second walkthrough.](poster.png)](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4)

**1 minute 40 seconds** · 1920 × 1080 · 30 fps · 3,000 frames · H.264 with stereo AAC · 16,203,929 bytes

The film uses the original Chrome recording of a synthetic order in the local Node and Convex app. The Remotion edit follows the recorded clicks, crops the screen for readability and shortens waits. The cartons and receipts illustrate the order. The charts use the archived Mistral results. The final mobile screen shows the [public browser version](../../pages.md).

Sound generated the English narration, score and effects. A second voice introduces the study at 01:00. The picture includes 20 caption cues. The [SRT file](https://xuefeng-zhu.github.io/decision-firewall/demo.srt) provides the same text separately.

## Follow the evidence

| Time | What to check |
| --- | --- |
| [00:00](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4#t=0) | Both patches stop the alert. One creates a duplicate shipment. |
| [00:10](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4#t=10) | A lost confirmation triggers a retry. The original handler returns 500 and the Sentry SDK captures the exception. |
| [00:20](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4#t=20) | The earlier Entire checkpoint records the receipt and shipment rule before the handler was written. |
| [00:30](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4#t=30) | The demo reviewer approves the checks. Local Convex stores version 1 before replay. |
| [00:40](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4#t=40) | A retry returns HTTP 200 with no exception, yet creates a new receipt and a second shipment. Only one check passes. |
| [00:50](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4#t=50) | The other repair returns the original receipt. Three checks pass and the trace confirms reuse. |
| [01:00](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4#t=60) | A separate study compares 11 pairs of saved Mistral 5 Flash attempts with and without a supplied decision. |
| [01:10](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4#t=70) | Both edits measure 22 minutes. Rounding to the nearest 15-minute block gives one block. Rounding up gives two. |
| [01:20](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4#t=80) | Route tasks passed 2/8 without the rule and 8/8 with it. Two-file tasks passed 0/3 and 3/3 respectively. |
| [01:30](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4#t=90) | Recheck all 22 attempts. A blocked read that yielded no patch counts as a failure. |
| [01:35](https://xuefeng-zhu.github.io/decision-firewall/demo.mp4#t=95) | Try Guided review in the browser. |

The order retry passed in both study conditions. The small synthetic comparison tested use of a rule supplied directly in the prompt. It does not measure retrieval quality or establish a general repair rate.

## Verify the media

The release build [checks the MP4 and SRT together](../../../scripts/pages-assets.mjs). To check the files from this directory, run

```sh
shasum -a 256 decision-firewall.mp4 decision-firewall.srt poster.png
ffmpeg -v error -xerror -nostdin -i decision-firewall.mp4 -f null -
```

| File | SHA-256 |
| --- | --- |
| decision-firewall.mp4 | `13caaff6606ef8b2ebb94d127a9f0d40f3176914696c21f530199050c4ce71e8` |
| decision-firewall.srt | `4069487ebb1cca51b1646ef284c3efc04aafca8c7c023d19270c5b1a4a2fa57f` |
| poster.png | `7a820f69e87fc5a875065272e4f16c64bc33c93cc6101753e12135d2a8759ee2` |

## Verify this take

From the project root after the [local setup](../../../README.md#run-locally), run

```sh
npm run verify -- docs/v4/film/evidence.json
npm run audit:flash
```

The first command verifies the exported order replay for run `392fe120`, visible in the comparison. The recording used a fresh local Convex store. Browser automation entered the alias `Demo reviewer` and checked the approval box. The demo does not authenticate a reviewer. The synthetic order service emitted local Sentry SDK envelopes with fresh IDs. No hosted issue was created.

The second command verifies the [separate study archive](../../../study/flash/README.md). The app replays saved responses offline. No model ran during the recording. The two JavaScript patches in the incident review were authored examples. The Mistral attempts used constrained JSON settings or a pair of allowed edits.

## Record the underlying workflow

The steps below produce a continuous silent capture like the [original walkthrough](https://github.com/Xuefeng-Zhu/decision-firewall/tree/00e0f15895400e80aa04ef2b2978c559c5575c0c/docs/v4/film). The published 100-second film adds narration, graphics and editing in a separate production project. The render command here creates a new raw walkthrough.

The [recording script](../../../scripts/film.mjs) uses the project's browser test setup, the [pinned local Convex backend](../../convex.md), Chrome, FFmpeg with libx264, ffprobe and the Codex demo-videos 0.3.1 skills. Use the installed Chrome binary or set `DF_CHROMIUM`. Set `DF_FILM_SKILLS` if the skills are installed outside the default path. The script expects the verified Cirro release and checksum manifest in `.local/film/demo-videos-cache/0.2.2-d5112491a2af/`. These recording tools are separate from the release. Playback and saved verification work without them.

```sh
node scripts/film.mjs pilot
node scripts/film.mjs rehearse
node scripts/film.mjs record
# Use the take name printed by the preceding command.
node scripts/film.mjs render record-XXXXXX
```

Each take uses an isolated browser and database. The recorder keeps real Chrome frames, pointer timing and an action journal in the ignored film directory. Cirro checks the continuous cut and renders the captions and pointer. FFmpeg converts the master to H.264 MP4. New takes get new times and identifiers. They leave this take unchanged.
