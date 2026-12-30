// End-to-end, no keys. Run after npm run build, or point DF_EXAMPLE_URL
// at a local static candidate or the exact public Pages URL.
import { strict as assert } from "node:assert";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { chromium, type Page, type Locator } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import { createApp } from "../server/http.ts";
import { sqliteStore } from "../server/sqlite.ts";
import { ReviewHub } from "../server/pr.ts";

const problems: string[] = [];
let scans = 0;
const widths = [1376, 768, 390, 320];

async function inspect(page: Page, step: string) {
  const name = step + "-" + page.viewportSize()!.width;
  await page.evaluate(() => document.fonts.ready);
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    "Horizontal overflow at " + name,
  );
  await page.screenshot({
    path: "test-results/example/" + name + ".png",
    fullPage: true,
    animations: "disabled",
  });
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  for (const rule of result.violations)
    for (const node of rule.nodes)
      problems.push(
        name + " " + rule.id + " " + node.target + " " + node.failureSummary,
      );
  scans++;
  console.log("Checked", name);
}

// Follow the actual keyboard order, including any skip link.
async function openExample(page: Page, link: Locator) {
  for (let n = 0; n < 16; n++) {
    await page.keyboard.press("Tab");
    if (await link.evaluate((el) => el === document.activeElement)) {
      assert(
        await link.evaluate(
          (el) =>
            el.matches(":focus-visible") &&
            (getComputedStyle(el).outlineStyle !== "none" ||
              getComputedStyle(el).boxShadow !== "none"),
        ),
        "The example link needs a visible keyboard focus indicator.",
      );
      await page.keyboard.press("Enter");
      return;
    }
  }
  assert.fail("The example link was unreachable by keyboard.");
}

async function watchDemo(page: Page, root: URL) {
  const watch = page.getByRole("button", { name: /^Watch demo/ });
  await watch.waitFor();
  assert.equal(await page.locator("video").count(), 0);
  await watch.press("Enter");
  const dialog = page.getByRole("dialog", { name: "One order, two fixes" });
  await dialog.waitFor();
  assert(
    await dialog.evaluate(
      (d) => d.matches(":modal") && d.scrollWidth <= d.clientWidth,
    ),
  );
  const video = dialog.locator("video");
  await page.waitForFunction(() => {
    const v = document.querySelector("video");
    return v && v.currentTime > 0 && v.videoWidth > 0;
  });
  const movie = await video.evaluate((v: HTMLVideoElement) => {
    v.pause();
    return {
      src: v.currentSrc,
      poster: v.poster,
      seconds: Math.round(v.duration),
      captions: v.querySelector("track")?.src,
    };
  });
  assert.equal(movie.src, new URL("demo.mp4", root).href);
  assert.equal(movie.poster, new URL("demo-cover.png", root).href);
  assert.equal(movie.captions, new URL("demo.vtt", root).href);
  assert.equal(movie.seconds, 85);
  assert.equal(await watch.locator("span").textContent(), "1:25");
  assert.equal(
    await dialog
      .locator("a[download]")
      .evaluate((a: HTMLAnchorElement) => a.href),
    new URL("demo.srt", root).href,
  );
  assert.equal(
    await dialog.getByRole("link", { name: "YouTube" }).getAttribute("href"),
    "https://youtu.be/HwnNiOMcHgY",
  );
  await inspect(page, "demo");
  await page.keyboard.press("Escape");
  await video.waitFor({ state: "detached" });
  assert(await watch.evaluate((el) => document.activeElement === el));
}

async function journey(page: Page, root: URL) {
  page.setDefaultTimeout(10000);
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (e) => {
    if (e.type() === "error") problems.push(e.text());
  });
  page.on("response", (r) => {
    if (r.status() >= 400)
      problems.push(r.status() + " " + new URL(r.url()).pathname);
  });
  const link = (name: string) => page.getByRole("link", { name, exact: true });
  const table = page.getByRole("table", { name: "Order retry checks" });
  async function checkComparison() {
    await table.waitFor();
    assert.equal(page.url(), root.href + "#example");
    const text = await table.innerText();
    assert((text.match(/HTTP 200/g) || []).length >= 2, text);
    assert.match(text, /RCPT-1042-2/);
    assert.match(text, /RCPT-1042(?!-)/);
    const shipmentRows = await table
      .getByRole("row")
      .filter({ hasText: /shipment/i })
      .allInnerTexts();
    assert(
      shipmentRows.some((row) => /\b1\b/.test(row) && /\b2\b/.test(row)),
      "One row should show the single shipment and the duplicate.",
    );
    const jobs = table.getByRole("row").filter({ hasText: "GitHub Actions" });
    const actions =
      "https://github.com/Xuefeng-Zhu/decision-firewall/actions/runs/";
    for (const [name, path] of [
      ["1/3 passed", "52648942011/job/162929130780"],
      ["3/3 passed", "52649116972/job/162929732642"],
    ]) {
      assert.equal(
        await jobs.getByRole("link", { name }).getAttribute("href"),
        actions + path,
      );
    }
    const main = await page.locator("main").innerText();
    for (const label of [
      "Quiet patch",
      "Correct fix",
      "Changes needed",
      "Checks passed",
    ])
      assert(main.includes(label), "Missing " + label);
    assert.equal(await link("Reviews").getAttribute("aria-current"), "page");
  }
  await page.goto(root.href);
  const start = link("Review order example");
  assert.equal(await start.getAttribute("href"), "#example");
  await inspect(page, "entry");
  await openExample(page, start);
  await checkComparison();
  await inspect(page, "comparison");
  await page.reload();
  await checkComparison();

  const trace = page.locator("summary").filter({ hasText: "Trace and code" });
  await trace.press("Enter");
  const details = await page
    .locator("details[open]")
    .filter({ has: trace })
    .innerText();
  assert.match(details, /90e3750c49bc46bf8dd1e80db071a5e0/);
  assert.match(details, /receipt\.conflict/);
  assert.match(details, /receipt\.reuse/);
  await inspect(page, "evidence");
  await trace.press("Space");
  assert.equal(
    await page.locator("details[open]").filter({ has: trace }).count(),
    0,
  );

  await link("Rules").click();
  await link("Compare both fixes").waitFor();
  assert.equal(page.url(), root.href + "#example/rules");
  assert.equal(await link("Rules").getAttribute("aria-current"), "page");
  const rule = await page.locator("main").innerText();
  assert.match(rule, /01MB149B67G0C52NTDDV8NA9EX/);
  assert.match(rule, /Demo reviewer/);
  const source =
    "https://github.com/Xuefeng-Zhu/decision-firewall/blob/4727a4281cde24a0b78feed25bdd01a3dddb41dc/docs/provenance/decision.json#L4";
  assert(
    await page
      .locator('main a[href="' + source + '"]')
      .first()
      .isVisible(),
    "Missing pinned decision link",
  );
  await inspect(page, "rule");
  await page.reload();
  await link("Compare both fixes").click();
  await checkComparison();
  const tools = page.locator("footer summary");
  await tools.press("Enter");
  assert(await link("Memory study").isVisible());
  assert.equal(await link("Earlier homepage").getAttribute("href"), "#archive");
  await page.keyboard.press("Escape");
  assert(!(await link("Memory study").isVisible()));
  if (await link("Set up locally").count()) {
    await link("Set up locally").click();
    await page
      .getByRole("heading", { name: "Review a public repository" })
      .waitFor();
    assert.match(await page.locator("main").innerText(), /npm run firewall/);
    await inspect(page, "setup");
    await link("Back to the example").click();
    await checkComparison();
  }
  await link("Decision Firewall").click();
  await watchDemo(page, root);
}

const store = sqliteStore(":memory:");
const hub = new ReviewHub(":memory:");
const server = createApp(store, "SQLite", hub);
const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await chromium.launch({
  executablePath:
    process.env.DF_CHROMIUM || (existsSync(chrome) ? chrome : undefined),
});
try {
  let target = process.env.DF_EXAMPLE_URL;
  if (!target) {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const addr = server.address();
    assert(addr && typeof addr === "object");
    target = "http://127.0.0.1:" + addr.port + "/";
  }
  const root = new URL(target);
  assert(
    root.href === "https://xuefeng-zhu.github.io/decision-firewall/" ||
      (["localhost", "127.0.0.1", "[::1]"].includes(root.hostname) &&
        /^https?:$/.test(root.protocol) &&
        !root.username &&
        !root.password &&
        !root.search &&
        !root.hash &&
        root.pathname.endsWith("/")),
    "Use the published site or a loopback preview URL ending in /.",
  );
  for (const width of widths) {
    const ctx = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    try {
      await ctx.route("**/*", (route) => {
        const req = route.request();
        const url = new URL(req.url());
        if (
          req.method() === "GET" &&
          url.origin === root.origin &&
          url.pathname.startsWith(root.pathname) &&
          !/\/api(?:\/|$)/.test(url.pathname)
        )
          return route.continue();
        problems.push("Blocked " + req.method() + " " + url.pathname);
        return route.abort();
      });
      await ctx.routeWebSocket("**/*", (socket) => {
        problems.push("Unexpected WebSocket");
        return socket.close();
      });
      await journey(await ctx.newPage(), root);
    } finally {
      await ctx.close();
    }
  }
  assert.equal(hub.state().project, null);
  assert.deepEqual(await store.history(), { contracts: [], runs: [] });
  assert.deepEqual(problems, []);
  console.log(
    "PASS",
    scans,
    "accessibility scans · no API or external requests · keyboard and reload",
  );
} finally {
  await browser.close();
  if (server.listening) server.close();
  hub.close();
  store.close();
}
