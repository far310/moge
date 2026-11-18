import { z } from "zod";
import { body } from "@/server/http/body";
import { isAdmin } from "@/server/auth/permissions";
import { sessionCookie, logout } from "@/server/auth/session";
import { challenge, verifyLogin } from "@/server/auth/wallet";
import { json, type PlatformRequest } from "../platform-request";

/** 钱包签名挑战、校验及退出。 未命中时交给后续路由处理。 */
export async function walletRoute({
  request,
  route,
  method,
}: PlatformRequest): Promise<Response | undefined> {
  if (route === "auth/challenge" && method === "POST")
    return json(await challenge(request));
  if (route === "auth/verify" && method === "POST") {
    const b = z
      .object({
        id: z.string().max(300),
        message: z.string().max(4000),
        signature: z.string().regex(/^0x[a-fA-F0-9]+$/),
      })
      .parse(await body(request));
    const result = await verifyLogin(b.id, b.message, b.signature as "0x");
    return json(
      { user: { ...result.user, admin: isAdmin(result.user.wallet) } },
      200,
      { "Set-Cookie": sessionCookie(result.raw) },
    );
  }
  if (route === "auth/logout" && method === "POST") {
    await logout(request);
    return json({ ok: true }, 200, { "Set-Cookie": sessionCookie("", 0) });
  }
}
