import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { aiJobs } from "@/server/db/schema";
import { isAdmin } from "@/server/auth/permissions";
import { getConfig, publicConfig } from "@/server/services/settings/config";
import { usage } from "@/server/services/resume/documents";
import { json, type PlatformRequest } from "../platform-request";
import type { User } from "@/server/auth/session";

/** 读取账户用量、配额与 AI 使用状态。 未命中时交给后续路由处理。 */
export async function accountRoute(
  { route, method }: PlatformRequest,
  user: User,
): Promise<Response | undefined> {
  if (route === "account" && method === "GET") {
    const c = await getConfig(),
      used = await usage(user);
    const jobs = await db()
      .select({ day: aiJobs.day, status: aiJobs.status })
      .from(aiJobs)
      .where(eq(aiJobs.userId, user.id));
    return json({
      user: { ...user, admin: isAdmin(user.wallet) },
      usage: used,
      quotas: c.quotas,
      ai: publicConfig(c).ai,
      jobs,
    });
  }
}
