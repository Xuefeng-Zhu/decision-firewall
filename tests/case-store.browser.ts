// Run explicitly with node --import tsx tests/case-store.browser.ts.
// Two tabs share a fresh IndexedDB database. Playwright intercepts every
// request so the test needs no server or existing browser profile.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { chromium, type Page } from "playwright";
import ts from "typescript";
import { approve, evaluate, type CaseFile } from "../shared/cases.ts";

declare global {
  interface Window {
    caseStore: typeof import("../src/case-store.ts");
  }
}

const origin = "http://127.0.0.1";
const modules = new Map<string, string>();
for (const path of [
  "/src/case-store.ts",
  "/shared/cases.ts",
  "/shared/assessment.ts",
  "/shared/hash.ts",
]) {
  const source = readFileSync(new URL(".." + path, import.meta.url), "utf8");
  modules.set(
    origin + path,
    ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2023,
      },
    }).outputText,
  );
}
const policy = JSON.parse(
  readFileSync(
    new URL("../fixtures/review-policy.json", import.meta.url),
    "utf8",
  ),
);
const approved = await approve(policy);
const attempts = await Promise.all(
  ["A", "B"].map((label) => evaluate(approved, [{ label, evidence: {} }])),
);

const save = (page: Page, file: CaseFile, previous?: CaseFile) =>
  page.evaluate(
    ({ file, previous }) => window.caseStore.saveCase(file, previous),
    { file, previous },
  );
const remove = (page: Page, file: CaseFile) =>
  page.evaluate((file) => window.caseStore.removeCase(file), file);
const list = (page: Page) => page.evaluate(() => window.caseStore.listCases());

function oneSuccess(results: PromiseSettledResult<void>[], message: RegExp) {
  const failures = results.filter((r) => r.status === "rejected");
  assert.equal(failures.length, 1);
  assert.match(String(failures[0].reason), message);
  return results.findIndex((r) => r.status === "fulfilled");
}

const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await chromium.launch({
  executablePath:
    process.env.DF_CHROMIUM || (existsSync(chrome) ? chrome : undefined),
});
try {
  const context = await browser.newContext({ serviceWorkers: "block" });
  await context.route("**/*", (route) => {
    const url = route.request().url();
    if (url === origin + "/")
      return route.fulfill({
        contentType: "text/html",
        body: '<script type="module">import * as api from "/src/case-store.ts"; window.caseStore = api</script>',
      });
    const body = modules.get(url);
    return body
      ? route.fulfill({ contentType: "text/javascript", body })
      : route.abort();
  });
  const tabs = await Promise.all([context.newPage(), context.newPage()]);
  const [a, b] = tabs;
  await Promise.all(tabs.map((page) => page.goto(origin)));
  assert.deepEqual(await list(a), { files: [], invalid: 0 });
  oneSuccess(
    await Promise.allSettled(tabs.map((page) => save(page, approved))),
    /already exists/,
  );

  const winner = oneSuccess(
    await Promise.allSettled(
      tabs.map((page, i) => save(page, attempts[i], approved)),
    ),
    /changed or was removed/,
  );
  const current = attempts[winner];
  await assert.rejects(remove(a, approved), /changed or was removed/);
  await assert.rejects(
    save(b, attempts[1 - winner], approved),
    /changed or was removed/,
  );
  await b.reload();
  assert.deepEqual(await list(b), { files: [current], invalid: 0 });

  const updated = await approve(
    { ...policy, reviewer: "Next reviewer" },
    current,
  );
  await remove(a, current);
  await assert.rejects(save(b, updated, current), /changed or was removed/);
  assert.deepEqual(await list(a), { files: [], invalid: 0 });
  await save(b, current);
  await save(a, updated, current);
  assert.deepEqual(await list(b), { files: [updated], invalid: 0 });

  // Simulate an unreadable row in this isolated profile. Listing must report
  // it while preserving all valid records and keeping the damaged row intact.
  await a.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("decision-firewall:reviews");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("cases", "readwrite");
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
          tx.objectStore("cases").put({ id: "damaged", json: "{" });
          db.close();
        };
      }),
  );
  assert.deepEqual(await list(a), { files: [updated], invalid: 1 });
  assert.deepEqual(await list(b), { files: [updated], invalid: 1 });
  console.log(
    "IndexedDB passed concurrent creates and updates, stale writes and deletes, reload, re-import and damaged row isolation.",
  );
} finally {
  await browser.close();
}
