import type { Config, Input } from "./tasks.ts";

// The workload interprets data only. Model output is never evaluated as code.
export function handle(
  id: string,
  config: Record<string, string | number | boolean | null>,
  input: Input,
): Config {
  if (Object.values(config).includes(null) || config.status === 500)
    return { status: 500 };
  switch (id) {
    case "confirm": {
      const db = [input.receipt];
      if (config.enqueueShipment) db.push(input.receipt + 1);
      return {
        status: Number(config.status),
        receipt:
          config.receipt === "original"
            ? input.receipt
            : config.receipt === "new"
              ? input.receipt + 1
              : "",
        shipments: db.length,
      };
    }
    case "renew":
      return {
        expires: input[String(config.extendFrom)] + Number(config.days),
      };
    case "return": {
      const elapsed = input.today - input[String(config.start)];
      return {
        eligible:
          elapsed < Number(config.days) ||
          (elapsed === config.days && config.includeFinalDay === true),
      };
    }
    case "seats": {
      const queue = Array.from({ length: input.waiting }, (_, n) => n + 1);
      const offer =
        config.offerTo === "newest"
          ? queue.pop()
          : config.offerTo === "oldest"
            ? queue.shift()
            : undefined;
      return {
        reservedFor: offer ?? 0,
        until: offer ? input.now + Number(config.holdHours) : 0,
      };
    }
    case "digest": {
      const pending = Array.from({ length: input.backlog }, (_, n) => n + 1);
      if (config.order === "newest") pending.reverse();
      return {
        delivered: pending.slice(0, Number(config.maxIssues)).join(","),
      };
    }
    case "stock": {
      const replenish = input.onHand <= Number(config.triggerAt);
      return {
        unitsRequested: replenish
          ? Math.max(Number(config.fillTo) - input.onHand, 0)
          : 0,
      };
    }
    case "booking":
      return {
        status: Number(config.status),
        reservation:
          config.occupant === "keep"
            ? input.existing
            : config.occupant === "replace"
              ? input.incoming
              : 0,
      };
    case "dispatch":
      return {
        dispatchDay:
          input.today +
          Number(
            input.hour * 60 + input.minute > Number(config.cutoffHour) * 60 ||
              (input.hour === config.cutoffHour &&
                input.minute === 0 &&
                !config.includeCutoff),
          ),
      };
    default:
      throw new Error("Unknown route");
  }
}
