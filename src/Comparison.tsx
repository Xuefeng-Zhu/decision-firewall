import {
  ArrowRight,
  ChevronRight,
  GitFork,
  GitBranch,
  RotateCcw,
  Boxes,
  Package,
  CircleAlert,
  Check,
  Radio,
  OctagonX,
  ShieldCheck,
  VolumeX,
  type LucideIcon,
} from "lucide-react";
import { variants } from "../shared/verify";
import type { Observation, Run, Variant } from "../shared/model";
import { label, Parcel, Outcome, short, type Select } from "./ui";

const icons: Record<Variant, LucideIcon> = {
  broken: OctagonX,
  quiet: VolumeX,
  fixed: ShieldCheck,
};

export function Comparison({
  incident,
  run,
  active,
  select,
}: {
  incident: Observation;
  run?: Run;
  active: Variant;
  select: Select;
}) {
  return (
    <section className="card comparison" aria-labelledby="comparison-title">
      <div className="card-head">
        <h2 id="comparison-title">
          <GitFork />
          Replay comparison
        </h2>
        <span className="meta">
          <Radio />
          {run ? "Run " + short(run.hash) : "Local Sentry SDK"}
        </span>
      </div>
      <div className="canvas">
        <div className="flow">
          <div className="order">
            <Parcel />
            <strong>{incident.orderId}</strong>
            <small>Synthetic order</small>
          </div>
          <span className="route">
            <span>Lost response</span>
            <ArrowRight />
          </span>
          <div className="retry">
            <span>
              <RotateCcw />
            </span>
            <strong>Retry</strong>
            <small>Same key</small>
          </div>
          <svg
            className="fork"
            aria-hidden="true"
            viewBox="0 0 100 200"
            preserveAspectRatio="none"
          >
            <path d="M0 73H32M32 73V17Q32 0 49 0H100M32 73V183Q32 200 49 200H100M32 100H100" />
            <circle cx="32" cy="73" r="4" />
          </svg>
        </div>
        <div className="lanes" role="group" aria-label="Inspect implementation">
          {variants.map((v, i) => {
            const result = run?.results[i];
            const o = result?.observation ?? (i === 0 ? incident : undefined);
            const Icon = icons[v];
            const count = o?.shipments.length;
            return (
              <button
                key={v}
                disabled={!o}
                aria-pressed={active === v}
                className={"lane " + v}
                onClick={() => select(v)}
              >
                <span className="name">
                  <span className="branch">
                    <Icon />
                  </span>
                  {label[v]}
                </span>
                {o ? (
                  <>
                    <span className="signal">
                      {o.trace.errors.length ? (
                        <>
                          <CircleAlert className="bad" />{" "}
                          {o.trace.errors.length} error
                        </>
                      ) : (
                        <>
                          <Check className="good" />
                          No errors
                        </>
                      )}
                    </span>
                    <span className="shipment">
                      {count === 1 ? <Package /> : <Boxes />}
                      {count} shipment{count === 1 ? "" : "s"}
                    </span>
                  </>
                ) : (
                  <span className="waiting">
                    <GitBranch />
                    Awaiting replay
                  </span>
                )}
                <Outcome verdict={result?.verdict} />
                <ChevronRight className="chev" />
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
