import { useEffect, useRef, type ReactNode } from "react";
import {
  X,
  CircleCheck,
  CircleX,
  CircleDashed,
  type LucideIcon,
} from "lucide-react";
import type { Decision, Run, History, Variant } from "../shared/model";

export const label = {
  broken: "Original",
  quiet: "Quiet patch",
  fixed: "Correct fix",
};
export const stamp = (value: string) =>
  new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "UTC",
    hourCycle: "h23",
  }).format(new Date(value)) + " UTC";
export const short = (id: string) => id.slice(0, 8);
export const provenance = (d: Decision) =>
  d.proof
    ? "Entire checkpoint"
    : d.source === "sample"
      ? "Entire sample"
      : "Entire import · unverified";

export async function request<T>(endpoint: string, body?: object): Promise<T> {
  if (import.meta.env.MODE === "pages") {
    const { publicRequest } = await import("../hosted/request");
    return publicRequest<T>(endpoint, body);
  }
  const response = await fetch(
    "/api/" + endpoint,
    body === undefined
      ? undefined
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const value = await response.json();
  if (!response.ok) throw new Error(value.error ?? "Request failed.");
  return value;
}

export function replayHistory(workspace: History, run: Run): History {
  const pos = workspace.contracts.findIndex((c) => c.hash === run.contractHash);
  return {
    contracts: workspace.contracts.slice(0, pos + 1),
    runs: [run],
  };
}
export function download(workspace: History, run: Run) {
  const value = replayHistory(workspace, run);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
  a.download = "decision-firewall-" + short(run.hash) + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function Modal({
  children,
  title,
  close,
  icon: Icon,
}: {
  children: ReactNode;
  title: string;
  close: () => void;
  icon: LucideIcon;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="modal-head">
        <h2 id="modal-title">
          <Icon />
          {title}
        </h2>
        <button className="icon" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function Outcome({
  verdict,
}: {
  verdict: "verified" | "failed" | "inconclusive" | undefined;
}) {
  const Icon =
    verdict === "verified"
      ? CircleCheck
      : verdict === "failed"
        ? CircleX
        : CircleDashed;
  const title =
    verdict === "verified"
      ? "Verified"
      : verdict === "failed"
        ? "Failed"
        : verdict
          ? "Inconclusive"
          : "Pending";
  return (
    <span className={"badge " + (verdict ?? "pending")}>
      <Icon />
      {title}
    </span>
  );
}

export function Parcel({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={"parcel " + className}
      viewBox="0 0 124 114"
      fill="none"
    >
      <path d="m61 55 57 26-57 30L5 82z" fill="#d8d5fc" opacity=".52" />
      <path d="m61 56 50 23-50 26L11 80z" fill="#c5c0fa" />
      <g stroke="#3c32a4" strokeLinejoin="round" strokeWidth="1.8">
        <path d="m61 54 43-22v44L61 99z" fill="#6857db" />
        <path d="M18 32v44l43 23V54z" fill="#9689ff" />
        <path d="M61 10 18 32l43 22 43-22z" fill="#c6beff" />
        <path
          d="M33 24.3 76 46.4v16l3.5-4 3 1 3-4.5 3.5 1V39.6L46 17.7z"
          fill="#eceaff"
          strokeWidth="1.35"
        />
        <path d="M25 50v18l20 10V60z" fill="#fff" strokeWidth="1.25" />
      </g>
      <path
        d="m29 57 12 6m-12-2 9 4.5m-9-.5 11 5.5M94 68v6m3-8v6m3-8v6"
        stroke="#5444cb"
        strokeWidth="1.8"
      />
      <path d="m61 57 1 37M20 35l39 20" stroke="#ded9ff" strokeWidth="1.5" />
      <path
        d="M5 28h8M9 24v8m94-18h10m-5-5v10M4 62h6m-3-3v6m107-12h6m-3-3v6"
        stroke="#9c8ff8"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export type Select = (variant: Variant) => void;
