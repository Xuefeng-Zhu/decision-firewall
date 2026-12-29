import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  cloudSettings,
  loginResponse,
  pendingLogin,
  returnRoute,
  teamRoute,
} from "../src/cloud-config.ts";

const env = {
  VITE_WORKOS_CLIENT_ID: "client_example123",
  VITE_CONVEX_URL: "https://example-123.convex.cloud",
};
const appRoot = "https://example.invalid/decision-firewall/";
const invite = "#join/" + "ab".repeat(32);
const nonce = "10000000-b88c-407d-a8f3-de8560ede3b1";

test("local builds need no credentials and partial cloud settings fail closed", () => {
  assert.equal(cloudSettings({}, appRoot), null);
  for (const invalid of [
    { VITE_WORKOS_CLIENT_ID: env.VITE_WORKOS_CLIENT_ID },
    { ...env, VITE_WORKOS_CLIENT_ID: "secret_instead_of_client_id" },
    { ...env, VITE_CONVEX_URL: "https://deployment.convex.cloud.invalid" },
    { ...env, VITE_CONVEX_URL: "https://example.convex.cloud/?token=omitted" },
    { ...env, VITE_CONVEX_URL: "http://127.0.0.1:3410" },
    { ...env, VITE_WORKOS_API_HOSTNAME: "https://host.invalid/callback" },
  ])
    assert.throws(() => cloudSettings(invalid, appRoot));
  const config = cloudSettings(env, appRoot + "?login=1" + invite);
  assert.equal(config?.redirectUri, appRoot);
  assert(config?.devMode);
  assert.equal(config.apiHostname, "api.workos.com");
  assert.equal(
    cloudSettings(
      { ...env, VITE_WORKOS_API_HOSTNAME: "auth.example.invalid" },
      appRoot,
    )?.devMode,
    false,
  );
  assert.equal(
    cloudSettings(
      { ...env, VITE_CONVEX_URL: "http://127.0.0.1:3210" },
      "http://localhost:4318/",
    )?.convexUrl,
    "http://127.0.0.1:3210",
  );
});

test("only team and exact invitation hashes opt in to remote session checks", () => {
  assert(teamRoute(invite));
  assert(teamRoute("#teams"));
  const deepLink = "#teams/" + "a".repeat(32) + "/" + nonce;
  assert.equal(returnRoute(deepLink), deepLink);
  assert.equal(returnRoute(deepLink + "?next=outside"), "#teams");
  for (const path of [
    "",
    "#guided",
    "#study",
    "#reviews",
    "#incident",
    "#new",
    "#review/123",
    "#join/abc",
    invite + "/outside",
    "https://other.invalid/",
    "//example.invalid",
  ]) {
    assert.equal(teamRoute(path), false);
    assert.equal(returnRoute(path), "#teams");
  }
  assert.equal(
    loginResponse(new URLSearchParams("login=1"), null, 0).kind,
    "login",
  );
  assert.equal(loginResponse(new URLSearchParams(), null, 0).kind, "ordinary");
});

test("the OAuth response references only a tab nonce and restores a local invitation once validated", () => {
  const pending = pendingLogin(invite, nonce, 100);
  const callback = new URLSearchParams({
    code: "code-for-local-test",
    state: JSON.stringify(nonce),
  });
  assert.deepEqual(loginResponse(callback, pending, 200), {
    kind: "exchange",
    route: invite,
  });
  assert.deepEqual(
    loginResponse(
      callback,
      pendingLogin("https://other.invalid", nonce, 100),
      200,
    ),
    { kind: "exchange", route: "#teams" },
  );
  assert.equal(loginResponse(callback, pending, 900101).kind, "failure");
  for (const mismatch of [
    null,
    "invalid",
    pendingLogin(invite, nonce + "x", 100),
  ])
    assert.deepEqual(loginResponse(callback, mismatch, 200), {
      kind: "failure",
      route: "#teams",
    });
  callback.append("code", "duplicate");
  assert.equal(loginResponse(callback, pending, 200).kind, "failure");
  callback.delete("code");
  callback.set("error", "access_denied");
  assert.deepEqual(loginResponse(callback, pending, 200), {
    kind: "failure",
    route: invite,
  });
  callback.set("state", JSON.stringify({ route: "https://other.invalid" }));
  assert.deepEqual(loginResponse(callback, pending, 200), {
    kind: "failure",
    route: "#teams",
  });
});

// Explicit opt-in. Build an in-memory test host and intercept every request.
// No WorkOS account, Convex server or real credentials are involved.
async function authProbe(refresh = false) {
  const { build } = await import("vite");
  const { chromium } = await import("playwright");
  const host = "http://127.0.0.1/decision-firewall/";
  const entry = resolve("src/df-virtual-test-entry.tsx");
  const authStub = resolve("src/df-virtual-authkit.tsx");
  const wireStub = resolve("src/df-virtual-transport.ts");
  const built = await build({
    configFile: false,
    envDir: false,
    base: "/decision-firewall/",
    logLevel: "error",
    define: {
      "import.meta.env.VITE_WORKOS_CLIENT_ID": JSON.stringify(
        env.VITE_WORKOS_CLIENT_ID,
      ),
      "import.meta.env.VITE_WORKOS_API_HOSTNAME": '""',
      "import.meta.env.VITE_CONVEX_URL": JSON.stringify(env.VITE_CONVEX_URL),
    },
    plugins: [
      {
        name: "auth-test-entry",
        enforce: "pre",
        resolveId(id, importer) {
          if (refresh && importer?.endsWith("/cloud-auth.tsx")) {
            if (id === "@workos-inc/authkit-react") return authStub;
            if (id === "convex/react") return wireStub;
          }
          if (id === entry) return entry;
        },
        load(id) {
          if (id === authStub) return authFixture;
          if (id === wireStub) return transportFixture;
          if (id === entry)
            return [
              'import React from "react";',
              'import {createRoot} from "react-dom/client";',
              'import {CloudProvider,useSession} from "./cloud-auth";',
              refresh
                ? identityProbe
                : 'function Probe(){ const session = useSession();return <><a href="#teams">Teams</a><button disabled={session.loading} onClick={session.signIn}>Login</button><button disabled={session.loading} onClick={session.signUp}>Signup</button><output>{session.error || (session.user ? "Signed in":"Signed out")}</output></> }',
              'createRoot(document.getElementById("root")).render(<CloudProvider><Probe/></CloudProvider>)',
            ].join("\n");
        },
      },
    ],
    build: { write: false, rollupOptions: { input: entry } },
  });
  if (Array.isArray(built) || !("output" in built))
    throw new Error("Expected one browser build");
  const bundle = built.output.find(
    (chunk) => chunk.type === "chunk" && chunk.isEntry,
  );
  assert(bundle && bundle.type === "chunk");
  const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const browser = await chromium.launch({
    executablePath:
      process.env.DF_CHROMIUM || (existsSync(chrome) ? chrome : undefined),
  });
  const page = await browser.newPage({ serviceWorkers: "block" });
  page.setDefaultTimeout(6000);
  const unexpected: string[] = [];
  await page.routeWebSocket("**/*", (ws) => {
    unexpected.push("socket");
    return ws.close();
  });
  page.on("pageerror", (e) => unexpected.push(e.message));
  return { host, browser, page, unexpected, bundle };
}

if (process.env.DF_TEST_AUTH_BROWSER === "1")
  test("AuthKit SDK prepares hosted PKCE navigation, cancellation and retry without leaking the invite", async () => {
    const { host, browser, page, unexpected, bundle } = await authProbe();
    try {
      const outbound: URL[] = [];
      const verifierRequests: string[] = [];

      await page.route("**/*", (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.href === host + "entry.js")
          return route.fulfill({
            contentType: "text/javascript",
            body: bundle.code,
          });
        if (url.origin === new URL(host).origin)
          return route.fulfill({
            contentType: "text/html",
            body: '<div id="root"></div><script type="module" src="./entry.js"></script>',
          });
        if (url.origin === "https://api.workos.com") {
          if (url.pathname === "/user_management/authorize") {
            outbound.push(url);
            return route.fulfill({
              contentType: "text/html",
              body: "<p>Intercepted redirect</p>",
            });
          }
          if (
            url.pathname === "/user_management/authenticate" &&
            request.method() === "POST"
          ) {
            // Refuse the synthetic code at the browser boundary. Never send it.
            const body = request.postData() || "";
            assert(!body.includes(invite.slice(6)));
            verifierRequests.push(url.pathname);
            return route.fulfill({
              status: 400,
              json: {
                error: "invalid_grant",
                error_description: "Synthetic rejection",
              },
              headers: {
                "access-control-allow-origin": new URL(host).origin,
                "access-control-allow-credentials": "true",
              },
            });
          }
        }
        unexpected.push(url.hostname + url.pathname);
        return route.abort();
      });
      // Count reads, never inspect contents of storage. AuthKit must not start
      // on an unrelated landing page, even with the cloud feature configured.
      await page.addInitScript(() => {
        const original = Storage.prototype.getItem;
        Storage.prototype.getItem = function (key: string) {
          if (this === localStorage && key.startsWith("workos:"))
            document.documentElement?.setAttribute("data-session-read", "yes");
          return original.call(this, key);
        };
      });
      await page.goto(host + "#guided");
      await page.getByText("Signed out").waitFor();
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      assert.equal(
        await page.locator("html").getAttribute("data-session-read"),
        null,
      );
      await page.getByText("Teams").click();
      await page.locator("html[data-session-read]").waitFor();
      await page.goto(host + invite);
      await page.getByText("Login").click();
      await page.getByText("Intercepted redirect").waitFor();
      assert.equal(outbound.length, 1);
      const params = outbound[0].searchParams;
      assert.equal(params.get("client_id"), env.VITE_WORKOS_CLIENT_ID);
      assert.equal(params.get("redirect_uri"), host);
      assert.equal(params.get("code_challenge_method"), "S256");
      assert(params.has("code_challenge"));
      assert(!outbound[0].href.includes(invite.slice(6)));
      assert.match(JSON.parse(params.get("state")!), /^[a-f0-9-]{36}$/);
      await page.goto(
        host +
          "?" +
          new URLSearchParams({
            error: "access_denied",
            state: params.get("state")!,
          }),
      );
      await page.getByText(/cancelled or expired/).waitFor();
      assert.equal(page.url(), host + invite);
      await page.getByText("Signup").click();
      await page.getByText("Intercepted redirect").waitFor();
      assert.equal(outbound.length, 2);
      assert.equal(outbound[1].searchParams.get("screen_hint"), "sign-up");
      assert(!outbound[1].href.includes(invite.slice(6)));
      const failure =
        host +
        "?" +
        new URLSearchParams({
          code: "synthetic-code",
          state: outbound[1].searchParams.get("state")!,
        });
      await page.goto(failure);
      await page.getByText(/could not be completed/).waitFor();
      assert.equal(page.url(), host + invite);
      assert.equal(verifierRequests.length, 1);
      await page.goto(failure);
      await page.getByText(/cancelled or expired/).waitFor();
      assert.equal(page.url(), host + "#teams");
      assert.equal(verifierRequests.length, 1);
      assert.deepEqual(unexpected, []);
    } finally {
      await browser.close();
    }
  });

// Exercise the application hook inside the real ConvexProviderWithAuth.
// Only the identity provider and socket transport are in-memory doubles.
// These modules exist solely inside the test's virtual Vite build.
const authFixture = `
  import React, {createContext, useCallback, useContext, useState} from "react";
  const Context = createContext(null);
  export function useAuth(){ return useContext(Context); }
  export function AuthKitProvider({children}){
    const [user, change] = useState({id:"first", firstName:"Original"});
    const getAccessToken=useCallback(async ({forceRefresh})=>{
      if(forceRefresh)change(previous=>({...previous,firstName:"Refreshed"}));
      return "local-placeholder";
    },[]);
    return <Context.Provider value={{isLoading:false, user, getAccessToken}}>
      <button onClick={()=>window.refresh()}>Refresh</button>
      <button onClick={()=>change({id:"second", firstName:"Other account"})}>Switch</button>
      {children}
    </Context.Provider>
  }`;
const transportFixture = `
  export {ConvexProviderWithAuth, useConvexAuth} from "convex/react";
  window.changes = [];
  export class ConvexReactClient {
    setAuth(fetchToken, confirm){
      window.changes.push("set");
      window.refresh=()=>fetchToken({forceRefreshToken:true});
      confirm(true);
    }
    clearAuth(){window.changes.push("clear")}
  }`;
const identityProbe = `
  function Probe(){
    const session = useSession();
    // Wait for React's committed effects, including Convex's subscriptions.
    React.useEffect(()=>{
      if(session.user)document.body.dataset.committed=session.user.firstName;
    },[session.user]);
    return <output>{session.user?.firstName}</output>
  }`;

if (process.env.DF_TEST_AUTH_BROWSER === "1")
  test("same-subject AuthKit refresh keeps Convex auth stable while an account switch rebinds it", async () => {
    const { host, browser, page, unexpected, bundle } = await authProbe(true);
    try {
      await page.route("**/*", (route) => {
        const url = route.request().url();
        if (url === host + "entry.js")
          return route.fulfill({
            contentType: "text/javascript",
            body: bundle.code,
          });
        if (url === host)
          return route.fulfill({
            contentType: "text/html",
            body: '<div id="root"></div><script type="module" src="./entry.js"></script>',
          });
        unexpected.push(new URL(url).origin);
        return route.abort();
      });
      const committed = async (name: string) => {
        await page.locator('body[data-committed="' + name + '"]').waitFor();
        assert.equal(await page.locator("output").textContent(), name);
        return page.evaluate(
          () => (window as Window & { changes?: string[] }).changes,
        );
      };
      await page.goto(host + "#teams");
      assert.deepEqual(await committed("Original"), ["set"]);
      await page.getByRole("button", { name: "Refresh" }).click();
      assert.deepEqual(await committed("Refreshed"), ["set"]);
      await page.getByRole("button", { name: "Switch" }).click();
      assert.deepEqual(await committed("Other account"), [
        "set",
        "clear",
        "set",
      ]);
      assert.deepEqual(unexpected, []);
    } finally {
      await browser.close();
    }
  });
