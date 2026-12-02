import { z } from "zod";
import { and, eq, asc, max, sql } from "drizzle-orm";
import { db, lock } from "@/server/db/index";
import { templateRows, templateVersions, themeRows } from "@/server/db/schema";
import { collectionTemplates } from "./collection/catalog";
import { templates as existingTemplates } from "@/features/templates/config/templates";
import { themes } from "@/features/resume/config/themes";
import { publishedThemes, themeSchema } from "./themes";
import { paperAppearanceSchema as appearanceSchema, createResume } from "@/features/resume/model/model";
import { templateBaseStyle, templateCustomAppearanceSchema } from "@/features/templates/config/template-workbench";
import { hash } from "@/server/security/crypto";
import { requireThat } from "@/server/http/problem";
import { log } from "../settings/config";
import { createCloud } from "../resume/documents";
import type { User } from "@/server/auth/session";
import {
  templateDictionaryKey,
  templateDictionaryKindSchema,
  templateDictionaryNamespace,
  systemDictionaryStarter,
} from "@/features/templates/config/template-dictionary";
import { getSystemDictionary, getTemplateDictionary, templateCatalogLock } from "./template-dictionary";
import { formatSkillProgress } from "@/features/resume/markdown/skill-progress";
import { templateCoverUrl, templateMetadataColumns } from "./template-cover";
/** 图片重做模板追加到现有平台目录，继承正常的草稿和快照流程。 */
const bundled = [...existingTemplates, ...collectionTemplates];

/** 固定编号仅匹配上一版图片文字导入的模板和发布历史。 */
const legacyCollectionId = "^collection-[1-5]-[0-9]{3}$";
const legacyCollectionRow = sql`${templateRows.id} ~ ${legacyCollectionId}`;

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
  // 预设生效时暂存自定义样式，重新打开草稿后仍可切回。
  customAppearance: templateCustomAppearanceSchema.nullable().optional(),
  publishedAppearance: appearanceSchema.optional(),
  premium: z.boolean().default(false),
  cover: z.string().max(500).default(""),
});

/** 数据库快照还保留 JPEG 内容，普通模板接口继续使用封面地址。 */
const storedTemplateSchema = templateSchema.extend({ coverImage: z.string().optional() });

/** 返回编辑外观和还原基准，旧草稿仍按关联主题补齐版式。 */
export async function getAdminTemplate(id: string) {
  const [row] = await db().select(templateMetadataColumns).from(templateRows).where(eq(templateRows.id, id));
  requireThat(row, 404, "模板不存在");
  const draft = templateSchema.parse(row.draft);
  const original = bundled.find((template) => template.id === id);
  const published = templateSchema.safeParse(row.published).data;
  const baseline = original ?? published;
  const defaultAppearance = baseline?.publishedAppearance ??
    (baseline && appearanceSchema.parse({
      theme: baseline.theme,
      color: baseline.color,
      layout: (original ? undefined : published?.layout) ??
        themes.find((theme) => theme.id === baseline.theme)?.style ?? "classic",
      sidebarWidth: original ? undefined : published?.sidebarWidth,
      fit: baseline.style === "一页纸",
      css: original ? undefined : published?.css,
    }));
  if (draft.layout) return { ...row, draft, defaultAppearance };
  const [legacyRow] = await db()
    .select({ draft: themeRows.draft, published: themeRows.published })
    .from(themeRows)
    .where(eq(themeRows.id, draft.theme));
  const legacy = themeSchema.safeParse(legacyRow?.published ?? legacyRow?.draft);
  const bundledLayout = themes.find((theme) => theme.id === draft.theme)?.style;
  return {
    ...row,
    defaultAppearance,
    draft: {
      ...draft,
      layout: legacy.data?.style ?? bundledLayout ?? "classic",
      css: legacy.data?.css ?? "",
    },
  };
}

/** 把历史保存的分类编码或名称解析为在用词条，当前名称优先于编码别名。 */
function catalogCategoryLabels(categories: readonly { code: string; label: string }[]) {
  const labels = new Map(categories.map(({ code, label }) => [templateDictionaryKey(code), label]));
  for (const { label } of categories) labels.set(templateDictionaryKey(label), label);
  return labels;
}

/** 目录预览读取发布快照；求职方向由启用的分类字典解析，旧标签仍可用于搜索。 */
export async function publishedTemplates() {
  if (!process.env.DATABASE_URL) {
    const labels = catalogCategoryLabels(systemDictionaryStarter["template.category"]);
    return bundled.map((t) => ({
      ...t,
      style: templateBaseStyle(t.publishedAppearance ?? { theme: t.theme }).name,
      premium: false,
      catalogCategory: labels.get(templateDictionaryKey(t.category)) ?? null,
    }));
  }
  const [availableThemes, dictionary, rows] = await Promise.all([
    publishedThemes(),
    getTemplateDictionary(),
    db()
      .select({ published: templateMetadataColumns.published })
      .from(templateRows)
      .where(and(eq(templateRows.active, true), sql`not (${legacyCollectionRow})`))
      .orderBy(asc(templateRows.position)),
  ]);
  const labels = catalogCategoryLabels(dictionary.filter(({ kind, active }) => kind === "category" && active));
  return rows
    .filter((t) => t.published)
    .map((t) => {
      const { appearance: _draftAppearance, ...template } = templateSchema.parse(t.published);
      const theme = availableThemes.find((x) => x.id === template.theme);
      const layout = template.publishedAppearance?.layout ?? template.layout ?? theme?.style;
      return {
        ...template,
        style: templateBaseStyle(template.publishedAppearance ?? { theme: template.theme }).name,
        catalogCategory: labels.get(templateDictionaryKey(template.category)) ?? null,
        publishedTheme: layout
          ? { style: layout, css: template.publishedAppearance?.css ?? template.css ?? theme?.css ?? "" }
          : undefined,
      };
    });
}
/** 绑定参考模板左右布局中的旧占位文字及其进度条，供目录补种时使用。 */
const referenceSkillBars = [
  {
    side: "left",
    legacy: "`计算机 · 精通`",
    block: formatSkillProgress({ label: "计算机", level: "精通", value: 95 }),
  },
  {
    side: "right",
    legacy: "`英语 · 良好`",
    block: formatSkillProgress({ label: "英语", level: "良好", value: 65 }),
  },
] as const;

/** 将旧版参考模板中的占位布局替换为可编辑技能条，保留原记录的其他字段。 */
function upgradeLegacyReferenceSkillBars(value: unknown) {
  if (!value || typeof value !== "object" || !("markdown" in value) || typeof value.markdown !== "string") return;
  const original = value.markdown;
  const newline = original.includes("\r\n") ? "\r\n" : "\n";
  const lines = original.split(newline);
  for (const { side, legacy, block } of referenceSkillBars) {
    // 只匹配独占一个左右布局框的旧占位，保留普通正文中相同的字样。
    const index = lines.findIndex((line, i) => line === legacy && lines[i - 1] === `::: ${side}` && lines[i + 1] === ":::");
    if (index !== -1) lines[index] = block.replaceAll("\n", newline);
  }
  const markdown = lines.join(newline);
  return markdown === original ? undefined : { ...value, markdown };
}

/** 补齐图片模板并清理旧图集目录。已创建简历持有独立内容与外观快照。 */
export async function seedTemplates() {
  await db().transaction(async (tx) => {
    await lock(tx, templateCatalogLock);
    // 只清理旧编号的模板与其发布历史，已有简历仍持有独立快照。
    await tx.delete(templateVersions).where(sql`${templateVersions.templateId} ~ ${legacyCollectionId}`);
    await tx.delete(templateRows).where(legacyCollectionRow);
    for (const [i, t] of bundled.entries()) {
      const seedPublished = { ...t, premium: false, cover: t.cover ?? "" };
      const seedDraft = {
        ...seedPublished,
        appearance: t.publishedAppearance,
        layout: t.publishedAppearance?.layout,
      };
      const insert = tx.insert(templateRows).values({
        id: t.id,
        draft: seedDraft,
        published: seedPublished,
        active: true,
        position: i,
      });
      await insert.onConflictDoNothing();

      // 只升级内置原稿仍提供这组技能条的参考模板，覆盖所有使用共用技能段落的版式。
      if (!t.id.startsWith("reference-") || !referenceSkillBars.every(({ block }) => t.markdown.includes(block))) continue;
      const [existing] = await tx
        .select()
        .from(templateRows)
        .where(eq(templateRows.id, t.id));
      if (!existing) continue;
      const draft = upgradeLegacyReferenceSkillBars(existing.draft);
      const published = existing.published
        ? upgradeLegacyReferenceSkillBars(existing.published)
        : undefined;
      if (!draft && !published) continue;
      await tx
        .update(templateRows)
        .set({
          ...(draft ? { draft } : {}),
          ...(published ? { published } : {}),
          updatedAt: new Date(),
        })
        .where(eq(templateRows.id, t.id));
    }
  });
}
/** 保存模板草稿与 JPEG 封面，可在同一事务发布。新模板排到目录末尾。 */
export async function saveTemplate(
  raw: unknown,
  position: number | undefined,
  wallet: string,
  publish = false,
  coverImage?: string,
) {
  const input = templateSchema.partial({ style: true }).parse(raw);
  const saved = await db().transaction(async (tx) => {
    await lock(tx, templateCatalogLock);
    const [previous] = await tx
      .select()
      .from(templateRows)
      .where(eq(templateRows.id, input.id));
    const previousDraft = storedTemplateSchema.safeParse(previous?.draft).data;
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
    // V2 草稿保存当前基础样式，旧调用保留兼容纸面还原的风格值。
    const style = input.appearance
      ? templateBaseStyle(input.appearance).name
      : input.style ?? templateBaseStyle({ theme: input.theme }).name;
    // 兼容旧调用者保存同一个地址或改用外部封面的操作。
    const retainedCover = input.cover === previousDraft?.cover ? previousDraft.coverImage : undefined;
    const template = { ...input, style, cover: coverImage ? templateCoverUrl(input.id, coverImage) : input.cover };
    const stored = { ...template, coverImage: coverImage ?? retainedCover };
    let nextPosition = position ?? previous?.position;
    if (nextPosition === undefined) {
      const [last] = await tx
        .select({ position: max(templateRows.position) })
        .from(templateRows);
      nextPosition = (last.position ?? -1) + 1;
    }
    // 保存与发布共用同一份快照，事务失败时不会发布上一版草稿。
    const snapshot = publish ? await templateSnapshot(stored) : undefined;
    const publication = snapshot ? { active: true, published: snapshot } : {};
    await tx
      .insert(templateRows)
      .values({ id: template.id, draft: stored, position: nextPosition, ...publication })
      .onConflictDoUpdate({
        target: templateRows.id,
        set: { draft: stored, position: nextPosition, updatedAt: new Date(), ...publication },
      });
    if (snapshot) await tx.insert(templateVersions).values({ templateId: template.id, value: snapshot });
    return template;
  });
  await log(wallet, publish ? "template.publish" : "template.draft", saved.id);
  return saved;
}
/** 构造面向读者的发布快照，切换预设所需的自定义外观留在草稿中。 */
async function templateSnapshot(draft: z.infer<typeof storedTemplateSchema>) {
  const legacy = draft.layout
    ? undefined
    : (await publishedThemes()).find((theme) => theme.id === draft.theme);
  requireThat(draft.layout || legacy, 409, "请在模板中设置版式并保存草稿");
  const { customAppearance: _customAppearance, ...published } = draft;
  // 先从旧标签还原外观，再用该快照的基础样式作为新发布的展示名称。
  const publishedAppearance = draft.appearance ?? appearanceSchema.parse({
      theme: draft.theme,
      color: draft.color,
      layout: draft.layout ?? legacy?.style,
      sidebarWidth: draft.sidebarWidth,
      css: draft.css ?? legacy?.css,
      fit: draft.style === "一页纸",
  });
  return { ...published, style: templateBaseStyle(publishedAppearance).name, publishedAppearance };
}

/** 一次发布内容与外观，兼容只记录了关联样式的旧草稿。 */
export async function publishTemplate(
  id: string,
  active: boolean,
  wallet: string,
) {
  await db().transaction(async (tx) => {
    // 与保存并发布串行，确保读取的是当前已提交的草稿。
    await lock(tx, templateCatalogLock);
    const [t] = await tx
      .select()
      .from(templateRows)
      .where(eq(templateRows.id, id));
    requireThat(t, 404, "模板不存在");
    const draft = storedTemplateSchema.parse(t.draft);
    const value = await templateSnapshot(draft);
    await tx
      .update(templateRows)
      .set({ active, published: value, updatedAt: new Date() })
      .where(eq(templateRows.id, id));
    await tx.insert(templateVersions).values({ templateId: id, value });
  });
  await log(wallet, active ? "template.publish" : "template.unpublish", id);
}
/** 用发布快照创建云端简历，保留模板标识，未指定简历名称时沿用模板名称。 */
export async function fromTemplate(user: User, id: string, requestId?: string, title?: string) {
  const [row] = await db()
    .select()
    .from(templateRows)
    .where(and(eq(templateRows.id, id), sql`not (${legacyCollectionRow})`));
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
  const resume = createResume(title?.trim() || t.name + " · 我的简历", t.markdown, {
    ...appearance,
    appliedTemplate: { id: t.id, name: t.name },
  });
  // 继承旧模板自定义样式的简历仍按编辑器的样式开关渲染。
  // 模板带有任一类 CSS 时，创建的简历保留样式入口。
  if (appearance.baseCss || appearance.css) resume.plugins.push("css");
  return createCloud(
    user,
    resume,
    requestId,
    {sourceKind:"platform",sourceTemplate:id,sourceVersion:hash(JSON.stringify(t))},
  );
}
