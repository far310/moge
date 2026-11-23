import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { templates } from "@/features/templates/config/templates";
import {
  systemDictionaryNamespaceSchema,
  systemDictionaryNamespaces,
  systemDictionaryStarter,
  templateDictionaryKey,
  templateDictionaryNamespace,
  templateDictionaryKindSchema,
  type SystemDictionaryEntry,
  type TemplateDictionaryKind,
} from "@/features/templates/config/template-dictionary";
import { audit, systemDictionaryRows, templateRows } from "@/server/db/schema";
import { db, lock, type DB, type TX } from "@/server/db";
import { requireThat } from "@/server/http/problem";

/** 字典与模板保存使用同一把锁，避免禁用选项时出现并发写入竞态。 */
export const templateCatalogLock = "template-catalog";

/** 收集内置、历史模板及管理员维护的通用词条，管理员状态覆盖默认值。 */
export async function getSystemDictionary(connection: DB | TX = db()) {
  const metadata = await connection
    .selectDistinct({
      role: sql<string | null>`${templateRows.draft}->>'role'`,
      category: sql<string | null>`${templateRows.draft}->>'category'`,
      publishedRole: sql<string | null>`${templateRows.published}->>'role'`,
      publishedCategory: sql<string | null>`${templateRows.published}->>'category'`,
    })
    .from(templateRows);
  const saved = await connection.select().from(systemDictionaryRows);
  const entries = new Map<string, SystemDictionaryEntry>();
  for (const namespace of systemDictionaryNamespaceSchema.options) {
    for (const item of systemDictionaryStarter[namespace]) {
      entries.set(`${namespace}:${item.code}`, {
        namespace,
        code: item.code,
        label: item.label,
        active: true,
        metadata: {},
      });
    }
  }
  /** 历史简历中的自由文本自动保留为有效岗位和分类选项。 */
  function collect(kind: TemplateDictionaryKind, value: string | null) {
    const label = value?.trim();
    if (!label || label.length > (kind === "role" ? 100 : 50)) return;
    const namespace = templateDictionaryNamespace[kind];
    const code = templateDictionaryKey(label);
    const key = `${namespace}:${code}`;
    if (!entries.has(key)) entries.set(key, { namespace, code, label, active: true, metadata: {} });
  }
  for (const template of templates) {
    collect("role", template.role);
    collect("category", template.category);
  }
  for (const row of metadata) {
    collect("role", row.role);
    collect("category", row.category);
    collect("role", row.publishedRole);
    collect("category", row.publishedCategory);
  }
  for (const item of saved)
    entries.set(`${item.namespace}:${item.code}`, item);
  return [...entries.values()].sort((a, b) =>
    a.label.localeCompare(b.label, "zh-CN"),
  );
}

/** 返回模板编辑器使用的旧兼容类型，数据实际由通用字典维护。 */
export async function getTemplateDictionary(connection: DB | TX = db()) {
  return (await getSystemDictionary(connection))
    .filter((item) => item.namespace === "template.role" || item.namespace === "template.category")
    .map((item) => ({
      ...item,
      kind: item.namespace === "template.role" ? "role" as const : "category" as const,
    }));
}

/** 新增或启停通用词条，并记录后台审计。状态 code 仅供显示映射，不驱动状态机。 */
export async function updateSystemDictionary(raw: unknown, wallet: string) {
  const input = z.object({
    namespace: systemDictionaryNamespaceSchema,
    code: z.string().trim().min(1).max(80).regex(/^[a-zA-Z0-9._-]+$/),
    label: z.string().trim().min(1).max(100),
    active: z.boolean().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  }).parse(raw);
  const definition = systemDictionaryNamespaces.find((item) => item.namespace === input.namespace)!;
  requireThat(input.namespace !== "template.category" || input.label.length <= 50, 400, "分类名称不能超过 50 字");
  if (input.namespace.startsWith("template.")) {
    requireThat(input.code === templateDictionaryKey(input.label), 400, "模板岗位和分类编码由名称自动生成");
    requireThat(input.code !== templateDictionaryKey("全部"), 400, "“全部”是目录筛选项，请使用具体名称");
  }
  await db().transaction(async (tx) => {
    await lock(tx, templateCatalogLock);
    const existing = (await tx.select().from(systemDictionaryRows).where(and(
      eq(systemDictionaryRows.namespace, input.namespace),
      eq(systemDictionaryRows.code, input.code),
    )))[0];
    if (input.active === undefined) requireThat(!existing, 409, "该编码已存在");
    else requireThat(existing, 404, "词条不存在");
    await tx.insert(systemDictionaryRows).values({
      namespace: input.namespace,
      code: input.code,
      label: existing?.label ?? input.label,
      active: input.active ?? true,
      metadata: input.metadata ?? existing?.metadata ?? {},
    }).onConflictDoUpdate({
      target: [systemDictionaryRows.namespace, systemDictionaryRows.code],
      set: { active: input.active ?? true },
    });
    await tx.insert(audit).values({
      actor: wallet,
      action: "system.dictionary",
      target: `${input.namespace}:${input.code}`,
      detail: { label: existing?.label ?? input.label, active: input.active ?? true, kind: definition.kind },
    });
  });
}

/** 兼容旧模板字典 API，将 kind/label 请求转换为通用命名空间/code。 */
export async function updateTemplateDictionary(raw: unknown, wallet: string) {
  const input = z.object({ kind: templateDictionaryKindSchema, label: z.string().trim().min(1).max(100), active: z.boolean().optional() }).parse(raw);
  await updateSystemDictionary({
    namespace: templateDictionaryNamespace[input.kind],
    code: templateDictionaryKey(input.label),
    label: input.label,
    active: input.active,
  }, wallet);
}
