import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import {
  systemDictionaryNamespaceSchema,
  builtInSystemDictionaryNamespaceSchema,
  systemDictionaryNamespaces,
  systemDictionaryStarter,
  templateDictionaryKey,
  templateDictionaryNamespace,
  templateDictionaryKindSchema,
  type SystemDictionaryEntry,
} from "@/features/templates/config/template-dictionary";
import { audit, systemDictionaryNodes, systemDictionaryRows } from "@/server/db/schema";
import { db, lock, type DB, type TX } from "@/server/db";
import { requireThat } from "@/server/http/problem";

/** 字典与模板保存使用同一把锁，避免禁用选项时出现并发写入竞态。 */
export const templateCatalogLock = "template-catalog";

/** 模板选项由字典树管理，其他命名空间继续兼容历史数据。 */
export async function getSystemDictionary(connection: DB | TX = db()) {
  const saved = await connection.select().from(systemDictionaryRows);
  const treeNodes = await connection.select().from(systemDictionaryNodes);
  const entries = new Map<string, SystemDictionaryEntry>();
  for (const namespace of builtInSystemDictionaryNamespaceSchema.options) {
    if (namespace === "template.role" || namespace === "template.category") continue;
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
  for (const item of saved) {
    if (item.namespace === "template.role" || item.namespace === "template.category") continue;
    entries.set(`${item.namespace}:${item.code}`, item);
  }
  // 根节点 key 即命名空间，兼容接口从任意系统或自定义根节点读取直接子项。
  const roots = new Map(
    treeNodes
      .filter((node) => node.parentId === null && systemDictionaryNamespaceSchema.safeParse(node.key).success)
      .map((node) => [node.id, node.key]),
  );
  const parentById = new Map(treeNodes.map((node) => [node.id, node.parentId]));
  /** 沿父链找到根命名空间，兼容三层及以上的自定义字典节点。 */
  function namespaceFor(node: (typeof treeNodes)[number]) {
    const visited = new Set<string>();
    let parentId = node.parentId;
    while (parentId && !visited.has(parentId)) {
      visited.add(parentId);
      const namespace = roots.get(parentId);
      if (namespace) return namespace;
      parentId = parentById.get(parentId) ?? null;
    }
    return undefined;
  }
  for (const node of treeNodes) {
    const namespace = namespaceFor(node);
    if (!namespace) continue;
    entries.set(`${namespace}:${node.key}`, {
      namespace,
      code: node.key,
      label: node.value,
      active: node.active,
      metadata: node.attributes,
    });
  }
  return [...entries.values()].sort((a, b) =>
    a.label.localeCompare(b.label, "zh-CN"),
  );
}

/** 返回统一树模型的父节点和词条。 */
export async function getSystemDictionaryTree(connection: DB | TX = db()) {
  return connection.select().from(systemDictionaryNodes).orderBy(systemDictionaryNodes.sort, systemDictionaryNodes.value);
}

/** 新增自定义字典父节点，并写入后台审计记录。 */
export async function createSystemDictionaryGroup(raw: unknown, wallet: string) {
  const input = z.object({
    key: z.string().trim().min(1).max(80).regex(/^[a-zA-Z0-9._-]+$/),
    value: z.string().trim().min(1).max(100),
    attributes: z.record(z.string(), z.unknown()).default({}),
    sort: z.number().int().min(0).default(0),
  }).parse(raw);
  await db().transaction(async (tx) => {
    await lock(tx, templateCatalogLock);
    const duplicate = (await tx.select({ id: systemDictionaryNodes.id }).from(systemDictionaryNodes).where(and(isNull(systemDictionaryNodes.parentId), eq(systemDictionaryNodes.key, input.key))))[0];
    requireThat(!duplicate, 409, "同级字典 key 已存在");
    const [node] = await tx.insert(systemDictionaryNodes).values({
      key: input.key,
      value: input.value,
      active: true,
      attributes: input.attributes,
      sort: input.sort,
    }).returning({ id: systemDictionaryNodes.id });
    await tx.insert(audit).values({
      actor: wallet,
      action: "system.dictionary.group.create",
      target: String(node.id),
      detail: { value: input.value, attributes: input.attributes },
    });
  });
}

/** 新增或修改树节点，父节点和词条采用相同的 key/value/attributes 结构。 */
export async function saveSystemDictionaryNode(raw: unknown, wallet: string) {
  const input = z.object({
    id: z.string().uuid().optional(),
    parentId: z.string().uuid().nullable(),
    previousKey: z.string().optional(),
    key: z.string().trim().min(1).max(100),
    value: z.string().trim().min(1).max(100),
    attributes: z.record(z.string(), z.unknown()).default({}),
    active: z.boolean().default(true),
    sort: z.number().int().min(0).default(0),
  }).parse(raw);
  await db().transaction(async (tx) => {
    await lock(tx, templateCatalogLock);
    const parent = input.parentId
      ? (await tx.select().from(systemDictionaryNodes).where(eq(systemDictionaryNodes.id, input.parentId)))[0]
      : undefined;
    requireThat(!input.parentId || parent, 404, "父节点不存在");
    const existing = input.id
      ? (await tx.select().from(systemDictionaryNodes).where(eq(systemDictionaryNodes.id, input.id)))[0]
      : undefined;
    requireThat(!input.id || existing, 404, "字典节点不存在");
    // 迁入的旧键可能含中文，保留原键时仍可编辑名称与状态。
    requireThat(
      input.key === existing?.key || /^[a-zA-Z0-9._-]{1,80}$/.test(input.key),
      400,
      "新键名仅支持 80 位以内的英文、数字、点、下划线和连字符",
    );
    if (existing) {
      requireThat(existing.parentId === input.parentId, 400, "不能通过编辑改变节点层级");
      const builtInRoot = existing.parentId === null && builtInSystemDictionaryNamespaceSchema.safeParse(existing.key).success;
      requireThat(!builtInRoot || input.key === existing.key, 400, "内置字典 key 固定，允许修改 value 和 JSON 属性");
    }
    const duplicateQuery = tx.select({ id: systemDictionaryNodes.id }).from(systemDictionaryNodes).where(and(
      input.parentId ? eq(systemDictionaryNodes.parentId, input.parentId) : isNull(systemDictionaryNodes.parentId),
      eq(systemDictionaryNodes.key, input.key),
    ));
    const duplicate = (await duplicateQuery)[0];
    requireThat(!duplicate || duplicate.id === input.id, 409, "同级字典 key 已存在");
    const values = {
      parentId: input.parentId,
      key: input.key,
      value: input.value,
      attributes: input.attributes,
      active: input.active,
      sort: input.sort,
    };
    if (existing) {
      await tx.update(systemDictionaryNodes).set(values).where(eq(systemDictionaryNodes.id, input.id!));
    } else {
      await tx.insert(systemDictionaryNodes).values(values);
    }
    await tx.insert(audit).values({
      actor: wallet,
      action: existing ? "system.dictionary.node.update" : "system.dictionary.node.create",
      target: input.id ?? `${input.parentId ?? "root"}:${input.key}`,
      detail: { parentId: input.parentId, key: input.key, value: input.value, attributes: input.attributes, active: input.active, sort: input.sort },
    });
  });
}

/** 同一父节点内按拖放后的顺序更新 sort，并记录一条审计。 */
export async function reorderSystemDictionaryNodes(raw: unknown, wallet: string) {
  const input = z.object({
    parentId: z.string().uuid().nullable(),
    ids: z.array(z.string().uuid()).min(1).max(500),
  }).parse(raw);
  await db().transaction(async (tx) => {
    await lock(tx, templateCatalogLock);
    const rows = await tx.select().from(systemDictionaryNodes).where(
      input.parentId ? eq(systemDictionaryNodes.parentId, input.parentId) : isNull(systemDictionaryNodes.parentId),
    );
    requireThat(rows.length === input.ids.length && input.ids.every((id) => rows.some((row) => row.id === id)), 400, "排序列表与当前节点不匹配");
    for (const [sort, id] of input.ids.entries())
      await tx.update(systemDictionaryNodes).set({ sort }).where(eq(systemDictionaryNodes.id, id));
    await tx.insert(audit).values({
      actor: wallet,
      action: "system.dictionary.node.reorder",
      target: input.parentId ?? "root",
      detail: { ids: input.ids },
    });
  });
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

/** 新增、编辑或启停通用词条，并记录后台审计。状态 code 仅供显示映射，不驱动状态机。 */
export async function updateSystemDictionary(raw: unknown, wallet: string) {
  const input = z.object({
    namespace: systemDictionaryNamespaceSchema,
    code: z.string().trim().min(1).max(100),
    label: z.string().trim().min(1).max(100),
    active: z.boolean().optional(),
    edit: z.boolean().optional(),
    previousCode: z.string().trim().min(1).max(100).optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  }).parse(raw);
  const isBuiltIn = builtInSystemDictionaryNamespaceSchema.safeParse(input.namespace).success;
  const definition = systemDictionaryNamespaces.find((item) => item.namespace === input.namespace);
  requireThat(input.namespace !== "template.category" || input.label.length <= 50, 400, "分类名称不能超过 50 字");
  if (input.namespace.startsWith("template.")) {
    requireThat(input.code === templateDictionaryKey(input.label), 400, "模板岗位和分类编码由名称自动生成");
    requireThat(input.code !== templateDictionaryKey("全部"), 400, "“全部”是目录筛选项，请使用具体名称");
  } else requireThat(input.code.length <= 80 && /^[a-zA-Z0-9._-]+$/.test(input.code), 400, "字典编码仅支持 80 位以内的英文、数字、点、下划线和连字符");
  await db().transaction(async (tx) => {
    await lock(tx, templateCatalogLock);
    const previousCode = input.previousCode ?? input.code;
    const existing = (await tx.select().from(systemDictionaryRows).where(and(
      eq(systemDictionaryRows.namespace, input.namespace),
      eq(systemDictionaryRows.code, previousCode),
    )))[0];
    if (input.edit) {
      requireThat(!!input.previousCode, 400, "缺少原词条编码");
      const mergedEntries = await getSystemDictionary(tx);
      const previousEntry = mergedEntries.find((entry) => entry.namespace === input.namespace && entry.code === previousCode);
      requireThat(previousEntry, 404, "原词条不存在或已被修改");
      if (previousCode !== input.code) {
        requireThat(!mergedEntries.some((entry) => entry.namespace === input.namespace && entry.code === input.code), 409, "目标编码已存在");
      }
      const starter = builtInSystemDictionaryNamespaceSchema.safeParse(input.namespace).success
        ? systemDictionaryStarter[input.namespace as keyof typeof systemDictionaryStarter].find((item) => item.code === previousCode)
        : undefined;
      if (previousCode !== input.code) {
        if (starter || !existing) {
          await tx.insert(systemDictionaryRows).values({
            namespace: input.namespace,
            code: previousCode,
            label: previousEntry.label,
            active: false,
            metadata: existing?.metadata ?? {},
          }).onConflictDoUpdate({
            target: [systemDictionaryRows.namespace, systemDictionaryRows.code],
            set: { label: previousEntry.label, active: false },
          });
        } else {
          await tx.delete(systemDictionaryRows).where(and(
            eq(systemDictionaryRows.namespace, input.namespace),
            eq(systemDictionaryRows.code, previousCode),
          ));
        }
      }
      await tx.insert(systemDictionaryRows).values({
        namespace: input.namespace,
        code: input.code,
        label: input.label,
        active: true,
        metadata: input.metadata ?? existing?.metadata ?? {},
      }).onConflictDoUpdate({
        target: [systemDictionaryRows.namespace, systemDictionaryRows.code],
        set: { label: input.label, active: true, metadata: input.metadata ?? existing?.metadata ?? {} },
      });
    } else {
      // 内置词条和历史模板词条可能只存在于合并后的读取结果中，首次启停时需要写入覆盖记录。
      if (input.active === undefined) requireThat(!existing, 409, "该编码已存在");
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
    }
    // 旧接口写入后同步树节点，保证后台树、模板选项和兼容读取使用同一份数据。
    let root = (await tx.select().from(systemDictionaryNodes).where(and(
      isNull(systemDictionaryNodes.parentId),
      eq(systemDictionaryNodes.key, input.namespace),
    )))[0];
    if (!root) {
      [root] = await tx.insert(systemDictionaryNodes).values({
        key: input.namespace,
        value: input.namespace,
      }).returning();
    }
    if (input.edit && input.previousCode && input.previousCode !== input.code) {
      // 旧接口改名时保留旧 key 的停用节点，避免树读取重新暴露已替换词条。
      await tx.update(systemDictionaryNodes).set({ active: false }).where(and(
        eq(systemDictionaryNodes.parentId, root.id),
        eq(systemDictionaryNodes.key, input.previousCode),
      ));
    }
    const namespaceRows = await tx.select().from(systemDictionaryRows).where(eq(systemDictionaryRows.namespace, input.namespace));
    for (const row of namespaceRows) {
      const node = (await tx.select().from(systemDictionaryNodes).where(and(
        eq(systemDictionaryNodes.parentId, root.id),
        eq(systemDictionaryNodes.key, row.code),
      )))[0];
      const values = {
        parentId: root.id,
        key: row.code,
        value: row.label,
        attributes: row.metadata,
        active: row.active,
      };
      if (node) {
        await tx.update(systemDictionaryNodes).set(values).where(eq(systemDictionaryNodes.id, node.id));
      } else {
        await tx.insert(systemDictionaryNodes).values(values);
      }
    }
    await tx.insert(audit).values({
      actor: wallet,
      action: "system.dictionary",
      target: `${input.namespace}:${input.code}`,
      detail: { label: input.label, active: input.active ?? existing?.active ?? true, kind: definition?.kind ?? "custom", edit: !!input.edit },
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
