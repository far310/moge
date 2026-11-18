import { translationLanguages } from "@/features/resume/translation/translation";
import { z } from "zod";
import { body } from "@/server/http/body";
import { runAI } from "@/server/services/editor/ai";
import { json, str, type PlatformRequest } from "../platform-request";
import type { User } from "@/server/auth/session";

/** 校验并提交简历 AI 任务。 未命中时交给后续路由处理。 */
export async function aiRoute(
  { request, route, method }: PlatformRequest,
  user: User,
): Promise<Response | undefined> {
  if (route === "ai" && method === "POST") {
    const b = z
      .object({
        task: z.enum(["diagnose", "polish", "translate"]),
        text: str,
        consent: z.literal(true),
        revision: z.string().length(64),
        targetLanguage: z.enum(translationLanguages).optional(),
      })
      .parse(await body(request));
    return json(
      await runAI(
        user,
        b.task,
        b.text
          .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
          .replace(/<img\b[^>]*>/gi, "")
          .replace(/data:image\/[^\s"'<>]+/gi, ""),
        b.revision,
        b.task === "translate" ? b.targetLanguage : undefined,
      ),
    );
  }
}
