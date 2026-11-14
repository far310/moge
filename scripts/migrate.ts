import { config } from "dotenv";
config({ path: ".env.local" });
async function main() {
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  const { db } = await import("../server/db");
  await migrate(db(), { migrationsFolder: "server/db/migrations" });
  console.log("MOGE database migrated");
  process.exit(0);
}
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
