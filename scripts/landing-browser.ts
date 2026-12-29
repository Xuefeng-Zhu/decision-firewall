// Run against the static Pages preview or the deployed site, never a dev server.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { AxeBuilder } from "@axe-core/playwright";
import { chromium, type Page } from "playwright";

const base = new URL(process.argv[2]);
assert(/^https?:$/.test(base.protocol) && base.href.endsWith("/"));
const folder = "test-results/landing";
await mkdir(folder, { recursive: true });
const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await chromium.launch({
  executablePath:
    process.env.DF_CHROMIUM || (existsSync(chrome) ? chrome : undefined),
});
const {
  panels: { routes, modules },
} = JSON.parse(await readFile("study/flash/run/report.json", "utf8"));
const count = routes.complete + modules.complete;
const issues: string[] = [];
let scans = 0;
let requests = 0;

async function inspect(page: Page, step: string) {
  const name = step + "-" + page.viewportSize()!.width;
  await page.evaluate(() => document.fonts.ready);
  assert(
    await page.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll("dialog[open]"),
      ].every((el) => el.scrollWidth <= el.clientWidth + 1),
    ),
    "Horizontal overflow at " + name,
  );
  await page.screenshot({
    path: join(folder, name + ".png"),
    fullPage: step === "landing",
    animations: "disabled",
  });
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  for (const rule of result.violations)
    for (const node of rule.nodes)
      issues.push(
        name + " " + rule.id + " " + node.target + " " + node.failureSummary,
      );
  scans++;
  console.log("Checked", name);
}

async function review(width: number, height: number) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    reducedMotion: "reduce",
    serviceWorkers: "block",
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
        "Blocked request " + req.method() + " " + new URL(req.url()).pathname,
      );
      return route.abort();
    });
    await ctx.routeWebSocket("**/*", (socket) => {
      issues.push("Unexpected WebSocket");
      return socket.close();
    });
    ctx.on("response", (res) => {
      if (res.status() >= 400 || !res.url().startsWith(base.href))
        issues.push(
          "Unexpected response " +
            res.status() +
            " " +
            new URL(res.url()).pathname,
        );
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(20000);
    page.on("pageerror", (error) => issues.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") issues.push(message.text());
    });
    // Keep the submitted landing and its film covered at the archive route.
    await page.goto(base.href + "#archive");
    const hero = page.getByRole("link", {
      name: "Open workspace",
      exact: true,
    });
    const watch = page.getByRole("button", { name: /^Watch demo/i });
    const how = page.getByRole("button", { name: "How it works", exact: true });
    const menu = page.getByRole("button", { name: "Menu", exact: true });
    const section = page.locator("#how-it-works");
    await hero.waitFor();
    await page.getByRole("heading", { level: 1 }).waitFor();
    assert.equal(await hero.getAttribute("href"), "#reviews");
    assert.equal(await page.locator("dialog[open]").count(), 0);
    await page.waitForFunction(() =>
      Array.from(document.images).every(
        (img) => img.complete && img.naturalWidth > 0,
      ),
    );
    assert.equal(
      await page.locator("video").count(),
      0,
      "Do not load the movie before a click",
    );
    const chart = await page.locator("#research").innerText();
    for (const key of ["without", "with"]) {
      assert(chart.includes(routes[key] + modules[key] + " / " + count));
    }
    await inspect(page, "landing");

    await watch.click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    assert(await dialog.evaluate((el) => el.matches("dialog:modal")));
    const video = dialog.locator("video");
    await video.evaluate(async (v: HTMLVideoElement) => {
      v.muted = true;
      await v.play();
    });
    await page.waitForFunction(() => {
      const player =
        document.querySelector<HTMLVideoElement>("dialog[open] video");
      return player && player.currentTime > 0 && player.videoWidth > 0;
    });
    const movie = await video.evaluate(async (v: HTMLVideoElement) => {
      v.pause();
      // The new master already has visible English subtitles. Load its optional
      // track without displaying another set over the video.
      const track = v.textTracks[0];
      const defaultTrack = v.querySelector("track")!.default;
      if (track.mode === "disabled") track.mode = "hidden";
      const srt = await fetch(new URL("demo.srt", v.currentSrc));
      if (!srt.ok) throw new Error("Missing downloadable subtitles");
      return {
        source: v.currentSrc,
        seconds: Math.round(v.duration),
        defaultTrack,
        cues: (await srt.text()).split(" --> ").length - 1,
      };
    });
    assert.equal(movie.source, new URL("demo.mp4", base).href);
    assert([100, 130].includes(movie.seconds));
    assert.equal(movie.defaultTrack, movie.seconds === 100);
    assert.equal(
      await watch.locator("span").textContent(),
      movie.seconds === 130 ? "2:10" : "1:40",
    );
    assert.equal(movie.cues, movie.seconds === 130 ? 26 : 20);
    await page.waitForFunction(
      (expected) =>
        document.querySelector("video")?.textTracks[0]?.cues?.length ===
        expected,
      movie.cues,
    );
    const watchUrl = await dialog.getByRole("link").getAttribute("href");
    assert.equal(
      watchUrl,
      movie.seconds === 130
        ? "https://youtu.be/JkhZpWntfMk"
        : "https://youtu.be/A-WxZ7Lu1vY",
    );
    await inspect(page, "demo");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });

    if (width < 600) {
      assert.equal(await menu.getAttribute("aria-expanded"), "false");
      assert(
        !(await how.isVisible()),
        "Mobile navigation should start collapsed",
      );
      await menu.click();
      await how.waitFor();
      assert.equal(await menu.getAttribute("aria-expanded"), "true");
      await inspect(page, "menu");
    } else {
      assert(!(await menu.isVisible()));
    }
    await how.click();
    await page.waitForFunction(() => {
      const bounds = document
        .querySelector("#how-it-works")
        ?.getBoundingClientRect();
      return (
        bounds &&
        window.scrollY > 0 &&
        bounds.top < innerHeight / 2 &&
        bounds.bottom > 0
      );
    });
    assert.equal(
      page.url(),
      base.href + "#archive",
      "Section scrolling should preserve the app route",
    );
    if (width < 600)
      assert.equal(await menu.getAttribute("aria-expanded"), "false");

    const result = section.locator('[aria-live="polite"]');
    for (const [name, receipt, shipments] of [
      ["Quiet patch", /\bRCPT-1042-2\b/, /\b2 shipments\b/i],
      ["Correct fix", /\bRCPT-1042\b(?!-2)/, /\b1 shipment\b/i],
    ] as const) {
      await section.getByRole("button", { name, exact: true }).click();
      const text = (await result.innerText()).replace(/\s+/g, " ");
      assert.match(text, receipt);
      assert.match(text, shipments);
      assert.match(text, /HTTP 200/);
      assert.match(text, /0 Sentry errors/);
      assert.match(
        text,
        name === "Quiet patch" ? /Failed.*1 of 3/ : /Verified.*3 of 3/,
      );
      await result.scrollIntoViewIfNeeded();
      await inspect(page, name === "Quiet patch" ? "quiet" : "fixed");
    }
    const guide = page.getByRole("link", {
      name: "Run guided review",
      exact: true,
    });
    assert.equal(await guide.getAttribute("href"), "#guided");
    await guide.click();
    await page.getByRole("dialog", { name: "Guided review" }).waitFor();
    await page.keyboard.press("Escape");
    await page.goBack();
    await hero.waitFor();
    await hero.click();
    await page
      .getByRole("heading", { level: 1, name: "Reviews", exact: true })
      .waitFor();
    assert.equal(page.url(), base.href + "#reviews");
    if (width === 1440) {
      assert.equal(
        await page
          .getByRole("link", { name: "Watch video" })
          .getAttribute("href"),
        watchUrl,
      );
      await page.getByRole("link", { name: "Decision Firewall home" }).click();
      await page.getByRole("link", { name: "Review order example" }).waitFor();
      await page.goto(base.href + "#archive");
      await hero.waitFor();
      await page.getByRole("button", { name: "Research", exact: true }).click();
      await page.getByRole("link", { name: "Explore all 22 attempts" }).click();
      await page
        .getByRole("heading", { name: "Does the decision change the repair?" })
        .waitFor();
      await page.goBack();
      await hero.waitFor();
      await page.getByRole("link", { name: "Docs", exact: true }).click();
      await page
        .getByRole("heading", { level: 1, name: "Integration guide" })
        .waitFor();
    }
  } finally {
    await ctx.close();
  }
}

try {
  await review(1440, 960);
  await review(375, 830);
  await review(320, 810);
  assert.deepEqual(issues, []);
  console.log(
    "Landing PASS · desktop and two mobile widths · demo playback, patch comparison, guided review and workspace ·",
    scans,
    "axe scans ·",
    requests,
    "GET requests",
  );
} finally {
  await browser.close();
}
