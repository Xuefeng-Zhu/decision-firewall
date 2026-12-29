// Only public build settings belong here. Keep API keys out of the browser.
export type CloudSettings = {
  clientId: string;
  convexUrl: string;
  redirectUri: string;
  apiHostname: string;
  devMode: boolean;
};
export type CloudEnvironment = {
  VITE_WORKOS_CLIENT_ID?: string;
  VITE_CONVEX_URL?: string;
  VITE_WORKOS_API_HOSTNAME?: string;
};
const local = (url: URL) =>
  url.hostname === "localhost" || url.hostname === "127.0.0.1";

export function cloudSettings(
  env: CloudEnvironment,
  appRoot: string,
): CloudSettings | null {
  const clientId = env.VITE_WORKOS_CLIENT_ID?.trim() || "";
  const deployment = env.VITE_CONVEX_URL?.trim() || "";
  const domain = env.VITE_WORKOS_API_HOSTNAME?.trim() || "";
  if (!clientId && !deployment && !domain) return null;
  if (!/^client_[a-zA-Z0-9]{6,128}$/.test(clientId))
    throw new Error("Missing or invalid WorkOS public client ID.");
  const apiHostname = domain.toLowerCase() || "api.workos.com";
  if (
    apiHostname.length > 253 ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(
      apiHostname,
    )
  )
    throw new Error("Invalid WorkOS authentication API hostname.");
  const redirect = new URL(appRoot);
  let convex: URL;
  try {
    convex = new URL(deployment);
  } catch {
    throw new Error("Missing or invalid team Convex deployment URL.");
  }
  if (
    redirect.protocol !== "https:" &&
    !(local(redirect) && redirect.protocol === "http:")
  )
    throw new Error("Sign-in requires HTTPS or a loopback development host.");
  if (
    convex.username ||
    convex.password ||
    convex.search ||
    convex.hash ||
    convex.pathname !== "/" ||
    !(
      (convex.protocol === "https:" &&
        !convex.port &&
        /^(?:[a-z0-9-]+\.)+convex\.cloud$/.test(convex.hostname)) ||
      (local(redirect) && local(convex) && convex.protocol === "http:")
    )
  )
    throw new Error("Missing or invalid team Convex deployment URL.");
  return {
    clientId,
    convexUrl: convex.origin,
    apiHostname,
    redirectUri: redirect.origin + redirect.pathname,
    devMode: apiHostname === "api.workos.com",
  };
}

export const pendingKey = (clientId: string) =>
  "decision-firewall:login:" + clientId;

// A join code is a one-time capability. Never include it in OAuth state,
// redirect_uri or any other information sent to the identity provider.
export function returnRoute(hash: string): string {
  if (/^#join\/[a-f0-9]{64}$/.test(hash)) return hash;
  if (
    /^#teams\/[a-z0-9]{16,64}(?:\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})?$/.test(
      hash,
    )
  )
    return hash;
  return "#teams";
}
export function pendingLogin(hash: string, nonce: string, now: number) {
  return JSON.stringify({
    nonce,
    route: returnRoute(hash),
    expires: now + 15 * 60 * 1000,
  });
}
export function loginResponse(
  query: URLSearchParams,
  raw: string | null,
  now: number,
) {
  const failure = { kind: "failure", route: "#teams" } as const;
  if (!query.has("code") && !query.has("error"))
    return {
      kind: query.get("login") === "1" ? "login" : "ordinary",
      route: "#teams",
    } as const;
  if (!raw || query.getAll("state").length !== 1) return failure;
  try {
    const pending = JSON.parse(raw);
    if (
      typeof pending?.nonce !== "string" ||
      pending.nonce.length < 20 ||
      typeof pending.expires !== "number" ||
      pending.expires <= now ||
      pending.expires > now + 15 * 60 * 1000 ||
      JSON.parse(query.get("state")!) !== pending.nonce
    )
      return failure;
    const route =
      typeof pending.route === "string" ? returnRoute(pending.route) : "#teams";
    return {
      kind:
        query.has("error") ||
        !query.get("code") ||
        query.getAll("code").length !== 1
          ? "failure"
          : "exchange",
      route,
    } as const;
  } catch {
    return failure;
  }
}

export function teamRoute(hash: string) {
  return (
    hash === "#teams" ||
    hash.startsWith("#teams/") ||
    returnRoute(hash) !== "#teams"
  );
}
