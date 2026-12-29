import { DatabaseSync } from "node:sqlite";
import type { Contract, Store } from "../shared/model.ts";
import { assertContract, assertRun } from "../shared/verify.ts";

export function sqliteStore(path: string): Store & { close(): void } {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS contracts (
      version INTEGER PRIMARY KEY, hash TEXT NOT NULL UNIQUE, data TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS runs (
      id TEXT NOT NULL UNIQUE, contract_hash TEXT NOT NULL REFERENCES contracts(hash), data TEXT NOT NULL
    ) STRICT;
  `);
  for (const table of ["contracts", "runs"]) {
    for (const op of ["UPDATE", "DELETE"]) {
      db.exec(`CREATE TRIGGER IF NOT EXISTS block_${table}_${op} BEFORE ${op} ON ${table}
        BEGIN SELECT RAISE(ABORT, 'Append-only ledger'); END;`);
    }
  }
  const latest = db.prepare(
    "SELECT data FROM contracts ORDER BY version DESC LIMIT 1",
  );
  function head(): Contract | null {
    return JSON.parse(String(latest.get()?.data ?? "null"));
  }
  // Check the active version inside the INSERT, after asynchronous verification.
  const appendApproval =
    db.prepare(`INSERT INTO contracts(version,hash,data) SELECT ?,?,?
    WHERE (SELECT hash FROM contracts ORDER BY version DESC LIMIT 1) IS ?`);
  const appendRun =
    db.prepare(`INSERT INTO runs(id,contract_hash,data) SELECT ?,?,?
    WHERE (SELECT hash FROM contracts ORDER BY version DESC LIMIT 1) = ?`);
  const rows = (table: "contracts" | "runs") =>
    db
      .prepare(`SELECT data FROM ${table} ORDER BY rowid`)
      .all()
      .map((row) => JSON.parse(String(row.data)));
  return {
    async history() {
      db.exec("BEGIN");
      try {
        return { contracts: rows("contracts"), runs: rows("runs") };
      } finally {
        db.exec("COMMIT");
      }
    },
    async approve(c) {
      await assertContract(c, head());
      if (
        !appendApproval.run(c.version, c.hash, JSON.stringify(c), c.previous)
          .changes
      )
        throw new Error("Stale approval.");
    },
    async record(run) {
      const contract = head();
      if (!contract) throw new Error("No approved contract.");
      await assertRun(run, contract);
      if (!run.results.every((r) => r.observation.proposal))
        throw new Error("New runs require Git evidence.");
      if (
        !appendRun.run(
          run.id,
          run.contractHash,
          JSON.stringify(run),
          run.contractHash,
        ).changes
      )
        throw new Error("Stale replay.");
    },
    close() {
      db.close();
    },
  };
}
