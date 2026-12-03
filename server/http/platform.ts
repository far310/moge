import { communityRoute } from "@/server/http/routes/community";
import { z } from "zod";
import { assertOrigin } from "@/server/http/origin";
import { Problem, requireThat } from "@/server/http/problem";
import { currentUser } from "@/server/auth/session";
import { mustUser } from "@/server/auth/permissions";
import { readAsset } from "@/server/services/assets/storage";
import { statusRoute } from "./routes/status";
import { sessionRoute } from "./routes/session";
import { walletRoute } from "./routes/wallet";
import { sharingRoute } from "./routes/sharing";
import { accountRoute } from "./routes/account";
import { resumeLibraryRoute } from "./routes/resume-library";
import { collaborationRoute } from "./routes/collaboration";
import { documentsRoute } from "./routes/documents";
import { assetsRoute } from "./routes/assets";
import { paymentsRoute } from "./routes/payments";
import { aiRoute } from "./routes/ai";
import { adminRoute } from "./routes/admin";
import { json, uuid } from "./platform-request";
import type { CommunityDraft } from "@/types/business/templates/community";

type Context = { params: Promise<{ path: string[] }> };
/** 按公开状态、会话、业务和后台的既有顺序分发请求，并统一处理错误。 */
export async function handlePlatformRequest(
  request: Request,
  context: Context,
  renderCommunityPaper?: (draft: CommunityDraft) => string,
) {
  try {
    const { path } = await context.params,
      route = path.join("/"),
      method = request.method;
    const url = new URL(request.url),
      share = url.searchParams.get("share") || undefined;
    const ctx = { request, path, route, method, url, share };
    if (method !== "GET") assertOrigin(request);
    const statusRouteResponse = await statusRoute(ctx);
    if (statusRouteResponse) return statusRouteResponse;
    const sessionRouteResponse = await sessionRoute(ctx);
    if (sessionRouteResponse) return sessionRouteResponse;
    requireThat(
      process.env.DATABASE_URL,
      503,
      "云端服务尚未配置，请稍后重试",
      "NOT_CONFIGURED",
    );
    const walletRouteResponse = await walletRoute(ctx);
    if (walletRouteResponse) return walletRouteResponse;
    const sharingRouteResponse = await sharingRoute(ctx);
    if (sharingRouteResponse) return sharingRouteResponse;
    if (path[0] === "assets" && path[1] && method === "GET")
      return readAsset(uuid.parse(path[1]), await currentUser(request), share);
    const communityResponse = await communityRoute(request, path, renderCommunityPaper);
    if (communityResponse) return communityResponse;
    const u = await mustUser(request);
    const accountRouteResponse = await accountRoute(ctx, u);
    if (accountRouteResponse) return accountRouteResponse;
    const resumeLibraryRouteResponse = await resumeLibraryRoute(ctx, u);
    if (resumeLibraryRouteResponse) return resumeLibraryRouteResponse;
    const collaborationRouteResponse = await collaborationRoute(ctx, u);
    if (collaborationRouteResponse) return collaborationRouteResponse;
    const documentsRouteResponse = await documentsRoute(ctx, u);
    if (documentsRouteResponse) return documentsRouteResponse;
    const assetsRouteResponse = await assetsRoute(ctx, u);
    if (assetsRouteResponse) return assetsRouteResponse;
    const paymentsRouteResponse = await paymentsRoute(ctx, u);
    if (paymentsRouteResponse) return paymentsRouteResponse;
    const aiRouteResponse = await aiRoute(ctx, u);
    if (aiRouteResponse) return aiRouteResponse;
    const adminRouteResponse = await adminRoute(ctx);
    if (adminRouteResponse) return adminRouteResponse;
    return json({ message: "接口不存在" }, 404);
  } catch (error) {
    if (error instanceof z.ZodError)
      return json(
        {
          message: error.issues.map((x) => x.message).join("；"),
          code: "INVALID_INPUT",
        },
        400,
      );
    if (error instanceof Problem)
      return json(
        { message: error.message, code: error.code, detail: error.detail },
        error.status,
      );
    console.error(
      "Platform request failed:",
      JSON.stringify({
        path: new URL(request.url).pathname,
        name: error instanceof Error ? error.name : "Unknown",
        stack:
          error instanceof Error
            ? error.stack?.split("\n").slice(1, 6).join("\n")
            : undefined,
        cause:
          error instanceof Error && error.cause instanceof Error
            ? error.cause.name
            : undefined,
      }),
    );
    return json(
      {
        message: "服务暂不可用，请稍后重试",
        code: "SERVICE_ERROR",
      },
      503,
    );
  }
}
