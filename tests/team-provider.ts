// A throwaway issuer for the loopback browser test only. See
// https://docs.convex.dev/auth/advanced/custom-jwt for data-URI JWKS support.
// It has no relation to any real identity provider or WorkOS application.
import { generateKeyPairSync, sign } from "node:crypto";

function encodeJson(input: unknown) {
  return Buffer.from(JSON.stringify(input)).toString("base64url");
}
export function fixtureProvider(instance: string) {
  const issuer = "https://decision-firewall.test";
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const alg = "RS256";
  const kid = "ephemeral";
  const keys = [
    { ...publicKey.export({ format: "jwk" }), use: "sig", alg, kid },
  ];
  const jwks =
    "data:text/plain;charset=utf-8;base64," +
    Buffer.from(JSON.stringify({ keys })).toString("base64");
  const config = {
    providers: [
      {
        type: "customJwt",
        issuer,
        applicationID: instance,
        algorithm: alg,
        jwks,
      },
    ],
  };
  function identity(name: "Avery" | "Riley") {
    const now = Math.floor(Date.now() / 1000);
    const claims = {
      iss: issuer,
      aud: instance,
      sub: name === "Avery" ? "team_fixture_00000001" : "team_fixture_00000002",
      name,
      iat: now,
      exp: now + 300,
    };
    const content =
      encodeJson({ alg, kid, typ: "JWT" }) + "." + encodeJson(claims);
    return (
      content +
      "." +
      sign("RSA-SHA256", Buffer.from(content), privateKey).toString("base64url")
    );
  }
  return { config, owner: identity("Avery"), editor: identity("Riley") };
}
