import type { Observation } from "../shared/model.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { convexStore } from "../server/convex.ts";
import { sampleDecision } from "../server/entire.ts";
import { observe } from "../server/service.ts";
import { digest } from "../shared/hash.ts";
import {
  assertHistory,
  makeContract,
  makeRun,
  variants,
} from "../shared/verify.ts";

const url = process.env.DF_CONVEX_TEST_URL;
if (!url)
  throw new Error("Start with npm run test:convex to use an isolated backend.");

test("loopback only", () => {
  assert.throws(() => convexStore("https://example.invalid"), /loopback/);
});

test("local Convex ledger", async (t) => {
  const a = convexStore(url);
  const b = convexStore(url);
  assert.deepEqual(await a.history(), { contracts: [], runs: [] });

  const first = await makeContract(
    sampleDecision,
    "Reviewer A",
    "Initial review",
    null,
  );
  async function capture() {
    const id = crypto.randomUUID();
    const observations: Observation[] = [];
    for (const variant of variants)
      observations.push(await observe(variant, id));
    return observations;
  }
  const observations = await capture();
  const run = await makeRun(observations, first);

  await t.test("no evidence without approval, no edited policy", async () => {
    await assert.rejects(a.record(run), /stale/);
    await assert.rejects(
      a.approve({ ...first, reviewer: "Someone else" }),
      /digest/i,
    );
    await assert.rejects(
      a.approve({
        ...first,
        expectations: { ...first.expectations, shipments: 2 as 1 },
      }),
    );
    assert.deepEqual(await a.history(), { contracts: [], runs: [] });
  });

  await a.approve(first);
  await t.test(
    "evidence digest, verdict recomputation and duplicate replay ID",
    async () => {
      await assert.rejects(a.record({ ...run, id: "new-id" }), /digest/i);
      const { hash: _, ...changed } = structuredClone(run);
      changed.results[1]!.verdict = "verified";
      await assert.rejects(
        a.record({ ...changed, hash: await digest(changed) }),
        /verdict/i,
      );
      await a.record(run);
      await assert.rejects(b.record(run), /duplicate/i);
      assert.deepEqual(await b.history(), { contracts: [first], runs: [run] });
    },
  );

  const secondA = await makeContract(
    sampleDecision,
    "Reviewer A",
    "Second review",
    first,
  );
  const secondB = await makeContract(
    sampleDecision,
    "Reviewer B",
    "Independent review",
    first,
  );
  const [outcomeA, outcomeB] = await Promise.allSettled([
    a.approve(secondA),
    b.approve(secondB),
  ]);
  const second = outcomeA.status === "fulfilled" ? secondA : secondB;
  await t.test("only one simultaneous approval extends the chain", async () => {
    const unsuccessful = [outcomeA, outcomeB].filter(
      (x) => x.status === "rejected",
    );
    assert.equal(unsuccessful.length, 1);
    assert.match(String(unsuccessful[0]!.reason), /stale/);
    await assert.rejects(a.approve(first), /stale/);
    await assert.rejects(b.record(await makeRun(observations, first)), /stale/);
  });

  await t.test(
    "a new version preserves the original review and replay",
    async () => {
      const next = await makeRun(await capture(), second);
      await b.record(next);
      const history = await convexStore(url).history();
      assert.deepEqual(history, {
        contracts: [first, second],
        runs: [run, next],
      });
      await assertHistory(history);
    },
  );
});
