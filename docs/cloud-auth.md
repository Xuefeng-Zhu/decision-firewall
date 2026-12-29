# Sign in to a team with WorkOS

Local Reviews, the guided incident and the memory study work without a WorkOS account. The team client uses [WorkOS AuthKit for React](https://workos.com/docs/authkit/react) and the [Convex authentication provider](https://docs.convex.dev/auth/authkit/add-to-app). The browser waits for Convex to accept the WorkOS access token before opening team data. The [team functions](../teams/convex/team.ts) check membership and role on each operation. A reviewer alias in an imported contract is still a label.

## Cost and environment boundaries

WorkOS [distinguishes internal staging from customer-facing production](https://workos.com/docs/authkit/environments). Staging is free for development and internal testing. Public end users require production. WorkOS [lists up to one million monthly active AuthKit users](https://workos.com/pricing) without an authentication fee but requires billing information for production. Check current terms and limits before activation. Do not activate paid connections or [custom domains](https://workos.com/docs/custom-domains). The React SDK uses its documented development storage mode when no custom Authentication API domain is configured.

In this mode a refresh token persists in local storage. Use a dedicated origin for the authenticated app. Every app under the same scheme, host and port shares the storage boundary, including separate GitHub Pages repositories under one account. A path prefix does not isolate them. Use test users and sanitized evidence only in an isolated development environment. A browser-only build cannot enforce a provider spending cap. Leave the cloud settings absent when the authorized environment or its cost controls have not been verified.

## Configure an authorized development environment

Use one WorkOS application and a separate team Convex deployment. Keep the order example’s local database separate. Configure the deployment's `WORKOS_CLIENT_ID` to match the public client ID in the browser. The [JWT configuration](../teams/convex/auth.config.ts) uses WorkOS public signing keys. This login flow needs no WorkOS API key or OAuth client secret in the browser.

The internal preview uses these WorkOS staging application settings.

| Setting | Value |
| --- | --- |
| Redirect URI | `http://127.0.0.1:4408/decision-firewall/` |
| Sign-out redirect URI | `http://127.0.0.1:4408/decision-firewall/` |
| Initiate login URI | `http://127.0.0.1:4408/decision-firewall/?login=1` |
| Allowed CORS origin | `http://127.0.0.1:4408` |

Use the exact loopback host, port and trailing slash above. Register the origin alone for CORS. WorkOS client-only sign-in requires a top-level window.

### Start the internal preview

Install the [local prerequisites](pages.md#rebuild-and-test), including Node 24.4 or newer and the pinned loopback Convex backend. The [team backend](../teams/README.md) needs its own authorized deployment. Set these two public identifiers in the ignored file `teams/.env.local`, preserving existing CLI settings.

```dotenv
VITE_WORKOS_CLIENT_ID=client_REPLACEWITHSTAGINGID
CONVEX_URL=https://YOUR-TEAM-DEPLOYMENT.convex.cloud
```

Use the team deployment URL ending in `.convex.cloud`. Keep API keys and client secrets out of the browser. The launcher uses these two public identifiers for the browser, uses the default WorkOS Authentication API and limits the preview to the registered loopback origin. From the repository root, run

```sh
npm ci --no-audit --no-fund --ignore-scripts
npm run teams:dev
```

Open [Teams on this computer](http://127.0.0.1:4408/decision-firewall/#teams). The command builds `dist-teams/` and starts a preview on port 4408. It stops if the port is busy. Use Ctrl+C to stop the preview. Run it again after changing source or settings. For a build without a server use `npm run teams:dev -- --build-only`.

The first build prepares missing guided evidence in a temporary local Convex database. The launcher does not provision a WorkOS account, deploy functions, change billing or copy account credentials into the build. If loopback evidence needs a fresh rebuild, run `node scripts/convex.mjs --pages` before starting the preview.

**Keep `dist-teams/` private.** The public `npm run build:pages` command writes a separate `dist-pages/` site. It ignores the staging file and ambient `VITE_*` values. Its browser connection policy permits only the site itself. The internal preview additionally permits the WorkOS Authentication API and the configured Convex deployment over HTTPS and secure WebSocket.

## Run a team review

1. Use **Sign in with WorkOS**. In an authorized staging project with the [WorkOS test identity provider](https://workos.com/blog/introducing-test-sso), use a synthetic address ending in `@example.com` and a test name. These are simulated identities. Never use this environment to hold private or production records.
2. Create a team and a local review. Approve the rule, compare evidence and go back to **Teams**. Select the team and **Share local review**. Inspect the JSON, confirm the audience and publish. Only edits made to the shared copy sync automatically.
3. Under **Members**, choose Viewer or Editor and create a single-use link. No invitation email is sent. Test it in a separate browser profile on the same machine or an independently configured preview with the same client and deployment. A loopback address opens on the recipient’s own computer. The invited user must sign in and explicitly join.
4. Write a comment, compare the result across profiles and reload. The owner can change access or revoke an unused link. See [server enforcement and limits](../teams/README.md). Sign out when finished. Local browser files persist independently of the account.

In **Members**, editors and viewers can choose **Leave team**. Existing contributions remain visible to the team. The owner can choose **Delete empty team** only after all shared reviews and other members are gone. Confirming deletion invalidates all remaining invitation links. Neither operation changes your local reviews.

## Review a recorded Sentry incident

This optional shortcut reopens the private files from the [one-time Sentry run](sentry.md#one-time-developer-intake-with-a-disposable-ledger). Skip it if you have no existing receipt. Verify the file and obtain its digest locally.

```sh
npm run verify -- .local/teams/hosted-sentry.json
shasum -a 256 .local/teams/hosted-sentry.json
```

Add `DF_LOCAL_REPLAY_SHA256` (the file digest), `DF_SENTRY_ORG` (organization slug) and `DF_SENTRY_PROJECT_ID` (numeric development project) in `teams/.env.local`. Restart the preview. Under a team you own or edit, select **Sentry → Review saved replay**. The launcher checks the file digest, replay chain, hosted intake, project and matching receipt. It only serves that selected file to the local preview. It never sends the replay back to Sentry. The links open the corresponding Sentry trace and error search for users who already have Sentry access. Review every input before sharing, including the organization slug, project number, identifiers and synthetic patch source.

This is a saved observation. The separate [read-only lookup](sentry-event.md) requires explicit server configuration and is disabled by default. A free Sentry account does not give teammates additional Sentry seats.

## Hosted test on December 29, 2026

Two synthetic accounts completed the WorkOS hosted test SSO flow. A dedicated Convex Free development deployment accepted the sessions and stored the approved order review, three candidate observations and one comment. We observed the comment appear in a second tab, reloaded the review and signed out. Signing in from a deep link restored the same review. The second identity joined via a one-use viewer link and saw the same three results without write controls for the review. No invitation email was sent. This test used test SSO in Chrome. Production login, email delivery and physical devices were not tested.

For the [team film](v5/film/README.md), the owner posted a second synthetic comment. It appeared in a second owner tab without refresh. After owner sign-out the viewer signed in separately, opened the same review and still saw both comments after reload. Both test identities signed out. These hosted checks used the roles in sequence.

After updating the development backend, we signed in again as the test owner. **Delete empty team** was disabled for the two-member team. Refreshing the shared review restored both comments, three Sentry trace links and all three check counts (1/4, 2/4 and 4/4). Signing out returned to the landing page and reopening Teams required login. The destructive actions and connection loss scenarios ran only on disposable local databases.

## Verify the boundary

Visit [the preview](http://127.0.0.1:4408/decision-firewall/). A fresh local page does not initialize the remote session. Enter Teams to opt in. AuthKit handles the hosted sign-in, PKCE exchange, session refresh and logout. Once activated the session remains available until sign-out or the end of that page session. On a later reload of Teams the SDK can restore a saved login. Sign-out does not erase independent local Reviews.

A team invitation uses a URL fragment. The app keeps the return route in tab storage while signing in and sends only an opaque nonce as OAuth state. Complete the flow in the same tab within 15 minutes. A missing or expired request requires starting again. Treat invite links like credentials. Never paste them into logs or support tickets.

```sh
node --import tsx --test tests/cloud-auth.test.ts
DF_TEST_AUTH_BROWSER=1 node --import tsx --test tests/cloud-auth.test.ts
```

One browser test runs the real SDK in an isolated browser and intercepts all requests. Another tests refresh and account changes with simulated providers. The SDK test checks the generated redirect, the absence of invitation data, cancellation, retry and rejection of a synthetic callback. It does not create a WorkOS user or verify a successful hosted login. To verify an authorized live environment, use two separate browser profiles, complete hosted sign-in for each, share a synthetic review, test role changes and revocation, then sign out of both profiles.
