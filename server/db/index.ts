import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";
let pool: Pool | undefined;
export function db() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_UNAVAILABLE");
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 8,
      connectionTimeoutMillis: 5000,
      ssl:
        process.env.DATABASE_SSL === "true"
          ? { rejectUnauthorized: true }
          : undefined,
    });
    pool.on("error", (error: Error & { code?: string }) => {
      console.error("Database idle connection closed", error.code || "UNKNOWN");
    });
  }
  return drizzle(pool, { schema });
}
export type DB = ReturnType<typeof db>;
export type TX = Parameters<Parameters<DB["transaction"]>[0]>[0];
export async function lock(tx: TX, key: string) {
  const { sql } = await import("drizzle-orm");
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${key},0))`,
  );
}

export async function closeDatabase() {
  await pool?.end();
  pool = undefined;
}
