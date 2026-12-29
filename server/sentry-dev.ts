import { initializeDevelopmentDelivery } from "./telemetry.ts";
import { convexStore } from "./convex.ts";
import { deliveryApproval, replay, receipt } from "./replay.ts";

try {
  const store = convexStore("http://127.0.0.1:5392");
  const approved = await deliveryApproval(
    await store.history(),
    process.env.DF_APPROVED_CONTRACT_SHA256,
  );
  initializeDevelopmentDelivery();
  const run = await replay(store, approved);
  console.log(JSON.stringify(receipt(run), null, 2));
  console.log(
    "Sentry intake returned success. Check indexing separately. Refresh the local Convex review.",
  );
} catch {
  console.error(
    "Delivery stopped. Check the contract, project, quota and permissions. Inspect for partial intake before retrying. See docs/sentry.md.",
  );
  process.exitCode = 1;
}
