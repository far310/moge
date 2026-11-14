import { sql } from "drizzle-orm";
import { db } from "@/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Process/database readiness only; external integrations have their own probes. */
export async function GET() {
  try {
    await db().execute(sql`select 1 from moge.users limit 1`);
    return Response.json(
      { ready: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { ready: false },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
