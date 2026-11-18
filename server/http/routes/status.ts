import { sql } from "drizzle-orm";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { configSchema } from "@/features/admin/settings/schema";
import { getConfig, publicConfig } from "@/server/services/settings/config";
import { collaborationURL } from "@/server/collaboration/access";
import { storage } from "@/server/services/assets/storage";
import { json, type PlatformRequest } from "../platform-request";

/** 公开的服务能力与配置状态。 未命中时交给后续路由处理。 */
export async function statusRoute({
  route,
  method,
}: PlatformRequest): Promise<Response | undefined> {
  if (route === "status" && method === "GET") {
    let ready = false;
    if (process.env.DATABASE_URL) {
      try {
        await db().execute(sql.raw("select 1 from moge.users limit 1"));
        ready = true;
      } catch {}
    }
    return json({
      database: ready,
      wallet: ready && !!process.env.NEXT_PUBLIC_REOWN_PROJECT_ID,
      collaboration:
        ready && !!process.env.COLLAB_SECRET && !!collaborationURL(),
      storage:
        !!process.env.SUPABASE_URL && !!process.env.SUPABASE_SERVICE_ROLE_KEY,
      config: publicConfig(ready ? await getConfig() : configSchema.parse({})),
    });
  }
}
