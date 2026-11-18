import { isAdmin } from "@/server/auth/permissions";
import { currentUser } from "@/server/auth/session";
import { json, type PlatformRequest } from "../platform-request";

/** 读取浏览器会话；云服务未配置时按访客处理。 未命中时交给后续路由处理。 */
export async function sessionRoute({
  request,
  route,
  method,
}: PlatformRequest): Promise<Response | undefined> {
  if (route === "auth/session" && method === "GET") {
    const u = process.env.DATABASE_URL ? await currentUser(request) : null;
    return json({ user: u ? { ...u, admin: isAdmin(u.wallet) } : null });
  }
}
