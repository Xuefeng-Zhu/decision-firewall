import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { once } from "node:events";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createApp } from "../server/http.ts";
import { convexStore } from "../server/convex.ts";
import { sqliteStore } from "../server/sqlite.ts";
import { assertHistory } from "../shared/verify.ts";

const url = process.env.DF_CONVEX_TEST_URL;
const db = url ? undefined : sqliteStore(":memory:");
const engine = url ? "Convex" : "SQLite";
const server = createApp(db ?? convexStore(url!), engine).listen(
  0,
  "127.0.0.1",
);
await once(server, "listening");
const address = server.address();
assert(address && typeof address === "object");
const base = "http://127.0.0.1:" + address.port;
const folder = process.env.DF_SCREENSHOTS || "test-results/" + engine;
await mkdir(folder, { recursive: true });
const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await chromium
  .launch({
    executablePath:
      process.env.DF_CHROMIUM || (existsSync(chrome) ? chrome : undefined),
  })
  .catch(async (e) => {
    await server[Symbol.asyncDispose]();
    throw e;
  });
try {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 960 },
    locale: "en-US",
    reducedMotion: "reduce",
  });
  const page = await ctx.newPage();
  const issues: string[] = [];
  const errors: string[] = [];
  await ctx.route("**/*", (route) => {
    if (
      route
        .request()
        .url()
        .startsWith(base + "/")
    )
      return route.continue();
    errors.push("Unexpected outbound request");
    return route.abort();
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (["warning", "error"].includes(msg.type())) errors.push(msg.text());
  });
  page.setDefaultTimeout(15000);
  let scans = 0;
  const button = (name: string | RegExp) =>
    page.getByRole("button", { name, exact: typeof name === "string" });
  const see = async (text: string) =>
    page.getByText(text, { exact: true }).first().waitFor({ state: "visible" });
  const capture = async (name: string, scan = true) => {
    await page.evaluate(() => document.fonts.ready);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      "Page overflow at " + name,
    );
    assert.equal(await page.locator("vite-error-overlay").count(), 0);
    await page.screenshot({
      path: join(folder, name + ".png"),
      fullPage: true,
    });
    if (scan) {
      scans++;
      const a11y = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      for (const v of a11y.violations)
        for (const n of v.nodes)
          issues.push(
            name + " " + v.id + " " + n.target + " " + n.failureSummary,
          );
    }
    console.log("Checked", name);
  };
  await page.goto(base + "/#incident");
  await see("Order confirmation fails on retry");
  assert.equal(await page.title(), "Decision Firewall · Incident review");
  await see(engine + " local");
  if (process.argv.includes("--guide")) {
    const { testGuide } = await import("./guide-test.ts");
    await testGuide(page, capture);
    await page.locator(".flash-study").waitFor();
    await button("Saved model study").click();
    await see("3 gains · 0 losses · 5 failed both");
    assert.deepEqual(errors, []);
    assert.deepEqual(issues, []);
    console.log(
      engine,
      "Guided flow PASS",
      scans,
      "axe scans including saved evidence and 320px layout checks",
    );
  } else {
    assert(await button(/Quiet patch/).isDisabled());
    await capture("01-incident");
    await button(/Sentry incident/).click();
    await see("Comparison");
    await button("Open decision").click();
    await see("Original instruction");
    await page
      .locator("summary")
      .filter({ hasText: "Commit and transcript references" })
      .click();
    await see("Transcript SHA-256");
    await capture("08-provenance");
    await page.keyboard.press("Escape");
    await button(/Preview 2 patches/).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Correct fix" }).click();
    await button("Full file").click();
    await dialog.getByLabel("Resulting file").waitFor();
    await button("Show diff").click();
    const diffDownload = page.waitForEvent("download");
    await button("Save diff").click();
    const savedPatch = await diffDownload;
    assert.equal(savedPatch.suggestedFilename(), "fixed.patch");
    const actualDiff = await readFile(await savedPatch.path(), "utf8");
    assert.match(actualDiff, /diff --git a\/src\/orders\/confirm.mjs/);
    await capture("09-patches");
    await button("Done").click();
    await button("Guide").click();
    await page.keyboard.press("Escape");
    await button("Review contract").click();
    assert(await button("Approve v1").isDisabled());
    await page.getByLabel("Reviewer alias").fill("Demo reviewer");
    await page
      .getByLabel("Review note")
      .fill("A lost response must never trigger another shipment.");
    await page.getByRole("checkbox").check();
    await capture("02-approval");
    await button("Approve v1").click();
    await button("Run replay").click();
    await see("1 of 3 checks passed");
    await see("RCPT-1042-2");
    assert.equal(
      await button(/Quiet patch.*No errors.*2 shipments.*Failed/).getAttribute(
        "aria-pressed",
      ),
      "true",
    );
    await capture("03-quiet-patch");
    await button("Ledger").click();
    await see("SHP-002");
    await button("Sentry trace").click();
    await see("HTTP 500");
    await see("HTTP 200");
    await page
      .locator(".waterfall")
      .getByText(/shipment\.create/)
      .waitFor();
    await page.locator("summary").first().click();
    await capture("04-traces");
    await button(/Original.*Failed/).click();
    await button("Checks").click();
    await see("No receipt");
    await button(/Correct fix.*Verified/).click();
    await see("3 of 3 checks passed");
    await capture("05-verified");
    await button("Sentry trace").click();
    await page
      .locator(".waterfall")
      .getByText(/receipt\.reuse/)
      .waitFor();
    assert.match(
      await page.locator(".waterfall").last().innerText(),
      /receipt.reuse/,
    );
    await button("Checks").click();
    const pending = page.waitForEvent("download");
    await button("Export evidence").click();
    const download = await pending;
    const path = join(folder, "evidence.json");
    await download.saveAs(path);
    const exportData = JSON.parse(await readFile(path, "utf8"));
    await assertHistory(exportData);
    assert.equal(
      exportData.contracts[0].decision.proof.commit,
      "07dfefeb2a87aa7694cf4219b0680bd1de3d2f7e",
    );
    const replay = exportData.runs[0];
    assert.equal(replay.results[2].observation.proposal.diff, actualDiff);
    for (const { observation: o } of replay.results) {
      assert.equal(o.trace.correlation.comparisonId, replay.id);
      assert.equal(o.trace.correlation.proposalHash, o.proposal.hash);
    }
    await button(/Compare patches/).click();
    await dialog.getByText("Verified", { exact: true }).waitFor();
    await button("Done").click();
    const verify = (file: string) =>
      spawnSync(
        process.execPath,
        ["--import", "tsx", "scripts/verify.ts", file],
        { encoding: "utf8" },
      );
    const ok = verify(path);
    assert.equal(ok.status, 0, ok.stderr);
    console.log(ok.stdout);
    exportData.runs[0].results[1].verdict = "verified";
    const altered = join("test-results", "edited.json");
    await mkdir("test-results", { recursive: true });
    await writeFile(altered, JSON.stringify(exportData));
    assert.equal(verify(altered).status, 1);
    await page.reload();
    await see("1 of 3 checks passed");
    await page.setViewportSize({ width: 390, height: 844 });
    await capture("06-mobile");
    for (const width of [320, 375, 768, 1024, 1280]) {
      await page.setViewportSize({ width, height: 850 });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        "overflow at " + width,
      );
      assert(
        await page
          .locator(".lane")
          .evaluateAll((rows) =>
            rows.every((r) => r.scrollWidth <= r.clientWidth + 2),
          ),
        "lane overlap at " + width,
      );
    }
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.getByRole("link", { name: "Memory study" }).click();
    const flash = page.locator(".flash-study");
    await flash.waitFor();
    const rows = flash.locator("button.flash-row");
    const detail = flash.locator(".flash-detail");
    await rows.first().waitFor();
    await detail.waitFor();
    assert.equal(await rows.count(), 11);
    await capture("study");
    const verifying = page.waitForResponse(
      (r) => r.url() === base + "/api/flash" && r.request().method() === "POST",
      { timeout: 45000 },
    );
    await button("Recheck 22 attempts").click();
    assert.equal((await verifying).status(), 200);
    await button("22 attempts verified").waitFor();
    const wrong = await ctx.request.post(base + "/api/flash", {
      data: { task: "override" },
    });
    assert.equal(wrong.status(), 400);

    const studyTab = (name: string) =>
      detail.getByRole("button", { name, exact: true }).click();
    const report: typeof import("../study/flash/run/report.json") = JSON.parse(
      await readFile("study/flash/run/report.json", "utf8"),
    );
    const pairs = [
      ...report.panels.routes.pairs,
      ...report.panels.modules.pairs,
    ];
    for (const [i, pair] of pairs.entries()) {
      await rows.nth(i).click();
      const attempts = ["withoutMemory", "withMemory"].map((arm) =>
        report.rows.find((row) => row.task === pair.task && row.arm === arm)!,
      );
      assert.deepEqual(
        await rows.nth(i).locator(".flash-result").allTextContents(),
        attempts.map((row) =>
          row.invalid ? "No patch" : row.passed ? "Pass" : "Fail",
        ),
      );
      await studyTab("Patches");
      const outputs = detail.locator(".flash-output");
      assert.equal(
        await detail.locator(".flash-full").count(),
        attempts.filter((r) => r.diff).length,
      );
      for (const [side, row] of attempts.entries()) {
        if (row.diff)
          assert.equal(
            await outputs.nth(side).locator(".flash-full pre").textContent(),
            row.diff + "\n",
          );
      }
      await studyTab("Replies");
      for (const [side, row] of attempts.entries()) {
        const name = "call-" + String(row.index).padStart(2, "0") + ".json";
        const call = JSON.parse(
          await readFile(join("study/flash/run", name), "utf8"),
        );
        const displayed = await outputs.nth(side).locator("pre").textContent();
        if (call.content) assert.equal(displayed, call.content);
        else assert.match(displayed ?? "", /No patch/);
      }
    }
    await rows.filter({ hasText: "Return window" }).click();
    await detail.filter({ hasText: "No patch" }).waitFor();
    await rows.filter({ hasText: "Bike usage report" }).click();
    const bikeChecks = detail
      .filter({ hasText: "22" })
      .filter({ hasText: /blocks/i });
    await bikeChecks.waitFor();
    await capture("study-bike");
    await studyTab("Patches");
    await detail.filter({ hasText: "Math.round" }).waitFor();
    await capture("study-patches");
    await studyTab("Prompts");
    await detail.filter({ hasText: "Recorded decision" }).waitFor();
    const prompts = await detail.innerText();
    await studyTab("Replies");
    assert.notEqual(await detail.innerText(), prompts);
    await studyTab("Checks");
    await bikeChecks.waitFor();
    for (const width of [320, 390, 768, 1024]) {
      await page.setViewportSize({ width, height: 844 });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        "Mistral 5 Flash study overflow at " + width,
      );
      if (width === 390) await capture("study-mobile");
    }
    await page.setViewportSize({ width: 1440, height: 960 });
    await button("Saved model study").click();
    await button(/Order retry/).waitFor();
    await see("3 gains · 0 losses · 5 failed both");
    await page.locator(".testrow summary").nth(1).click();
    await page
      .locator(".testrow[open]")
      .getByText("Expected", { exact: true })
      .waitFor();
    await capture("10-study");
    await page
      .locator("summary")
      .filter({ hasText: "Inspect model inputs" })
      .click();
    const prompt = page.locator(".input-review pre");
    assert.match(await prompt.innerText(), /Recorded decision: \(none\)/);
    await button("With decision").click();
    assert.match(await prompt.innerText(), /Keep exactly one shipment/);
    await button(/Return window/).click();
    await see("Authored decision");
    const recheck = page.waitForResponse(
      (r) => r.url() === base + "/api/study",
    );
    await button("Verify records").click();
    assert.equal((await recheck).status(), 200);
    await button("Records verified").waitFor();
    await see("16 of 22 checks passed");
    for (const width of [320, 390, 768, 1024]) {
      await page.setViewportSize({ width, height: 844 });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        "study overflow at " + width,
      );
      if (width === 390) await capture("11-study-mobile");
    }
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.getByText(/OpenCode returned HTTP 429/).waitFor();
    await button("Multi-file repair lab").click();
    await see("Choose the two replacements");
    for (const title of [
      "Bike usage report",
      "Poster dispatch labels",
      "League standings",
    ]) {
      await button(title).click();
      const runLab = async () => {
        const pending = page.waitForResponse(
          (r) => r.url() === base + "/api/repair",
        );
        await button("Test patch").click();
        const response = await pending;
        assert.equal(response.status(), 200);
        const out = await response.json();
        assert.equal(out.diff.match(/^diff --git /gm)?.length, 2);
        assert.equal(out.checks.length, 4);
        return out;
      };
      const initial = await runLab();
      assert(!initial.passed);
      await page
        .locator(".lab-results h3")
        .filter({ hasText: "Failed" })
        .waitFor();
      await page.getByText("Reveal Entire decision").click();
      await see(initial.checkpoint);
      if (title === "Bike usage report") {
        await page.locator(".lab-results .testrow summary").first().click();
        await capture("12-lab");
        await page.setViewportSize({ width: 320, height: 800 });
        await capture("13-lab-mobile");
        await page.setViewportSize({ width: 1440, height: 960 });
        await page.locator(".lab select").first().selectOption("1");
        assert.equal(await page.locator(".lab-results .testrow").count(), 0);
      }
      await button("Use reviewed edits").click();
      const result = await runLab();
      assert(result.passed);
      assert.notEqual(result.hash, initial.hash);
      await see("Passed · 4 of 4 checks passed");
      assert.equal(
        await page.locator(".lab-results pre").textContent(),
        result.diff + "\n",
      );
      if (title === "Poster dispatch labels") await capture("14-lab-verified");
    }
    await button("Saved model study").click();
    await button(/Order retry/).click();
    await button("Review order incident").click();
    await page.locator(".checkpoint").click();
    await button("New version").click();
    const picker = page.locator("input[type=file]");
    await picker.setInputFiles({
      name: "broken.json",
      mimeType: "application/json",
      buffer: Buffer.from("{"),
    });
    await see("Choose a valid JSON file.");
    const imported = page.waitForResponse(
      (r) => r.url() === base + "/api/import",
    );
    await picker.setInputFiles("fixtures/entire.sample.json");
    assert((await imported).ok());
    await page.getByLabel("Reviewer alias").fill("QA reviewer");
    await page.getByRole("checkbox").check();
    await button("Approve v2").click();
    await button("Run replay").click();
    await see("1 of 3 checks passed");
    await button("History").click();
    await see("Contract v1");
    await see("Contract v2");
    await capture("07-history");
    await button("Inspect").last().click();
    await button("Latest").waitFor();
    assert.match(await page.locator(".archived").innerText(), /Contract v1/);
    await button("Latest").click();
    await see("v2");
    const repeated = page.waitForResponse(
      (r) => r.url() === base + "/api/replay",
    );
    await button("Replay again").click();
    assert((await repeated).ok());
    await button("History").click();
    assert.equal(await button("Inspect").count(), 3);
    assert.deepEqual(
      errors,
      [],
      "Console or network errors: " + errors.join(" | "),
    );
    assert.deepEqual(
      issues,
      [],
      "Accessibility failures: " + issues.join(" | "),
    );
    console.log(
      engine,
      `browser flow PASS · ${scans} screenshots · ${scans} axe scans · 2 contracts · 3 runs · no console or network errors`,
    );
  }
} finally {
  await browser.close();
  await server[Symbol.asyncDispose]();
  db?.close();
}
