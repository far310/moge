import { and, eq } from "drizzle-orm";
import { db } from "@/server/db";
import { shares } from "@/server/db/schema";
import { requireThat } from "@/server/http/problem";
import { documentAccess } from "@/server/services/resume/documents";
import { json, type PlatformRequest } from "../platform-request";
import type { User } from "@/server/auth/session";

/** 定位协作链接指向的云端原稿并校验访问权限。 未命中时交给后续路由处理。 */
export async function collaborationRoute(
  { path, method, share }: PlatformRequest,
  user: User,
): Promise<Response | undefined> {
  if (path[0] === "collaborate" && path[1] && method === "GET") {
    const [s] = await db()
      .select()
      .from(shares)
      .where(
        and(
          eq(shares.token, path[1]),
          eq(shares.mode, "edit"),
          eq(shares.enabled, true),
        ),
      );
    requireThat(s, 404, "编辑链接已关闭");
    await documentAccess(user, s.documentId, path[1]);
    return json({ id: s.documentId, share: path[1] });
  }
}
