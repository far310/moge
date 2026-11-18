import { requireThat } from "./problem";
import { platformOrigin } from "@/server/config/origin";
/** 校验写入请求的 Origin，拒绝跨站来源。 */
export function assertOrigin(request: Request) {
  requireThat(
    matchesPlatformOrigin(request.headers.get("origin")),
    403,
    "请求来源不匹配",
  );
}
/** 校验标准 origin；仅在开发环境允许同端口的回环地址别名。 */
export function matchesPlatformOrigin(origin: string | null) {
  const expected = platformOrigin();
  if (origin === expected) return true;
  if (!origin || process.env.NODE_ENV === "production") return false;
  try {
    const actual = new URL(origin);
    const configured = new URL(expected);
    const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
    return (
      actual.origin === origin &&
      loopback.has(actual.hostname) &&
      loopback.has(configured.hostname) &&
      actual.protocol === configured.protocol &&
      actual.port === configured.port
    );
  } catch {
    return false;
  }
}
