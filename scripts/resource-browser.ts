// Exercise the shared navigation against a static Pages build in fresh tabs.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { AxeBuilder } from "@axe-core/playwright";
import { chromium, type Page } from "playwright";

const base = new URL(process.argv[2]);
assert(/^https?:$/.test(base.protocol) && base.href.endsWith("/"));
const folder = "test-results/resources";
await mkdir(folder, { recursive: true });
const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await chromium.launch({
  executablePath:
    process.env.DF_CHROMIUM || (existsSync(chrome) ? chrome : undefined),
});
const issues: string[] = [];
let scans = 0;
let requests = 0;

async function inspect(page: Page, step: string) {
  const name = step + "-" + page.viewportSize()!.width;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: join(folder, name + ".png"),
    fullPage: step !== "guided",
    animations: "disabled",
  });
  const overflow = await page.evaluate(() =>
    [
      document.documentElement,
      document.body,
      ...document.querySelectorAll(
        ".df-desk, .df-side, .df-bar, .df-work, main, .lane, .flash-grid, .flash-row, dialog[open], .guided, .guided-controls",
      ),
    ]
      .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 2)
      .map((el) => [
        el.className || el.tagName,
        el.clientWidth,
        el.scrollWidth,
      ]),
  );
  if (overflow.length)
    issues.push(name + " overflow " + JSON.stringify(overflow));
  const report = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  for (const rule of report.violations)
    for (const node of rule.nodes)
      issues.push(
        name + " " + rule.id + " " + node.target + " " + node.failureSummary,
      );
  scans++;
  console.log("Checked", name);
}

const labels = {
  reviews: "Reviews",
  guided: "Guided review",
  study: "Memory study",
};
type Link = keyof typeof labels;

async function run(width: number) {
  const mobile = width <= 920;
  const ctx = await browser.newContext({
    viewport: { width, height: mobile ? 810 : 960 },
    serviceWorkers: "block",
    reducedMotion: "reduce",
    locale: "en-US",
  });
  try {
    await ctx.route("**/*", (route) => {
      const req = route.request();
      if (req.method() === "GET" && req.url().startsWith(base.href)) {
        requests++;
        return route.continue();
      }
      issues.push(
        "Blocked " + req.method() + " " + new URL(req.url()).pathname,
      );
      return route.abort();
    });
    await ctx.routeWebSocket("**/*", (socket) => {
      issues.push("Unexpected WebSocket");
      return socket.close();
    });
    ctx.on("response", (res) => {
      if (res.status() >= 400 || !res.url().startsWith(base.href))
        issues.push(res.status() + " " + new URL(res.url()).pathname);
    });

    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => issues.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") issues.push(msg.text());
    });
    const nav = page.locator(".df-side nav");
    const menu = page.getByRole("button", { name: "Navigation", exact: true });
    const guide = page.getByRole("dialog", { name: "Guided review" });
    async function visit(link: Link) {
      if (mobile) {
        await menu.click();
        assert.equal(await menu.getAttribute("aria-expanded"), "true");
      }
      const item = nav.getByRole("link", { name: labels[link], exact: true });
      assert.equal(await item.getAttribute("href"), "#" + link);
      await item.click();
    }

    async function check(link: Link) {
      const route = link === "guided" ? "incident" : link;
      await page.waitForURL(base.href + "#" + route);
      await guide.waitFor({ state: "hidden" });
      if (link === "guided") await page.locator(".comparison").waitFor();
      else if (link === "study") {
        const rows = page.locator(".flash-study .flash-row");
        await rows.first().waitFor();
        assert.equal(await rows.count(), 11);
      } else {
        await page
          .getByRole("heading", { name: "Reviews", level: 1, exact: true })
          .waitFor();
      }
      assert.equal(await page.locator(".df-desk").count(), 1);
      assert.equal(await page.locator(".df-desk .df-side:visible").count(), 1);
      assert.equal(await page.locator(".df-desk .df-bar:visible").count(), 1);
      assert.equal(await page.locator(".df-bar b").innerText(), labels[link]);
      assert.equal(await page.locator("main:visible").count(), 1);
      assert.equal(
        await page.locator(".df-work main:visible h1:visible").count(),
        1,
      );
      assert.equal(
        await page.locator("header .wrap.bar, nav.pages").count(),
        0,
      );
      assert.equal(await nav.count(), 1);
      assert.equal(
        await nav.locator('[aria-current="page"]').getAttribute("href"),
        "#" + link,
      );
      assert.equal(await menu.isVisible(), mobile);
      assert.equal(await nav.isVisible(), !mobile);
      if (mobile)
        assert.equal(await menu.getAttribute("aria-expanded"), "false");
    }

    await page.goto(base.href + "#reviews");
    await check("reviews");
    if (mobile) {
      await menu.press("Enter");
      await page.keyboard.press("Tab");
      assert(await nav.evaluate((n) => n.contains(document.activeElement)));
      await page.keyboard.press("Escape");
      await nav.waitFor({ state: "hidden" });
      assert(await menu.evaluate((m) => m === document.activeElement));
    }
    await visit("guided");
    await guide.waitFor();
    assert.match(await guide.innerText(), /HTTP 500.*DuplicateOrderError/);
    assert(await guide.evaluate((d) => d.matches(":modal")));
    await inspect(page, "guided");
    await page.keyboard.press("Escape");
    await check("guided");
    await inspect(page, "incident");

    // An already mounted incident view must respond to another sidebar click.
    await visit("guided");
    await guide.waitFor();
    await page.goBack();
    await check("guided");
    await page.goForward();
    await guide.getByRole("button", { name: "Close", exact: true }).click();
    await check("guided");
    await visit("study");
    await check("study");
    await inspect(page, "study");
    await page.goBack();
    await check("guided");
    await page.goForward();
    await check("study");
    await page.reload();
    await check("study");
    await visit("reviews");
    await check("reviews");

    if (width === 320) {
      await page.goto(base.href + "#guided/");
      await guide.getByRole("button", { name: "Close", exact: true }).click();
      await check("guided");

      // Simulate an open tab asking for a retired module after a new release.
      const stale = await ctx.newPage();
      stale.on("pageerror", (e) => issues.push(e.message));
      let loads = 0;
      stale.on("request", (request) => {
        if (request.resourceType() === "document") loads++;
      });
      const module = base.href + "assets/Study-*.js";
      await stale.route(module, (route) => route.abort());
      await stale.goto(base.href + "#reviews");
      await stale.getByRole("button", { name: "Navigation" }).click();
      await stale.getByRole("link", { name: "Memory study" }).click();
      const reload = stale.getByRole("button", { name: "Reload page" });
      await reload.waitFor();
      assert.equal(loads, 1);
      await inspect(stale, "recovery");
      await stale.unroute(module);
      await reload.click();
      await stale.locator(".flash-row").first().waitFor();
      assert.equal(loads, 2);
      assert.equal(stale.url(), base.href + "#study");
    }
  } finally {
    await ctx.close();
  }
}

try {
  for (const width of [1440, 320, 768, 1024, 1280]) await run(width);
  assert.deepEqual(issues, []);
  console.log(
    "Workspace navigation PASS · 5 widths · guided reopen, study, history and reload ·",
    scans,
    "axe scans ·",
    requests,
    "GET requests",
  );
} finally {
  await browser.close();
}
