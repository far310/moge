import { z } from "zod";
import { eq, asc, max } from "drizzle-orm";
import { db, lock } from "@/server/db/index";
import { templateRows, templateVersions, themeRows } from "@/server/db/schema";
import { templates as bundled } from "@/features/templates/config/templates";
import { themes } from "@/features/resume/config/themes";
import { publishedThemes, themeSchema } from "./themes";
import { appearanceSchema, createResume } from "@/features/resume/model/model";
import { hash } from "@/server/security/crypto";
import { requireThat } from "@/server/http/problem";
import { log } from "../settings/config";
import { createCloud } from "../resume/documents";
import type { User } from "@/server/auth/session";
import {
  templateDictionaryKey,
  templateDictionaryKindSchema,
  templateDictionaryNamespace,
} from "@/features/templates/config/template-dictionary";
import { sidebarHeadingMarker } from "@/features/resume/markdown/section-column";
import { getSystemDictionary, templateCatalogLock } from "./template-dictionary";
/** 模板草稿保存版式与栏宽，旧记录仍可通过主题标识读取原来的样式。 */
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
  layout: appearanceSchema.shape.layout,
  sidebarWidth: appearanceSchema.shape.sidebarWidth,
  css: z.string().max(12000).optional(),
  // V2 草稿保留完整外观，发布时再固化到独立快照。
  appearance: appearanceSchema.optional(),
  publishedAppearance: appearanceSchema.optional(),
  premium: z.boolean().default(false),
  cover: z.string().max(500).default(""),
});

/** 返回编辑所需的完整外观，按旧草稿关联的标识补齐缺少的版式字段。 */
export async function getAdminTemplate(id: string) {
  const [row] = await db().select().from(templateRows).where(eq(templateRows.id, id));
  requireThat(row, 404, "模板不存在");
  const draft = templateSchema.parse(row.draft);
  if (draft.layout) return { ...row, draft };
  const [legacyRow] = await db()
    .select({ draft: themeRows.draft, published: themeRows.published })
    .from(themeRows)
    .where(eq(themeRows.id, draft.theme));
  const legacy = themeSchema.safeParse(legacyRow?.published ?? legacyRow?.draft);
  const bundledLayout = themes.find((theme) => theme.id === draft.theme)?.style;
  return {
    ...row,
    draft: {
      ...draft,
      layout: legacy.data?.style ?? bundledLayout ?? "classic",
      css: legacy.data?.css ?? "",
    },
  };
}

/** 目录预览优先使用发布快照，早期记录仍从已发布的旧样式读取版式。 */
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
      const { appearance: _draftAppearance, ...template } = templateSchema.parse(t.published);
      const theme = availableThemes.find((x) => x.id === template.theme);
      const layout = template.publishedAppearance?.layout ?? template.layout ?? theme?.style;
      return {
        ...template,
        publishedTheme: layout
          ? { style: layout, css: template.publishedAppearance?.css ?? template.css ?? theme?.css ?? "" }
          : undefined,
      };
    });
}
/** 补齐内置目录及其可编辑草稿，已有模板保持数据库中的版本。 */
export async function seedTemplates() {
  for (const [i, t] of bundled.entries())
    await db()
      .insert(templateRows)
      .values({
        id: t.id,
        draft: { ...t, appearance: t.publishedAppearance, layout: t.publishedAppearance?.layout, premium: false, cover: "" },
        published: { ...t, premium: false, cover: "" },
        active: true,
        position: i,
      })
      .onConflictDoNothing();
}
/** 保存模板草稿。新目录条目排到末尾，编辑时沿用原位置。 */
export async function saveTemplate(
  raw: unknown,
  position: number | undefined,
  wallet: string,
) {
  const input = templateSchema.partial({ style: true }).parse(raw);
  const saved = await db().transaction(async (tx) => {
    await lock(tx, templateCatalogLock);
    const [previous] = await tx
      .select()
      .from(templateRows)
      .where(eq(templateRows.id, input.id));
    const previousDraft = templateSchema.safeParse(previous?.draft).data;
    const dictionary = await getSystemDictionary(tx);
    // 旧词条仍可原样保存，新增或变更只能选用启用中的词条。
    for (const kind of templateDictionaryKindSchema.options) {
      const value = input[kind];
      if (!value || value === previousDraft?.[kind]) continue;
      const key = templateDictionaryKey(value);
      const entry = dictionary.find((item) =>
        item.namespace === templateDictionaryNamespace[kind] &&
        item.active &&
        (item.code === key || templateDictionaryKey(item.label) === key),
      );
      requireThat(
        entry,
        400,
        `请从字典中选择已启用的${kind === "role" ? "岗位" : "分类"}`,
      );
      input[kind] = entry.label;
    }
    const layout = input.appearance?.layout ?? input.layout;
    // 目录仍可按既有风格筛选，工作台根据实际版式生成该标签。
    const hasSidebar = layout === "columns" || input.markdown.includes(sidebarHeadingMarker);
    let style = input.style;
    if (style === undefined) {
      if (hasSidebar) style = "双栏";
      else if (input.appearance?.fit) style = "一页纸";
      else style = layout === "minimal" ? "极简" : "经典";
    }
    const template = { ...input, style };
    let nextPosition = position ?? previous?.position;
    if (nextPosition === undefined) {
      const [last] = await tx
        .select({ position: max(templateRows.position) })
        .from(templateRows);
      nextPosition = (last.position ?? -1) + 1;
    }
    await tx
      .insert(templateRows)
      .values({ id: template.id, draft: template, position: nextPosition })
      .onConflictDoUpdate({
        target: templateRows.id,
        set: { draft: template, position: nextPosition, updatedAt: new Date() },
      });
    return template;
  });
  await log(wallet, "template.draft", saved.id);
  return saved;
}
/** 一次发布内容与外观，兼容只记录了关联样式的旧草稿。 */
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
    const legacy = draft.layout
      ? undefined
      : (await publishedThemes()).find((theme) => theme.id === draft.theme);
    requireThat(draft.layout || legacy, 409, "请在模板中设置版式并保存草稿");
    const value = {
      ...draft,
      publishedAppearance: draft.appearance ?? appearanceSchema.parse({
        theme: draft.theme,
        color: draft.color,
        layout: draft.layout ?? legacy?.style,
        sidebarWidth: draft.sidebarWidth,
        css: draft.css ?? legacy?.css,
        fit: draft.style === "一页纸",
      }),
    };
    await tx
      .update(templateRows)
      .set({ active, published: value, updatedAt: new Date() })
      .where(eq(templateRows.id, id));
    await tx.insert(templateVersions).values({ templateId: id, value });
  });
  await log(wallet, active ? "template.publish" : "template.unpublish", id);
}
/** 从已发布模板创建简历，使用发布时固化的内容与外观。 */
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
  const layout = t.publishedAppearance?.layout ?? t.layout;
  const legacy = layout
    ? undefined
    : (await publishedThemes()).find((theme) => theme.id === t.theme);
  requireThat(layout || legacy, 409, "模板的版式不可用");
  const appearance = t.publishedAppearance ?? appearanceSchema.parse({
    theme: t.theme,
    color: t.color,
    layout: layout ?? legacy?.style,
    sidebarWidth: t.sidebarWidth,
    css: t.css ?? legacy?.css,
    fit: t.style === "一页纸",
  });
  const resume = createResume(t.name + " · 我的简历", t.markdown, appearance);
  // 继承旧模板自定义样式的简历仍按编辑器的样式开关渲染。
  if (appearance.css) resume.plugins.push("css");
  return createCloud(
    user,
    resume,
    requestId,
    {sourceKind:"platform",sourceTemplate:id,sourceVersion:hash(JSON.stringify(t))},
  );
}
