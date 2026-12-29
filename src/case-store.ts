import { readCase, type CaseFile } from "../shared/cases.ts";

const database = "decision-firewall:reviews";
const collection = "cases";
type Saved = { id: string; json: string };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const unavailable = () =>
      reject(
        new Error(
          "Browser storage is unavailable. Enable site storage and reload.",
        ),
      );
    if (!globalThis.indexedDB) return unavailable();
    const request = indexedDB.open(database, 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore(collection, { keyPath: "id" });
    request.onerror = unavailable;
    request.onsuccess = () => resolve(request.result);
  });
}

// No asynchronous hashing inside the transaction. Keep the compare and write
// in the same IndexedDB callback and resolve only after the commit succeeds.
async function transaction<T>(
  mode: IDBTransactionMode,
  start: (store: IDBObjectStore, abort: (message: string) => void) => () => T,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(collection, mode);
      let error: string | undefined;
      tx.onabort = () =>
        reject(
          new Error(
            error ??
              (tx.error?.name === "QuotaExceededError"
                ? "Browser storage is full. Export your work and free some space."
                : "Browser storage failed. No changes were saved."),
          ),
        );
      const result = start(tx.objectStore(collection), (reason) => {
        error = reason;
        tx.abort();
      });
      tx.oncomplete = () => resolve(result());
    });
  } finally {
    db.close();
  }
}

function updated(file: CaseFile) {
  return Math.max(
    Date.parse(file.revisions.at(-1)!.approvedAt),
    Date.parse(file.runs.at(-1)?.createdAt ?? "") || 0,
  );
}

export async function listCases(): Promise<{
  files: CaseFile[];
  invalid: number;
}> {
  const rows = await transaction<Saved[]>("readonly", (store) => {
    const req = store.getAll();
    return () => req.result;
  });
  const files: CaseFile[] = [];
  for (const row of rows) {
    try {
      const file = await readCase(row.json);
      if (row.id === file.id) files.push(file);
    } catch {
      // Skip damaged rows without discarding them or hiding other reviews.
    }
  }
  files.sort((a, b) => updated(b) - updated(a));
  return { files, invalid: rows.length - files.length };
}

function write(
  id: string,
  previous: string | undefined,
  next: string | undefined,
) {
  return transaction<void>("readwrite", (store, abort) => {
    const get = store.get(id);
    get.onsuccess = () => {
      if (previous === undefined && get.result !== undefined)
        return abort(
          "This review already exists. Reload to open the saved copy.",
        );
      if (previous !== undefined && get.result?.json !== previous)
        return abort(
          "This review changed or was removed. Reload before continuing.",
        );
      if (next === undefined) store.delete(id);
      else store.put({ id, json: next });
    };
    return () => undefined;
  });
}

export async function saveCase(
  file: CaseFile,
  previous?: CaseFile,
): Promise<void> {
  const before = previous === undefined ? undefined : JSON.stringify(previous);
  const checked = await readCase(JSON.stringify(file));
  if (before !== undefined) {
    const old: CaseFile = JSON.parse(before);
    if (
      checked.id !== old.id ||
      checked.revisions.length + checked.runs.length <=
        old.revisions.length + old.runs.length ||
      !old.revisions.every((r, i) => r.hash === checked.revisions[i]?.hash) ||
      !old.runs.every((r, i) => r.hash === checked.runs[i]?.hash)
    )
      throw new Error(
        "Only new runs or approvals may be added to an existing review.",
      );
  }
  await write(checked.id, before, JSON.stringify(checked));
}

export async function removeCase(file: CaseFile): Promise<void> {
  await write(file.id, JSON.stringify(file), undefined);
}
