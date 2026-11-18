/** Deployment initialization: migrate, then add missing built-in resources. */
import { config } from "dotenv";
config({ path: ".env.local" });
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, closeDatabase } from "../server/db";
import { seedTemplates } from "../server/services/templates/templates";
import { seedThemes } from "../server/services/templates/themes";

async function main() {
  try {
    await migrate(db(), { migrationsFolder: "server/db/migrations" });
    await seedThemes();
    await seedTemplates();
    console.log("MOGE database and bundled resources ready");
  } finally {
    await closeDatabase();
  }
}
main().catch((error) => {
  console.error(
    "MOGE initialization failed:",
    error instanceof Error ? error.name : "UNKNOWN",
  );
  process.exitCode = 1;
});
