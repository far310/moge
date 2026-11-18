import { config } from "dotenv";
config({ path: ".env.local" });
import { eq, and, lt, isNotNull } from "drizzle-orm";
import { db, closeDatabase } from "../server/db";
import { orders, users, events, nonces, sessions } from "../server/db/schema";
import { cleanupDeletedAssets } from "../server/services/assets/storage";
import { verifyOrder } from "../server/services/account/payments";
async function tick() {
  const pending = await db()
    .select({ order: orders, user: users })
    .from(orders)
    .innerJoin(users, eq(users.id, orders.userId))
    .where(and(eq(orders.status, "pending"), isNotNull(orders.submittedHash)))
    .limit(100);
  for (const { order, user } of pending) {
    if (stopping) return;
    if (!order.submittedHash) continue;
    try {
      await verifyOrder(user, order.id, order.submittedHash);
    } catch {
      /* Await inclusion/confirmations or retry transport errors without granting VIP. */
    }
  }
  await cleanupDeletedAssets();
  await db()
    .delete(events)
    .where(lt(events.createdAt, new Date(Date.now() - 90 * 86400000)));
  await db().delete(nonces).where(lt(nonces.expiresAt, new Date()));
  await db().delete(sessions).where(lt(sessions.expiresAt, new Date()));
}
let stopping = false;
let active: Promise<void> | undefined;
function run() {
  if (active || stopping) return;
  active = tick()
    .catch((e) => {
      console.error("Worker unavailable:", (e as Error).name);
    })
    .finally(() => {
      active = undefined;
    });
}
run();
const interval = setInterval(run, 15000);
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => {
    stopping = true;
    clearInterval(interval);
    void (async () => {
      await active;
      await closeDatabase();
    })().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  });
