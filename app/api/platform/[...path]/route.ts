import { handlePlatformRequest } from "@/server/http/platform";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 平台 API 使用同一分发入口，保留 Next.js 的 HTTP 方法绑定。 */
export const GET = handlePlatformRequest,
  POST = handlePlatformRequest,
  PATCH = handlePlatformRequest,
  DELETE = handlePlatformRequest;
