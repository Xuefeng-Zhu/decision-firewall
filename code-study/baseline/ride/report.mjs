import { rideMinutes } from "./clock.mjs";
import { usageBlocks } from "./blocks.mjs";

// All timestamps are whole minutes on a shared clock.
export function report(trips) {
  return trips
    .filter((trip) => trip.closedAt != null)
    .map((trip) => {
      const minutes = rideMinutes(trip);
      return { id: trip.id, minutes, blocks: usageBlocks(minutes) };
    });
}
