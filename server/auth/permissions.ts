import { currentUser } from "./session";
import { requireThat } from "@/server/http/problem";

/** 判断钱包地址是否匹配服务端配置的管理员。 */
export function isAdmin(wallet: string) {
  return (
    !!process.env.ADMIN_WALLET &&
    wallet.toLowerCase() === process.env.ADMIN_WALLET.toLowerCase()
  );
}

/** 要求已登录用户；空会话返回 401。 */
export async function mustUser(request: Request) {
  const u = await currentUser(request);
  requireThat(u, 401, "请先用钱包签名登录");
  return u;
}
/** 要求当前会话用户拥有后台权限。 */
export async function mustAdmin(request: Request) {
  const u = await mustUser(request);
  requireThat(isAdmin(u.wallet), 403, "仅平台管理员可访问");
  return u;
}
