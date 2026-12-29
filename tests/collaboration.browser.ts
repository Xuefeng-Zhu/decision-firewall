// Invoked only by tests/team.integration.ts --browser. There is no test code
// in the Pages build and the browser never receives the backend admin key.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { readFile, mkdir } from "node:fs/promises";
import { resolve, join, extname } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { AxeBuilder } from "@axe-core/playwright";
import { chromium, type Page } from "playwright";
import { ConvexHttpClient } from "convex/browser";
import { teamApi } from "../teams/api.ts";
import { readCase } from "../shared/cases.ts";

const {
  DF_TEAM_URL: url,
  DF_TEAM_OWNER_TOKEN: owner,
  DF_TEAM_EDITOR_TOKEN: editor,
  DF_TEAM_FIXTURE_INSTANCE: instance,
} = process.env;
assert(
  url &&
    /^http:\/\/127\.0\.0\.1:\d+$/.test(url) &&
    owner &&
    editor &&
    owner !== editor &&
    instance &&
    /^dfteam[0-9a-f]{12}$/.test(instance),
  "Use node --import tsx tests/team.integration.ts --browser",
);
const origin = url;
const running = await fetch(origin + "/instance_name", {
  redirect: "error",
  signal: AbortSignal.timeout(1000),
});
assert(
  running.ok && (await running.text()) === instance,
  "Unexpected test deployment.",
);
const server = new ConvexHttpClient(origin, { logger: false });
server.setAuth(owner);
assert.deepEqual(await server.query(teamApi.list, {}), []);

const folder = "test-results/collaboration";
await mkdir(folder, { recursive: true });
// Serve an in-memory build inside two separate browser profiles. Only the
// sign-in provider is substituted. Routes, components and synchronization use
// the same application modules as the real site.
const base = "/decision-firewall/";

const result = await build({
  configFile: false,
  envDir: false,
  envPrefix: [],
  mode: "pages",
  base,
  plugins: [react()],
  logLevel: "error",
  resolve: {
    alias: [
      {
        find: /^\.\/cloud-auth(?:\.tsx)?$/,
        replacement: resolve("tests/team-session.tsx"),
      },
    ],
  },
  build: { write: false, assetsInlineLimit: 0 },
});
assert(!Array.isArray(result) && "output" in result);
const assets = new Map<string, Buffer>();
for (const item of result.output) {
  const body = Buffer.from(item.type === "chunk" ? item.code : item.source);
  assert(
    !body.includes(owner) && !body.includes(editor),
    "Test configuration must not be embedded in any asset.",
  );
  assets.set(item.fileName, body);
}
assets.set("mark.svg", await readFile("public/mark.svg"));
const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".svg": "image/svg+xml",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
};
// Serve the actual main document on loopback so Chrome can validate its
// address space before allowing the loopback WebSocket. This server only
// serves the compiled assets. It never exposes session data.
const frontend = createServer((req, res) => {
  const key = req.url?.startsWith(base)
    ? req.url.slice(base.length) || "index.html"
    : "";
  const body = assets.get(key);
  if (req.method !== "GET" || !body) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, {
    "Content-Type": mime[extname(key)] || "application/octet-stream",
    "Cache-Control": "no-store",
    "Content-Security-Policy":
      "default-src 'self'; connect-src 'self' " +
      origin.replace("http:", "ws:") +
      "; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'",
  });
  res.end(body);
});
frontend.listen(0, "127.0.0.1");
await once(frontend, "listening");
const address = frontend.address();
assert(address && typeof address !== "string");
const site = "http://127.0.0.1:" + address.port + base;
const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await chromium.launch({
  executablePath:
    process.env.DF_CHROMIUM || (existsSync(chrome) ? chrome : undefined),
});
const errors: string[] = [];
let scans = 0,
  websockets = 0;
let editorOffline = false;
let disconnectEditor: (() => Promise<void>) | undefined;
async function profile(name: "Avery" | "Riley", token: string, width: number) {
  const ctx = await browser.newContext({
    viewport: { width, height: 945 },
    reducedMotion: "reduce",
    locale: "en-US",
    serviceWorkers: "block",
  });
  await ctx.routeWebSocket("**/*", (socket) => {
    if (new URL(socket.url()).origin !== origin.replace("http:", "ws:")) {
      errors.push("Unexpected WebSocket destination");
      return socket.close();
    }
    websockets++;
    const outage = { code: 4001, reason: "Temporary test outage" };
    if (name === "Riley" && editorOffline) return socket.close(outage);
    const upstream = socket.connectToServer();
    if (name === "Riley")
      disconnectEditor = async () => {
        await socket.close(outage);
        await upstream.close(outage);
      };
  });
  await ctx.route("**/*", async (route) => {
    const req = route.request();
    const requestUrl = new URL(req.url());
    if (req.method() === "GET" && req.url().startsWith(site)) {
      const key = requestUrl.pathname.slice(base.length) || "index.html";
      if (key === "fixture-identity")
        return route.fulfill({
          json: { name, url: origin, token },
          headers: { "Cache-Control": "no-store" },
        });
      if (assets.has(key)) return route.continue();
    }
    errors.push(
      "Unexpected HTTP request " + req.method() + " " + requestUrl.pathname,
    );
    return route.abort();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return page;
}

const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
async function inspect(p: Page, name: string) {
  await p.evaluate(() => document.fonts.ready);
  const tag = name + "-" + p.viewportSize()!.width;
  await p.screenshot({ path: join(folder, tag + ".png"), fullPage: true });
  assert(
    await p.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    "Page overflow at " + tag,
  );
  const result = await new AxeBuilder({ page: p })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  for (const violation of result.violations)
    for (const node of violation.nodes)
      errors.push(
        tag +
          " " +
          violation.id +
          " " +
          node.target +
          " " +
          node.failureSummary,
      );
  scans++;
  console.log("Checked", tag);
}

async function createLocal(p: Page) {
  await p.goto(site + "#reviews");
  await p.getByRole("button", { name: /Reserve credits once/ }).click();
  await p.getByLabel("Reviewer", { exact: true }).fill("Local reviewer");
  await p.getByRole("checkbox").check();
  await button(p, "Approve contract").click();
  await button(p, "Run checks").click();
  await p.getByRole("heading", { name: "Check results" }).waitFor();
  await p.getByText("Failed", { exact: true }).first().waitFor();
  await p.getByText("Passed", { exact: true }).first().waitFor();
}
async function openReviews(p: Page) {
  await p.getByLabel("Team reviews", { exact: true }).click();
}
async function until(predicate: () => Promise<boolean>, reason: string) {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (await predicate()) return;
    await delay(100);
  }
  throw new Error(reason);
}

try {
  const a = await profile("Avery", owner, 1440);
  const b = await profile("Riley", editor, 375);
  await createLocal(a);
  await a.goto(site + "#teams");
  await a.getByLabel("Team name", { exact: true }).fill("Fulfillment QA");
  await button(a, "Create team").click();
  await button(a, "Sentry").click();
  await a.getByText(/Live lookup is not configured/).waitFor();
  assert.equal(await button(a, "Look up event").count(), 0);
  await inspect(a, "sentry-unconfigured");
  await button(a, "Members").click();
  await inspect(a, "members");
  const [team] = await server.query(teamApi.list, {});
  assert.equal(team.role, "owner");
  const scope = { teamId: team.id };
  assert.deepEqual(
    (await server.query(teamApi.detail, scope)).reviews,
    [],
    "Private local reviews should not be uploaded on team creation.",
  );
  await a
    .getByRole("combobox", { name: "Invite role", exact: true })
    .selectOption("editor");
  await button(a, "Create link").click();
  const link = await a
    .getByRole("textbox", { name: "Invitation link", exact: true })
    .inputValue();
  assert(
    link.startsWith(site + "#join/") &&
      /^#join\/[0-9a-f]{64}$/.test(new URL(link).hash),
    "Invite must stay in the URL fragment.",
  );
  await b.goto(link);
  await b.waitForURL(site + "#join");
  await button(b, "Join team").click();
  await until(
    async () =>
      (await server.query(teamApi.detail, scope)).members.length === 2,
    "Second browser did not join",
  );
  await a.getByText(/Riley/).first().waitFor();
  await a
    .getByRole("textbox", { name: "Invitation link", exact: true })
    .waitFor({ state: "hidden" });
  await openReviews(a);
  await openReviews(b);
  assert(
    !b.url().includes("#join/"),
    "Invite should no longer be present in the URL.",
  );
  await button(a, "Share local review").click();
  const select = a.getByRole("combobox", { name: "Local review", exact: true });
  const option = select.getByRole("option", { name: /Reserve credits once/ });
  await option.waitFor({ state: "attached" });
  await select.selectOption((await option.getAttribute("value")) || "");
  assert(
    await button(a, "Share review").isDisabled(),
    "Publication requires an explicit confirmation.",
  );
  await a.getByRole("checkbox").check();
  await inspect(a, "sharing");
  await button(a, "Share review").click();
  await a.getByLabel("Comment", { exact: true }).waitFor();
  const remote = b.getByText("Reserve credits once", { exact: true }).first();
  await remote.waitFor();
  await inspect(b, "synced");
  await remote.click();
  // Simulate a delayed acknowledgement while the editor writes another note.
  const comment = b.getByRole("textbox", { name: "Comment", exact: true });
  await b.getByText("Synced", { exact: true }).waitFor();
  assert(disconnectEditor);
  editorOffline = true;
  await disconnectEditor();
  await b.getByText("Reconnecting…", { exact: true }).waitFor();
  await comment.fill("A second credit hold is still visible.");
  await button(b, "Post comment").click();
  const nextDraft = "Keep this draft local.";
  await comment.fill(nextDraft);
  await inspect(b, "pending-comment");
  editorOffline = false;
  await a
    .getByText("A second credit hold is still visible.", { exact: true })
    .waitFor({ timeout: 24000 });
  await b.getByText("Synced", { exact: true }).waitFor();
  await until(
    () => button(b, "Post comment").isEnabled(),
    "Posting the first comment cleared the new draft.",
  );
  assert.equal(await comment.inputValue(), nextDraft);
  await comment.fill("");
  await inspect(a, "discussion");
  await inspect(b, "discussion");
  const before = await server.query(teamApi.detail, scope);
  assert.equal(before.reviews.length, 1);
  const key = { ...scope, reviewId: before.reviews[0].id };
  const initial = await server.query(teamApi.review, key);
  assert.equal(initial.comments.length, 1);
  assert.match(initial.comments[0].author, /Riley/);
  const original = await readCase(initial.json);
  assert.equal(original.runs.length, 1);
  assert.deepEqual(
    original.runs[0].candidates.map((c) => c.assessment.verdict),
    ["failed", "passed"],
  );
  // Leave a draft open while the editor publishes a competing run.
  await button(a, "Run again").click();
  await button(a, "Run checks").waitFor();
  await button(b, "Run again").click();
  await button(b, "Run checks").click();
  await until(
    async () =>
      (await server.query(teamApi.detail, scope)).reviews[0].runs === 2,
    "Editor comparison did not reach the cloud workspace.",
  );
  const updated = await server.query(teamApi.review, key);
  const verified = await readCase(updated.json);
  assert.notEqual(updated.head, initial.head);
  assert.equal(verified.runs.length, 2);
  assert.deepEqual(verified.runs[0], original.runs[0]);
  assert.deepEqual(verified.revisions, original.revisions);
  await a.getByText(/Another member has updated this review/).waitFor();
  await inspect(a, "concurrent-draft");
  await button(a, "Run checks").click();
  await a.getByText(/The shared review changed/).waitFor();
  assert.equal((await server.query(teamApi.review, key)).head, updated.head);
  await button(a, "Back to shared review").click();
  await a
    .getByText(/Shared review · 2 runs/)
    .first()
    .waitFor();
  await a.reload();
  await a
    .getByText("A second credit hold is still visible.", { exact: true })
    .waitFor();
  await inspect(a, "saved");
  const dashboard = site + "#teams/" + team.id;
  await a.goto(dashboard);
  await b.goto(dashboard);
  await button(b, "Share local review").waitFor();
  await button(a, "Members").click();
  await a
    .getByRole("combobox", { name: /Role for Riley/ })
    .selectOption("viewer");
  await b
    .getByText(/viewer .*members/)
    .first()
    .waitFor();
  await button(b, "Share local review").waitFor({ state: "hidden" });
  assert.equal(await button(b, "Sentry").count(), 0);
  await inspect(b, "viewer");
  await b.getByText("Reserve credits once", { exact: true }).first().click();
  await b.getByLabel("Comment", { exact: true }).waitFor();
  assert.equal(await button(b, "Run again").count(), 0);
  // The team editor's new run must not silently alter the original local copy.
  await a.goto(site + "#reviews");
  await a.getByRole("link", { name: /Reserve credits once/ }).click();
  const exported = a.waitForEvent("download");
  await button(a, "Export review").click();
  const path = await (await exported).path();
  const local = await readCase(await readFile(path, "utf8"));
  assert.deepEqual(local, original);

  const sharedUrl = b.url();
  const viewerNote = "I can read this as a viewer.";
  await b.getByLabel("Comment", { exact: true }).fill(viewerNote);
  await button(b, "Post comment").click();
  await a.goto(sharedUrl);
  await a.getByText(viewerNote, { exact: true }).waitFor();
  await inspect(b, "viewer-room");
  await button(a, "Delete shared review").click();
  await button(a, "Cancel").click();
  assert.equal((await server.query(teamApi.review, key)).comments.length, 2);

  // A removed review must leave the team accessible, even on a deep link.
  await button(a, "Delete shared review").click();
  await button(a, "Delete permanently").click();
  await a.waitForURL(dashboard);
  const deleted = b.getByRole("heading", { name: "Shared review unavailable" });
  await deleted.waitFor();
  assert.equal(await b.getByLabel("Comment", { exact: true }).count(), 0);
  await inspect(b, "viewer-deleted-review");
  await b.reload();
  await deleted.waitFor();
  await b.getByRole("link", { name: "Return to team", exact: true }).click();
  await b.waitForURL(dashboard);
  await b.getByLabel("Team reviews", { exact: true }).waitFor();
  assert.equal((await server.query(teamApi.detail, scope)).reviews.length, 0);

  await button(a, "Members").click();
  const removeTeam = button(a, "Delete empty team");
  assert(
    await removeTeam.isDisabled(),
    "Another member still belongs to this team.",
  );
  a.once("dialog", (dialog) => dialog.accept());
  await button(a, "Remove").click();
  const removed = b.getByRole("heading", { name: "Team unavailable" });
  await removed.waitFor();
  await inspect(b, "viewer-removed");
  await b.reload();
  await removed.waitFor();
  assert.equal((await server.query(teamApi.detail, scope)).members.length, 1);

  // Rejoin using a fresh invitation. Members can leave, owners can only
  // delete a team once both the shared reviews and other members are gone.
  await button(a, "Create link").click();
  const reinvite = a.getByRole("textbox", {
    name: "Invitation link",
    exact: true,
  });
  await reinvite.waitFor();
  await b.goto(await reinvite.inputValue());
  await button(b, "Join team").click();
  await b.waitForURL(dashboard);
  await button(b, "Members").click();
  await inspect(b, "member-leave");
  const leaveTeam = button(b, "Leave team");
  b.once("dialog", (dialog) => dialog.dismiss());
  await leaveTeam.click();
  assert.equal((await server.query(teamApi.detail, scope)).members.length, 2);
  b.once("dialog", (dialog) => dialog.accept());
  await leaveTeam.click();
  await b.waitForURL(site + "#teams");
  await button(b, "Create team").waitFor();
  await until(() => removeTeam.isEnabled(), "Leave did not reach the owner");
  await inspect(a, "empty-team");
  a.once("dialog", (dialog) => dialog.dismiss());
  await removeTeam.click();
  assert.equal((await server.query(teamApi.list, {})).length, 1);
  a.once("dialog", (dialog) => dialog.accept());
  await removeTeam.click();
  await a.waitForURL(site + "#teams");
  await button(a, "Create team").waitFor();
  assert.deepEqual(await server.query(teamApi.list, {}), []);
  assert(websockets >= 2);
  assert.deepEqual(errors, []);
  console.log(
    "Team UI PASS · two synthetic profiles · explicit publication · live comments · reconnect · competing drafts · reload · independent local copy · deletion · role change · removal · rejoin · leave · empty team deletion ·",
    scans,
    "axe scans · loopback only",
  );
} catch (error) {
  const clean = (text: string) =>
    text
      .replaceAll(owner, "[owner]")
      .replaceAll(editor, "[editor]")
      .replace(/[a-f0-9]{64}/g, "[digest]")
      .slice(0, 700);
  console.error("Test issues", websockets, errors.map(clean).slice(0, 4));
  for (const context of browser.contexts())
    for (const page of context.pages())
      console.error(clean(await page.locator("body").innerText()));
  throw error;
} finally {
  await browser.close();
  frontend.close();
}
