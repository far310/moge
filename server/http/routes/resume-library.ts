import { freezeAssets } from "@/server/services/templates/community";
import { snapshotSchema } from "@/features/resume/model/model";
import { rateLimit } from "@/server/services/account/credits";
import { resumeSchema } from "@/features/resume/model/model";
import { z } from "zod";
import { and, eq, desc } from "drizzle-orm";
import { db } from "@/server/db";
import { claims, documents } from "@/server/db/schema";
import { body } from "@/server/http/body";
import {
  createCloud,
  parseResumeInput,
  claimResume,
} from "@/server/services/resume/documents";
import { fromTemplate } from "@/server/services/templates/templates";
import { json, uuid, type PlatformRequest } from "../platform-request";
import type { User } from "@/server/auth/session";

/** 列出、创建或认领账户的云端原稿。 未命中时交给后续路由处理。 */
export async function resumeLibraryRoute(
  { request, route, method }: PlatformRequest,
  user: User,
): Promise<Response | undefined> {
  if (route === "resumes" && method === "GET")
    return json(
      await db()
        .select({
          id: documents.id,
          resume: documents.resume,
          revision: documents.revision,
          sourceKind: documents.sourceKind,
          updatedAt: documents.updatedAt,
        })
        .from(documents)
        .where(
          and(eq(documents.ownerId, user.id), eq(documents.deleted, false)),
        )
        .orderBy(desc(documents.updatedAt)),
    );
  if (route === "resumes" && method === "POST") {
    const b = z
      .object({
        resume: z.unknown().optional(),
        templateId: z.string().optional(),
        title: z.string().trim().max(80).optional(),
        requestId: z.string().uuid().optional(),
      })
      .parse(await body(request));
    await rateLimit("create:" + user.id, 40);
    // 使用模板时，名称可由新建弹窗指定；正文与版式取已发布快照。
    const d = b.templateId
      ? await fromTemplate(user, b.templateId, b.requestId, b.title)
      : await createCloud(
          user,
          await freezeAssets(user, parseResumeInput(b.resume)),
          b.requestId,
        );
    return json({ id: d.id }, 201);
  }
  if (route === "claims" && method === "GET")
    return json(
      await db()
        .select({ localId: claims.localId, documentId: claims.documentId })
        .from(claims)
        .innerJoin(documents, eq(documents.id, claims.documentId))
        .where(and(eq(claims.userId, user.id), eq(documents.deleted, false))),
    );
  if (route === "claims" && method === "POST") {
    const b = z
      .object({
        resume: z.unknown(),
        choice: z.enum(["inspect", "copy", "replace", "skip"]),
        history: snapshotSchema.array().max(30).default([]),
      })
      .parse(await body(request, 25_000_000));
    await rateLimit("claim:" + user.id, 40);
    const resume = await freezeAssets(user, resumeSchema.parse(b.resume));
    const history = await Promise.all(
      b.history.map(async (h) => ({
        ...h,
        resume: await freezeAssets(user, h.resume),
      })),
    );
    return json(await claimResume(user, resume, b.choice, history));
  }
}
