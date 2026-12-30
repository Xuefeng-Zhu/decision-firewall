# Decision Firewall · Team walkthrough

[YouTube](https://youtu.be/JkhZpWntfMk) · [MP4](https://raw.githubusercontent.com/Xuefeng-Zhu/decision-firewall/d2068cc10d0262fc76ac106e5397f126ff443aaa/demo.mp4) · [English captions](decision-firewall.srt) · [Chapters](https://github.com/Xuefeng-Zhu/decision-firewall/blob/dd2ad8f83d7fcd1af1a3cf2f3b23929311e6cc55/docs/video-outline.md) · [Previous edition](../../v4/film/README.md)

2 minutes 10 seconds · 1920 × 1080 · 30 fps · 3,900 frames · H.264 and stereo AAC · English captions in the picture

## What you can reproduce

**Public workspace.** Start at the [archived homepage](https://xuefeng-zhu.github.io/decision-firewall/#archive), open Guided review, approve the earlier Entire rule and replay the patches. The browser runs the three handlers with the in-memory Sentry SDK and a Convex-verified reference. The quiet patch gets 1/3. Receipt reuse gets 3/3. Choose [Memory study](https://xuefeng-zhu.github.io/decision-firewall/#study) in the same sidebar to recheck the 22 archived attempts. The decision was supplied directly in one arm on 11 selected synthetic tasks.

**Hosted Sentry evidence.** At 00:20 the film shows a previously indexed synthetic issue and the three matching Sentry Trace Explorer views. The intake summary formats the saved receipt. Four HTTP 200 responses confirm ingestion. The ledger and checks determine acceptance. The trace strips have independent time scales. [Evidence details](../../sentry.md#verified-hosted-replay)

**Private staging.** At 01:05 the film moves to a separate WorkOS Test SSO and Convex Free development environment. A saved Sentry replay is shared under an approved contract that also requires zero errors. Its quiet and correct patches pass 2/4 and 4/4 respectively. An owner posted a comment which appeared live in a second owner tab. The viewer signed in separately and saw it after reload. The public site offers file handoff and has no cloud credentials. [Setup and boundaries](../../cloud-auth.md)

The Remotion edit combines recorded clips, screen crops, original Sound narration and music, illustrated receipts and study charts. Personal sign-in details and author identifiers are omitted. The homepage capture shows the preceding film's button at 1:40 because recording preceded the new release.

## Rebuild the archived player

Use [the original source revision](https://github.com/Xuefeng-Zhu/decision-firewall/blob/dd2ad8f83d7fcd1af1a3cf2f3b23929311e6cc55/vite.config.ts) for these steps. A clean clone of that revision includes the earlier offline video. To include the current film, run these commands from the project root before building. Both files stay in the ignored delivery folder. Vite checks the two SHA-256 digests and emits the MP4, SRT and WebVTT together. The captions track is optional because the picture already contains the text.

```sh
dir=.local/film5/delivery
mkdir -p "$dir"
curl -fL https://raw.githubusercontent.com/Xuefeng-Zhu/decision-firewall/d2068cc10d0262fc76ac106e5397f126ff443aaa/demo.mp4 -o "$dir/Decision-Firewall.mp4"
cp docs/v5/film/decision-firewall.srt "$dir/Decision-Firewall.srt"
npm run build:pages
```

| File | SHA-256 |
| --- | --- |
| Decision-Firewall.mp4 | `f290121a555f4646576305a8acf4366c8d78ce69fad6bc0dacc6ba697275751d` |
| Decision-Firewall.srt | `0f9ffeb269fd6c663fdc71b24b08993a55404300ee3c1ae55058fb52fa444385` |

The [browser test](https://github.com/Xuefeng-Zhu/decision-firewall/blob/dd2ad8f83d7fcd1af1a3cf2f3b23929311e6cc55/scripts/landing-browser.ts) starts the video, checks its duration, matches all 26 captions against the downloadable SRT count and checks the watch links in both the homepage dialog and the workspace. See the [public build guide](../../pages.md#rebuild-and-test).
