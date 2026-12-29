# Review history in local Convex

The full demo uses the [Convex open-source backend](https://docs.convex.dev/testing/convex-backend) and the npm CLI pinned in the lockfile. Once the binary and npm dependencies are on disk, the review, replay and tests work offline.

## Start

From this repository with Node 24.4 or newer and the local backend available, run the following.

```sh
npm ci
npm run dev
```

Open [Decision Firewall](http://127.0.0.1:4318). The app should identify **Convex** as its store. The server uses the HTTP SDK against `127.0.0.1:5392`. Convex also listens on `127.0.0.1:5393` for HTTP actions. Ctrl+C stops the stack. Rebuild and restart after source changes. To choose a different app port, use `DF_PORT=4319 npm run dev`. If a Convex port is occupied the launcher stops without changing the running service.

For separate process logs, use `npm run convex` in one terminal, then `npm run demo:convex` in another. For a demo without the Convex binary, `npm run demo` uses a separate SQLite ledger. Neither mode reads the other store.

## Get the binary if needed

The launcher looks for `~/.cache/convex/binaries/precompiled-2026-12-21-26984c6/convex-local-backend`. Set `DF_CONVEX_BINARY` to use a different local executable. The launcher performs no downloads. The following optional one-time setup downloads the [official pinned release](https://github.com/convex/convex-backend/releases/tag/precompiled-2026-12-21-26984c6) for Apple Silicon into this project's ignored directory.

```sh
mkdir -p .local/bin
curl -fL https://github.com/convex/convex-backend/releases/download/precompiled-2026-12-21-26984c6/convex-local-backend-aarch64-apple-darwin.zip -o .local/bin/backend.zip
unzip -n .local/bin/backend.zip -d .local/bin
chmod u+x .local/bin/convex-local-backend
export DF_CONVEX_BINARY="$PWD/.local/bin/convex-local-backend"
```

For Intel Macs or Linux, select the appropriate archive from the release and set the same variable after extraction. The local launcher was verified on Apple Silicon.

## Inspect and test

```sh
npm run test:convex
```

This starts an isolated database on temporary loopback ports and removes its scratch directory on exit. The integration test invokes the SDK from two independent clients and exercises the same instrumented toy service as the review screen. It checks approval before replay, tampered hashes, forbidden policy changes, a relabeled verdict with a fresh digest, duplicate run IDs, simultaneous approvals, stale replays and the retained history across versions.

- `convex/schema.ts` validates contract and evidence shapes. Indexes serve the latest policy version and unique replay lookup.
- `convex/ledger.ts` checks the active version inside each write transaction. It validates digests and recomputes verdicts with `shared/verify.ts` before inserting. No app mutation edits or deletes rows. One read returns both tables in chronological order.
- `server/convex.ts` accepts a loopback URL only. The web API takes reviewer input or a request to run the comparison. It computes the results server-side.
- `scripts/convex.mjs` keeps the ledger and storage in `.local/convex/`. The CLI runs in a disposable project with a temporary home and a minimal environment. Its console message about writing `.env.local` refers to that temporary folder. The local backend uses fresh, process-only administration material at startup. No account, login or cloud deploy key is needed. Backend beacons are disabled.

This is a trusted single-machine demo. Reviewer aliases are self-declared, and the loopback Convex functions have no identity checks. The hashes check consistency and linkage. They provide no signature or protection against a database administrator. The history query reads the entire small demo ledger. A shared deployment would need authenticated reviewers, restricted writes and bounded history queries.
