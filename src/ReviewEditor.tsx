import { useState, useRef, useEffect, type ReactNode } from "react";
import {
  ArrowRight,
  FileUp,
  Plus,
  X,
  ShieldCheck,
  CircleAlert,
  Check,
  LockKeyhole,
  Braces,
} from "lucide-react";
import { parseEvidence, type Rule, type Policy } from "../shared/assessment";
import type { CaseFile, Candidate, Revision } from "../shared/cases";
import {
  operations,
  blankPolicy,
  blankRule,
  pretty,
  fieldPaths,
  loadJSON,
  type Seed,
} from "./work-data";

export const explain = (err: unknown) =>
  err instanceof Error ? err.message : "The action could not be completed.";
export function ErrorNote({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (children) ref.current?.focus();
  }, [children]);
  return children ? (
    <div className="df-error" tabIndex={-1} ref={ref} role="alert">
      <CircleAlert />
      {children}
    </div>
  ) : null;
}
export function TaskHeader({
  step,
  title,
  children,
}: {
  step: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <>
      <ol className="df-progress">
        {["Contract", "Evidence", "Results"].map((label, i) => (
          <li
            key={label}
            aria-current={i + 1 === step ? "step" : undefined}
            className={i + 1 < step ? "df-completed" : ""}
          >
            <span>{i + 1 < step ? <Check /> : i + 1}</span>
            {label}
          </li>
        ))}
      </ol>
      <div className="df-title">
        <div>
          <h1>{title}</h1>
          <p>{children}</p>
        </div>
      </div>
    </>
  );
}
export function ContractForm({
  file,
  seed,
  save,
  shared,
  cancel,
}: {
  shared?: string;
  cancel?: () => void;
  file?: CaseFile;
  seed?: Seed;
  save: (policy: Policy) => Promise<void>;
}) {
  const [policy, setPolicy] = useState<Policy>(() =>
    file
      ? { ...file.revisions.at(-1)!.policy, reviewer: "" }
      : (seed?.policy ?? blankPolicy()),
  );
  const [signed, sign] = useState(false),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const paths = seed?.candidates.length
    ? fieldPaths(seed.candidates[0].evidence)
    : [];
  function patch(change: Partial<Policy>) {
    setPolicy({ ...policy, ...change });
    sign(false);
    fail("");
  }
  function update(i: number, r: Partial<Rule>) {
    patch({
      rules: policy.rules.map((item, j) =>
        i === j ? { ...item, ...r } : item,
      ),
    });
  }
  return (
    <>
      <TaskHeader
        step={1}
        title={file ? "New contract version" : "Define a contract"}
      >
        {file
          ? "Existing runs keep their original rules. Approve a new version to change future checks."
          : seed?.note ||
            "Write the business decision and the checks a repair must pass. You’ll add evidence next."}
      </TaskHeader>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy || !signed) return;
          lock(true);
          try {
            await save(policy);
          } catch (e) {
            fail(explain(e));
            lock(false);
          }
        }}
      >
        <fieldset disabled={busy} className="df-form">
          <div className="df-panel df-fields">
            <label>
              Contract name
              <input
                required
                maxLength={120}
                placeholder="One shipment per order"
                value={policy.name}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </label>
            <label>
              Service
              <input
                required
                maxLength={120}
                placeholder="fulfillment"
                value={policy.service}
                onChange={(e) => patch({ service: e.target.value })}
              />
            </label>
            <label className="df-wide">
              Rationale
              <textarea
                required
                maxLength={2000}
                rows={2}
                placeholder="What must stay true, even when a request is retried?"
                value={policy.rationale}
                onChange={(e) => patch({ rationale: e.target.value })}
              />
            </label>
            <label className="df-wide">
              Decision source (optional)
              <input
                maxLength={500}
                placeholder="Checkpoint ID, ticket or policy reference"
                value={policy.source}
                onChange={(e) => patch({ source: e.target.value })}
              />
            </label>
          </div>
          <section className="df-panel df-stack">
            <h2>Acceptance checks</h2>
            <p>
              Use a dotted path like <code>retry.status</code> or{" "}
              <code>items.0.id</code>. For exact matches, <code>200</code> is a
              number and <code>"200"</code> is text.
            </p>
            {paths.length > 0 && (
              <>
                <datalist id="df-paths">
                  {paths.map((path) => (
                    <option key={path} value={path} />
                  ))}
                </datalist>
                <details className="df-details">
                  <summary>
                    <Braces /> Available fields in the first input
                  </summary>
                  <div className="df-paths">
                    {paths.map((path) => (
                      <code key={path}>{path}</code>
                    ))}
                  </div>
                </details>
              </>
            )}
            {policy.rules.map((r, i) => (
              <div className="df-rule" key={i}>
                <label>
                  Field path
                  <input
                    aria-label={"Field path " + (i + 1)}
                    list="df-paths"
                    required
                    maxLength={256}
                    value={r.path}
                    placeholder="retry.status"
                    onChange={(e) => update(i, { path: e.target.value })}
                  />
                </label>
                <label>
                  Condition
                  <select
                    aria-label={"Condition " + (i + 1)}
                    value={r.op}
                    onChange={(e) =>
                      update(i, {
                        op: e.target.value as Rule["op"],
                        value: e.target.value === "exists" ? "" : r.value,
                      })
                    }
                  >
                    {Object.entries(operations).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {r.op === "same" ? "Compare with" : "Expected"}
                  <input
                    aria-label={
                      (r.op === "same" ? "Compare with " : "Expected ") +
                      (i + 1)
                    }
                    disabled={r.op === "exists"}
                    required
                    maxLength={500}
                    value={r.value}
                    list={r.op === "same" ? "df-paths" : undefined}
                    placeholder={
                      r.op === "same"
                        ? "first.status"
                        : r.op === "exists"
                          ? "Non-null"
                          : "200"
                    }
                    onChange={(e) => update(i, { value: e.target.value })}
                  />
                </label>
                <button
                  type="button"
                  className="icon"
                  disabled={policy.rules.length === 1}
                  aria-label={"Remove check " + (i + 1)}
                  onClick={() =>
                    patch({ rules: policy.rules.filter((_, j) => j !== i) })
                  }
                >
                  <X />
                </button>
              </div>
            ))}
            <button
              type="button"
              disabled={policy.rules.length >= 24}
              onClick={() => patch({ rules: [...policy.rules, blankRule()] })}
            >
              <Plus />
              Add check
            </button>
          </section>
          <div className="df-panel df-stack">
            <label>
              Reviewer
              <input
                required
                maxLength={120}
                value={policy.reviewer}
                autoComplete="off"
                placeholder="Name or alias"
                onChange={(e) => patch({ reviewer: e.target.value })}
              />
            </label>
            <label className="df-confirm">
              <input
                type="checkbox"
                required
                checked={signed}
                onChange={(e) => sign(e.target.checked)}
              />
              I approve these checks for version{" "}
              {(file?.revisions.length ?? 0) + 1}. Future edits will require a
              new approval.
            </label>
            <p>
              {shared
                ? "Approving shares this version and your reviewer label with " +
                  shared +
                  ". Only use sanitized data."
                : "Approval records your label on this browser. It does not verify identity. Only use sanitized data."}
            </p>
          </div>
          <ErrorNote>{error}</ErrorNote>
          <div className="df-actions">
            {cancel ? (
              <button type="button" onClick={cancel}>
                Cancel
              </button>
            ) : (
              <a href={file ? "#review/" + file.id : "#reviews"}>Cancel</a>
            )}
            <button
              type="submit"
              className="primary"
              disabled={!signed || busy}
            >
              <ShieldCheck />
              {busy ? "Saving…" : "Approve contract"}
            </button>
          </div>
        </fieldset>
      </form>
    </>
  );
}

export function RuleList({ revision }: { revision: Revision }) {
  return (
    <div className="df-rules">
      {revision.policy.rules.map((r, i) => (
        <div key={i}>
          <code>{r.path}</code>
          <span>{operations[r.op]}</span>
          <code>{r.value}</code>
        </div>
      ))}
    </div>
  );
}
type Input = { id: number; label: string; text: string };
function editorText(value: unknown) {
  const text = pretty(value);
  return new TextEncoder().encode(text).length <= 524288
    ? text
    : JSON.stringify(value);
}
export function EvidenceForm({
  file,
  candidates,
  save,
  shared,
  cancel,
}: {
  shared?: string;
  cancel?: () => void;
  file: CaseFile;
  candidates?: Candidate[];
  save: (rows: Candidate[]) => Promise<void>;
}) {
  const revision = file.revisions.at(-1)!;
  const [rows, setRows] = useState<Input[]>(() =>
    candidates?.length
      ? candidates.map(({ label, evidence }, id) => ({
          id,
          label,
          text: editorText(evidence),
        }))
      : [{ id: 0, label: "Candidate A", text: "" }],
  );
  const counter = useRef(rows.length);
  const [error, fail] = useState(""),
    [busy, lock] = useState(false);
  function patch(id: number, change: Partial<Input>) {
    setRows((old) =>
      old.map((row) => (row.id === id ? { ...row, ...change } : row)),
    );
    fail("");
  }
  async function load(id: number, file: File) {
    lock(true);
    try {
      const text = await loadJSON(file, 524288);
      parseEvidence(text);
      patch(id, { text });
    } catch (e) {
      fail(explain(e));
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <TaskHeader step={2} title="Compare evidence">
        Paste or upload one JSON object per build.{" "}
        {shared
          ? "Running checks shares all inputs and results with " +
            shared +
            " in Convex. Only use sanitized data."
          : "Each input is saved in this browser when you run checks."}
      </TaskHeader>
      <details className="df-panel df-details" open>
        <summary>
          <LockKeyhole />
          {revision.policy.name} · v{revision.version}
        </summary>
        <RuleList revision={revision} />
      </details>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          lock(true);
          try {
            const values = rows.map((row) => {
              try {
                return { label: row.label, evidence: parseEvidence(row.text) };
              } catch (e) {
                throw new Error(row.label + " — " + explain(e));
              }
            });
            await save(values);
          } catch (e) {
            fail(explain(e));
            lock(false);
          }
        }}
      >
        <fieldset className="df-form" disabled={busy}>
          <div className="df-inputs">
            {rows.map((row, i) => (
              <section key={row.id} className="df-panel df-stack">
                <div className="df-split">
                  <h2>Input {i + 1}</h2>
                  {rows.length > 1 && (
                    <button
                      className="icon"
                      type="button"
                      aria-label={"Remove candidate " + (i + 1)}
                      onClick={() => {
                        setRows(rows.filter((r) => r.id !== row.id));
                        fail("");
                      }}
                    >
                      <X />
                    </button>
                  )}
                </div>
                <label>
                  Candidate {i + 1}
                  <input
                    required
                    maxLength={80}
                    aria-label={"Candidate " + (i + 1)}
                    value={row.label}
                    onChange={(e) => patch(row.id, { label: e.target.value })}
                  />
                </label>
                <label>
                  Evidence {i + 1}
                  <textarea
                    required
                    spellCheck={false}
                    rows={11}
                    className="df-json"
                    aria-label={"Evidence " + (i + 1)}
                    value={row.text}
                    placeholder={'{\n  "retry": { "status": 200 }\n}'}
                    onChange={(e) => patch(row.id, { text: e.target.value })}
                  />
                </label>
                <div className="df-split">
                  <button
                    type="button"
                    onClick={() =>
                      document.getElementById("df-input-" + row.id)?.click()
                    }
                  >
                    <FileUp />
                    Load file
                  </button>
                  <input
                    hidden
                    id={"df-input-" + row.id}
                    type="file"
                    aria-label={"Load JSON " + (i + 1)}
                    accept=".json,application/json"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void load(row.id, f);
                      e.target.value = "";
                    }}
                  />
                  <small>Up to 512 KiB</small>
                </div>
              </section>
            ))}
          </div>
          <div className="df-split">
            <button
              type="button"
              disabled={rows.length >= 6}
              onClick={() => {
                const id = counter.current++;
                setRows([
                  ...rows,
                  {
                    id,
                    label:
                      "Candidate " +
                      (id < 26 ? String.fromCharCode(65 + id) : id + 1),
                    text: "",
                  },
                ]);
              }}
            >
              <Plus />
              Add candidate
            </button>
            <small>{rows.length} of 6 inputs</small>
          </div>
          <ErrorNote>{error}</ErrorNote>
          <div className="df-actions">
            {cancel ? (
              <button type="button" onClick={cancel}>
                Cancel
              </button>
            ) : (
              <a href={"#review/" + file.id}>Back to review</a>
            )}
            <button type="submit" className="primary" disabled={busy}>
              Run checks
              <ArrowRight />
            </button>
          </div>
        </fieldset>
      </form>
    </>
  );
}
