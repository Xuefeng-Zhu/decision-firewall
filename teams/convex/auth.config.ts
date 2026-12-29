import type { AuthConfig } from "convex/server";

// WorkOS access tokens may use either format described in
// https://docs.convex.dev/auth/authkit/add-to-app. Both pin one application.
const clientId = process.env.WORKOS_CLIENT_ID;
if (!clientId || !/^client_[A-Za-z0-9]+$/.test(clientId))
  throw new Error("Configure WORKOS_CLIENT_ID on the team deployment.");
const jwks = "https://api.workos.com/sso/jwks/" + clientId;
export default {
  providers: [
    {
      type: "customJwt",
      issuer: "https://api.workos.com/",
      algorithm: "RS256",
      jwks,
      applicationID: clientId,
    },
    {
      type: "customJwt",
      issuer: "https://api.workos.com/user_management/" + clientId,
      algorithm: "RS256",
      jwks,
    },
  ],
} satisfies AuthConfig;
