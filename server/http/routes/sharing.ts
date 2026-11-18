import { z } from "zod";
import { requireThat } from "@/server/http/problem";
import { snapshot } from "@/server/services/resume/documents";
import { preview, recordEvent } from "@/server/services/sharing/sharing";
import { json, type PlatformRequest } from "../platform-request";

/** 读取发布快照并记录查看与下载。 未命中时交给后续路由处理。 */
export async function sharingRoute({
  request,
  path,
  method,
}: PlatformRequest): Promise<Response | undefined> {
  if (path[0] === "share" && path[1]) {
    const token = path[1];
    requireThat(
      /^(?:[A-Za-z0-9]{5}|[\w-]{40,80})$/.test(token),
      404,
      "分享链接无效",
    );
    const s = await preview(token, path[2] === "pdf");
    if (method === "GET" && !path[2])
      return json({ resume: s.snapshot, pdf: s.pdf });
    if (method === "POST" && path[2] === "view") {
      const b = z
        .object({ source: z.string().max(2048).optional() })
        .parse(await request.json().catch(() => ({})));
      await recordEvent(request, s.documentId, "view", b.source || "");
      return json({ ok: true });
    }
    if (method === "POST" && path[2] === "pdf") {
      await recordEvent(request, s.documentId, "download");
      return json({ resume: s.snapshot });
    }
  }
}
