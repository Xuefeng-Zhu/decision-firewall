import { strict as assert } from "node:assert";
import { test } from "node:test";
import matrix from "../docs/v3/repair-matrix.json" with { type: "json" };
import { oracle } from "../experiments/oracle.ts";
import { flash } from "../server/flash.ts";
import { repairCases } from "../server/repair.ts";
import { study } from "../server/study.ts";
import { studyRequest, type StudyData } from "./study.ts";

const data: StudyData = {
  flash: flash(),
  matrix,
  cases: repairCases(),
  study: study(),
};

test("the hosted study preserves both archives and scores all 22 attempts", async () => {
  assert.deepEqual(await studyRequest(data, "study"), data.study);
  assert.deepEqual(await studyRequest(data, "flash"), data.flash);
  const { report } = (await studyRequest(
    data,
    "flash",
    {},
  )) as StudyData["flash"];
  assert.equal(report.rows.length, 22);
  assert.equal(
    report.rows.reduce((n, r) => n + r.checks.length, 0),
    65,
  );
  assert.deepEqual(
    report.rows.filter((r) => r.invalid).map((r) => r.index),
    [5],
  );
  assert.equal(report.rows[4].passed, false);
  assert.equal(await studyRequest(data, "workspace"), undefined);
});

test("fresh route evaluation detects changed expectations even with unmodified data", async () => {
  const expected = oracle.confirm[0].expected;
  const original = expected.status;
  try {
    expected.status = 499;
    await assert.rejects(studyRequest(data, "flash", {}), /evidence differs/);
  } finally {
    expected.status = original;
  }
});

test("the lab regrades all 27 recorded Git patches using the held-out examples", async () => {
  assert.deepEqual(await studyRequest(data, "repairs"), data.cases);
  let attempts = 0,
    passed = 0;
  for (const { task, checkpoint, attempts: rows } of matrix.results) {
    for (const { picks, ...outcome } of rows) {
      assert.deepEqual(await studyRequest(data, "repair", { task, picks }), {
        ...outcome,
        id: task,
        checkpoint,
      });
      attempts++;
      if (outcome.passed) passed++;
    }
  }
  assert.deepEqual({ attempts, passed }, { attempts: 27, passed: 3 });
});

test("the browser rejects drift in the saved prompts, replies, matrix and result counts", async () => {
  const mutations: ((d: StudyData) => void)[] = [
    (d) => (d.flash.protocol.calls[0].messages[1].content = "changed"),
    (d) => (d.flash.calls[0].content = "{}"),
    (d) => (d.matrix.results[0].attempts[0].checks[0].actual = "[]"),
    (d) => d.flash.report.panels.routes.without++,
    (d) => (d.cases[0].checkpoint = "other"),
  ];
  for (const mutate of mutations) {
    const copy = structuredClone(data);
    mutate(copy);
    await assert.rejects(studyRequest(copy, "flash", {}), /evidence differs/);
  }
});

test("recheck accepts no overrides, and lab picks must be two in-range indexes", async () => {
  await assert.rejects(studyRequest(data, "flash", { model: "other" }));
  for (const picks of [
    [0, 3],
    [0, -1],
    [1],
    [0, 1, 2],
    ["1", 0],
    [1.5, 0],
    null,
  ])
    await assert.rejects(studyRequest(data, "repair", { task: "ride", picks }));
  await assert.rejects(
    studyRequest(data, "repair", {
      task: "ride",
      picks: [0, 0],
      source: "extra",
    }),
  );
});
