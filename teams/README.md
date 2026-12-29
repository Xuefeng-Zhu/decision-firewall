# Team backend

This directory is a standalone Convex project. It owns the authenticated workspace. The repository root's `convex/` directory contains a separate, unauthenticated loopback ledger for the guided incident. Keep that ledger local. Use the CLI installed by the root lockfile.

## Sign-in and deployment boundaries

For a dedicated Convex deployment, use `teams/` as the CLI working directory and `../node_modules/.bin/convex` as the CLI. Confirm the target project before running any command that writes to a deployment. Keep `.env.local` private.

Set `WORKOS_CLIENT_ID` in the team deployment's environment to match the browser's public `VITE_WORKOS_CLIENT_ID`. Set the browser's `VITE_CONVEX_URL` to the team deployment URL. [auth.config.ts](convex/auth.config.ts) uses the two [WorkOS issuers supported by Convex](https://docs.convex.dev/auth/authkit/add-to-app). The shared issuer requires the exact application audience. The other issuer names the application directly. Both use WorkOS's public keys for that client. No WorkOS API key is used in the team functions.

WorkOS authenticates users. App-level memberships and invitations live in Convex. This design does not provision WorkOS organizations or send invitation emails.

## Team data

| Permission                                                      | Owner | Editor | Viewer |
| --------------------------------------------------------------- | ----- | ------ | ------ |
| Read a team review and its complete evidence                    | Yes   | Yes    | Yes    |
| Post a comment                                                  | Yes   | Yes    | Yes    |
| Publish a validated review or append history                    | Yes   | Yes    | No     |
| Create and revoke invite links, change roles and remove members | Yes   | No     | No     |
| Delete a cloud review with its evidence and comments            | Yes   | No     | No     |
| Leave a team                                                   | No    | Yes    | Yes    |
| Delete an empty team                                           | Yes   | No     | No     |

Leaving removes your access and keeps the team's shared history intact. You need a new invitation to rejoin. The owner can delete a team only when no shared reviews or other members remain. The server checks both conditions and revokes any outstanding invitations in the same transaction.

Every public [team operation](convex/team.ts) requires a signed-in user. Team-specific operations check current membership server-side. Joining requires a valid invitation. A link grants access to the first eligible signed-in user who redeems it, expires after 24 hours and may be revoked by the owner. Share it privately. Only a digest is stored in the invitation table.

Publish only sanitized data. Every member can read the approved rules, reviewer aliases and **all observations and prior runs** in the shared file. The server reconstructs every assessment, validates the chain, and checks that an update includes the current version as an unchanged prefix. Uploads that collide with an intervening change are rejected. Open the current team version to resolve a conflict. An authenticated publisher and timestamp identify the latest cloud write. The reviewer's alias inside an imported contract remains self-declared. Removing access or deleting a cloud review cannot remove copies already saved to another device.

### Application limits

The backend permits 20 teams per deployment, 8 memberships per user, 16 members and 10 active invitation links per team. A team holds up to 20 reviews of 256 KiB each. A review permits 80 comments of up to 1,000 characters each. Summary queries omit evidence. Opening a specific review subscribes to its evidence and discussion. These limits bound application data. Confirm actual free-tier usage and billing settings separately before enabling a cloud deployment.

## Verify offline

After installing the [local Convex backend](../docs/convex.md) and repository dependencies, run these commands from the repository root.

```sh
node --import tsx tests/team.integration.ts
node --import tsx tests/team.integration.ts --test-provider
node --import tsx tests/team.integration.ts --browser
```

Each command starts a fresh database on loopback, checks its randomly generated instance name and runs only the team functions. The runner copies specific source files into a temporary directory that is removed on exit. It does not load the application's deployment settings or any user's account credentials.

The first test uses the official CLI's `--identity` with synthetic users and `--watch` for a reactive update. It exercises role enforcement, invite consumption and revocation, competing writes, disabled Sentry access, comments, leaving a team and deleting an empty team. The second replaces the auth configuration **only in the temporary test project** with a [local JWT provider](https://docs.convex.dev/auth/advanced/custom-jwt) using ephemeral keys. It verifies two distinct signed identities. Neither test signs in to WorkOS or contacts Sentry.

For the first browser run, prepare the guided application assets with `npm run build:pages` if `hosted/generated/` is missing. The third command exercises the team UI in two fresh Chrome profiles. The browser test uses an in-memory Vite build, two signed synthetic identities and real Convex WebSocket connections to that temporary instance. It verifies the difference between private local work and an explicitly shared review. Screenshots in `test-results/collaboration/` carry a synthetic identity label. They do not verify real WorkOS sign-in. No test provider is included in a normal build.
