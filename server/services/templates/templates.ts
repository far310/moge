import { z } from "zod";
import { eq, asc } from "drizzle-orm";
import { db } from "@/server/db/index";
import { templateRows, templateVersions } from "@/server/db/schema";
import { templates as bundled } from "@/features/templates/config/templates";
import { themes } from "@/features/resume/config/themes";
import { publishedThemes } from "./themes";
import { appearanceSchema, createResume } from "@/features/resume/model/model";
import { hash } from "@/server/security/crypto";
import { requireThat } from "@/server/http/problem";
import { log } from "../settings/config";
import { createCloud } from "../resume/documents";
import type { User } from "@/server/auth/session";
export const templateSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,60}$/),
  name: z.string().min(1).max(80),
  role: z.string().max(100),
  category: z.string().min(1).max(50),
  style: z.string().max(40),
  theme: z.string().regex(/^[a-z0-9-]{1,60}$/),
  color: z.string().regex(/^#[a-f\d]{6}$/i),
  description: z.string().max(1000),
  markdown: z.string().min(1).max(150000),
  publishedAppearance: appearanceSchema.optional(),
  premium: z.boolean().default(false),
  cover: z.string().max(500).default(""),
});
export async function publishedTemplates() {
  if (!process.env.DATABASE_URL)
    return bundled.map((t) => ({ ...t, premium: false }));
  const availableThemes = await publishedThemes();
  return (
    await db()
      .select()
      .from(templateRows)
      .where(eq(templateRows.active, true))
      .orderBy(asc(templateRows.position))
  )
    .filter((t) => t.published)
    .map((t) => {
      const template = templateSchema.parse(t.published);
      const theme = availableThemes.find((x) => x.id === template.theme);
      return {
        ...template,
        publishedTheme: theme
          ? { style: theme.style, css: theme.css }
          : undefined,
      };
    });
}
export async function seedTemplates() {
  for (const [i, t] of bundled.entries())
    await db()
      .insert(templateRows)
      .values({
        id: t.id,
        draft: { ...t, premium: false, cover: "" },
        published: { ...t, premium: false, cover: "" },
        active: true,
        position: i,
      })
      .onConflictDoNothing();
}
export async function saveTemplate(
  raw: unknown,
  position: number,
  wallet: string,
) {
  const t = templateSchema.parse(raw);
  await db()
    .insert(templateRows)
    .values({ id: t.id, draft: t, position })
    .onConflictDoUpdate({
      target: templateRows.id,
      set: { draft: t, position, updatedAt: new Date() },
    });
  await log(wallet, "template.draft", t.id);
  return t;
}
export async function publishTemplate(
  id: string,
  active: boolean,
  wallet: string,
) {
  await db().transaction(async (tx) => {
    const [t] = await tx
      .select()
      .from(templateRows)
      .where(eq(templateRows.id, id));
    requireThat(t, 404, "模板不存在");
    const draft = templateSchema.parse(t.draft);
    const theme=(await publishedThemes()).find(x=>x.id===draft.theme);
    requireThat(theme,409,"关联主题尚未发布");
    const value={...draft,publishedAppearance:appearanceSchema.parse({theme:draft.theme,color:draft.color,layout:theme.style,css:theme.css,fit:draft.style==="一页纸"})};
    await tx
      .update(templateRows)
      .set({ active, published: value, updatedAt: new Date() })
      .where(eq(templateRows.id, id));
    await tx.insert(templateVersions).values({ templateId: id, value });
  });
  await log(wallet, active ? "template.publish" : "template.unpublish", id);
}
export async function fromTemplate(user: User, id: string, requestId?: string) {
  const [row] = await db()
    .select()
    .from(templateRows)
    .where(eq(templateRows.id, id));
  requireThat(row?.active && row.published, 404, "模板未发布");
  const t = templateSchema.parse(row.published);
  requireThat(
    !t.premium || user.vip,
    403,
    "该模板需要永久 VIP",
    "VIP_REQUIRED",
  );
  const theme = (await publishedThemes()).find((x) => x.id === t.theme);
  requireThat(theme, 409, "关联主题尚未发布");
  return createCloud(
    user,
    createResume(t.name + " · 我的简历", t.markdown, {
      ...t.publishedAppearance,
      theme: t.theme,
      color: t.color,
      layout: t.publishedAppearance?.layout || theme.style,
      css: t.publishedAppearance?.css ?? theme.css,
      fit: t.style === "一页纸",
    }),
    requestId,
    {sourceKind:"platform",sourceTemplate:id,sourceVersion:hash(JSON.stringify(t))},
  );
}
