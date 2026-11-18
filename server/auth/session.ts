import { and, eq, gt } from "drizzle-orm";
import { db } from "@/server/db";
import { sessions, users } from "@/server/db/schema";
import { hash } from "@/server/security/crypto";
/** 会话关联的数据库用户，仅供服务端使用。 */
export type User = typeof users.$inferSelect;
/** 从请求头提取指定 Cookie 的原始值。 */
export function cookie(request: Request, name: string) {
  return (
    request.headers
      .get("cookie")
      ?.split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith(`${name}=`))
      ?.slice(name.length + 1) || ""
  );
}
/** 生成登录或清除会话时使用的 Cookie 头。 */
export const sessionCookie = (value: string, age = 604800) =>
  `moge_session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
/** 按请求 Cookie 查询尚未过期的会话用户。 */
export async function currentUser(request: Request): Promise<User | null> {
  const raw = cookie(request, "moge_session");
  if (!raw) return null;
  return userFromSession(raw);
}
/** 按原始会话凭据的摘要查询用户，过期或无效时返回 null。 */
export async function userFromSession(raw: string) {
  const [r] = await db()
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, hash(raw)), gt(sessions.expiresAt, new Date())));
  return r?.user ?? null;
}
/** 删除当前请求关联的会话。 */
export async function logout(request: Request) {
  await db()
    .delete(sessions)
    .where(eq(sessions.id, hash(cookie(request, "moge_session"))));
}
