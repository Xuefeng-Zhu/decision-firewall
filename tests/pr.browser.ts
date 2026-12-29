// Run an actual local UI and SQLite review. Only GitHub reads are replaced.
// No evaluator, approval, or browser network calls are stubbed.
import { chromium, type Page } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { createApp } from "../server/http.ts";
import { sqliteStore } from "../server/sqlite.ts";
import { ReviewHub } from "../server/pr.ts";
import { materialize } from "../server/proposals.ts";
import type { Pull } from "../server/github-public.ts";

const repository = "Example/orders";
const path = "docs/provenance/decision.json";
const history = readFileSync(path, "utf8");
let base = "1".repeat(40);
let revision = "2";
const hub = new ReviewHub(":memory:", {
  async scanRepository(repo: string, branch?: string) {
    if (repo === "wrong") throw new Error("Invalid repository.");
    return {
      repo,
      branch: branch || "main",
      sha: base,
      sources:
        repo === "Example/empty"
          ? []
          : [
              repo === repository
                ? { path, sha: "0".repeat(40), text: history }
                : {
                    path: "docs/decisions/retry.md",
                    sha: base,
                    text:
                      "orders.retryLimit must be at most " +
                      (base.startsWith("5") ? "2" : "3") +
                      ".",
                  },
            ],
      warnings: [],
    };
  },
  async listPulls(repo: string): Promise<Pull[]> {
    if (repo === "Example/empty") return [];
    return [
      {
        head: revision.repeat(40),
        base,
        number: 7,
        title: "Fix order confirmation on retry",
        url: "https://github.com/" + repo + "/pull/7",
        branch: "fix-order-retry",
        updated: new Date(0).toISOString(),
      },
    ];
  },
  async readText(repo, sha, file) {
    if (repo !== repository)
      return file === "config/limits.json"
        ? '{"orders":{"retryLimit":6}}'
        : null;
    if (sha.startsWith("4")) return "/* unsupported code */";
    return materialize(sha.startsWith("2") ? "quiet" : "fixed").after;
  },
  async listChecks() {
    return [];
  },
});
const server = createApp(sqliteStore(":memory:"), "SQLite", hub).listen(
  0,
  "127.0.0.1",
);
await once(server, "listening");
const addr = server.address();
assert(addr && typeof addr === "object");
const root = "http://127.0.0.1:" + addr.port + "/";
const bin = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await chromium.launch({
  executablePath:
    process.env.DF_CHROMIUM || (existsSync(bin) ? bin : undefined),
});
const errors: string[] = [];
let count = 0;
try {
  const ctx = await browser.newContext({ reducedMotion: "reduce" });
  await ctx.route("**/*", (route) => {
    if (route.request().url().startsWith(root)) return route.continue();
    errors.push("Unexpected external request");
    return route.abort();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(7000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text());
  });
  const button = (s: string) =>
    page.getByRole("button", { name: s, exact: true });
  const link = (s: string) => page.getByRole("link", { name: s, exact: true });
  const text = (s: string) => page.getByText(s, { exact: true });
  async function inspect(p: Page, name: string) {
    for (const width of [320, 768, 1376]) {
      await p.setViewportSize({ width, height: 850 });
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({
        path: "test-results/pr/" + name + "-" + width + ".png",
        fullPage: true,
      });
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        name + " " + width,
      );
      const result = await new AxeBuilder({ page: p })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      for (const v of result.violations)
        errors.push(
          name +
            " " +
            width +
            " " +
            v.id +
            " " +
            v.nodes.map((n) => n.target.join(",")).join(" "),
        );
      count++;
    }
    console.log("Checked", name);
  }
  const connect = async (repo: string) => {
    await page.getByLabel("Public repository").fill(repo);
    await button("Find business rules").click();
    await button("Approve and check PRs").waitFor();
  };
  const approve = async () => {
    const c = button("Approve and check PRs");
    assert(await c.isDisabled());
    await page.getByLabel("Reviewer alias").fill("Synthetic reviewer");
    assert(await c.isDisabled());
    await page.getByRole("checkbox").check();
    await c.click();
  };
  await page.goto(root);
  await link("Connect GitHub").click();
  await button("Find business rules").waitFor();
  await inspect(page, "connect");
  await connect(repository);
  await inspect(page, "decision");
  await link("Reviews").click();
  await text("Approve a rule first").waitFor();
  await link("Review rules").click();
  await approve();
  await text("Changes needed").waitFor();
  await text("1 of 3 passed").waitFor();
  await inspect(page, "quiet");
  await page.reload();
  await page
    .getByText("One order produced two shipments.", { exact: false })
    .waitFor();
  revision = "3";
  await button("Refresh").click();
  await text("3 of 3 passed").waitFor();
  await inspect(page, "fixed");
  await page.locator(".fw-revisions button").last().click();
  await text("Changes needed").waitFor();
  await page.getByText("Earlier revision", { exact: false }).waitFor();
  await page.getByText("Inspect evidence", { exact: true }).click();
  await text("2".repeat(40)).waitFor();
  revision = "4";
  await button("Refresh").click();
  await text("Evidence incomplete").waitFor();
  await inspect(page, "unsupported");
  await button(repository).click();
  await link("Change repository").click();
  await connect("Example/config");
  await page
    .getByLabel("JSON file in the repository")
    .fill("config/limits.json");
  await inspect(page, "map");
  await approve();
  await text("Changes needed").waitFor();
  await text("6").waitFor();
  await inspect(page, "json");
  base = "5".repeat(40);
  await button("Refresh").click();
  await text("Decision changed. Review it again.").waitFor();
  assert.equal(await page.locator(".fw-report").count(), 0);
  await inspect(page, "stale");
  await link("Review rules").click();
  assert(await button("Approve and check PRs").isDisabled());
  await button("Example/config").click();
  await link("Change repository").click();
  await page.getByLabel("Public repository").fill("Example/empty");
  await button("Find business rules").click();
  await text("No matching decisions found").waitFor();
  await link("Reviews").click();
  await text("No open pull requests").waitFor();
  await inspect(page, "empty");
  await link("Scan details").click();
  await text("No matching decisions found").waitFor();
  await button("Example/empty").click();
  await link("Change repository").click();
  await button("Disconnect and keep local history").click();
  await button("Connect the order repository").waitFor();
  assert.equal(hub.state().project, null);
  assert.deepEqual(errors, []);
  console.log(
    "PASS",
    count,
    "accessibility scans. Local mock GitHub · real approval, server, browser, SQLite and review history.",
  );
} finally {
  await browser.close();
  server.close();
  hub.close();
}
