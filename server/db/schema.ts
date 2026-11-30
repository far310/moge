import {
  pgSchema,
  uuid,
  text,
  timestamp,
  boolean,
  jsonb,
  integer,
  bigint,
  primaryKey,
  uniqueIndex,
  index,
  customType,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { Resume } from "@/types/business/resume/model";
const bytes = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});
export const moge = pgSchema("moge");
const created = (name = "created_at") =>
  timestamp(name, { withTimezone: true }).defaultNow().notNull();
export const users = moge.table("users", {
  id: uuid().defaultRandom().primaryKey(),
  wallet: text().notNull().unique(),
  vip: boolean().default(false).notNull(),
  nickname: text().default("").notNull(),
  credits: bigint({ mode: "number" }).default(0).notNull(),
  creditGranted: boolean().default(false).notNull(),
  acquisitionPaused: boolean().default(false).notNull(),
  submissionPaused: boolean().default(false).notNull(),
  restrictionReason: text().default("").notNull(),
  createdAt: created(),
});
export const nonces = moge.table("nonces", {
  id: text().primaryKey(),
  nonce: text().notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  attempts: integer().default(0).notNull(),
});
export const sessions = moge.table("sessions", {
  id: text().primaryKey(),
  userId: uuid()
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
});
export const documents = moge.table(
  "documents",
  {
    id: uuid().defaultRandom().primaryKey(),
    ownerId: uuid()
      .references(() => users.id)
      .notNull(),
    resume: jsonb().$type<Resume>().notNull(),
    ystate: bytes(),
    revision: integer().default(1).notNull(),
    epoch: integer().default(1).notNull(),
    bytes: bigint({ mode: "number" }).default(0).notNull(),
    createdAt: created(),
    updatedAt: created("updated_at"),
    deleted: boolean().default(false).notNull(),
    sourceTemplate: text(),
    sourceVersion: text(),
    sourceKind: text(),
  },
  (t) => [index("documents_owner").on(t.ownerId)],
);
export const updates = moge.table("document_updates", {
  id: bigint({ mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
  documentId: uuid()
    .references(() => documents.id, { onDelete: "cascade" })
    .notNull(),
  data: bytes().notNull(),
  createdAt: created(),
});
export const versions = moge.table("versions", {
  id: uuid().defaultRandom().primaryKey(),
  documentId: uuid()
    .references(() => documents.id, { onDelete: "cascade" })
    .notNull(),
  resume: jsonb().$type<Resume>().notNull(),
  ystate: bytes(),
  label: text().notNull(),
  createdAt: created(),
});
export const leases = moge.table("leases", {
  documentId: uuid()
    .primaryKey()
    .references(() => documents.id, { onDelete: "cascade" }),
  userId: uuid()
    .references(() => users.id)
    .notNull(),
  token: text().notNull(),
  epoch: integer().notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
});
export const shares = moge.table(
  "shares",
  {
    id: uuid().defaultRandom().primaryKey(),
    documentId: uuid()
      .references(() => documents.id, { onDelete: "cascade" })
      .notNull(),
    token: text().notNull().unique(),
    shortCode: text().unique(),
    mode: text().$type<"preview" | "edit">().notNull(),
    enabled: boolean().default(true).notNull(),
    pdf: boolean().default(false).notNull(),
    snapshot: jsonb().$type<Resume>(),
    createdAt: created(),
  },
  (t) => [uniqueIndex("share_document_mode").on(t.documentId, t.mode)],
);
export const claims = moge.table(
  "claims",
  {
    userId: uuid()
      .references(() => users.id)
      .notNull(),
    localId: text().notNull(),
    hash: text().notNull(),
    documentId: uuid()
      .references(() => documents.id)
      .notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.localId] })],
);
export const assets = moge.table("assets", {
  id: uuid().defaultRandom().primaryKey(),
  ownerId: uuid()
    .references(() => users.id)
    .notNull(),
  documentId: uuid()
    .references(() => documents.id, { onDelete: "cascade" })
    .notNull(),
  path: text().notNull(),
  size: integer().notNull(),
  mime: text().notNull(),
  createdAt: created(),
});
export const configs = moge.table("configs", {
  id: uuid().defaultRandom().primaryKey(),
  value: jsonb().notNull(),
  tested: boolean().default(false).notNull(),
  published: boolean().default(false).notNull(),
  createdAt: created(),
});
export const templateRows = moge.table("templates", {
  id: text().primaryKey(),
  draft: jsonb().notNull(),
  published: jsonb(),
  active: boolean().default(false).notNull(),
  position: integer().default(0).notNull(),
  updatedAt: created(),
});
/** 系统字典的新增词条及启停状态，以命名空间和 code 保证程序标识唯一。 */
export const systemDictionaryRows = moge.table(
  "system_dictionary",
  {
    namespace: text()
      .$type<
        import("@/features/templates/config/template-dictionary").SystemDictionaryNamespace
      >()
      .notNull(),
    code: text().notNull(),
    label: text().notNull(),
    active: boolean().notNull().default(true),
    metadata: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [primaryKey({ columns: [t.namespace, t.code] })],
);
/** 父字典和子词条共用 key/value/JSON 属性的树节点模型。 */
export const systemDictionaryNodes = moge.table(
  "system_dictionary_nodes",
  {
    id: uuid().defaultRandom().primaryKey(),
    parentId: uuid("parent_id"),
    key: text().notNull(),
    value: text().notNull(),
    attributes: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    active: boolean().notNull().default(true),
    sort: integer().notNull().default(0),
    createdAt: created(),
  },
  (t) => [
    index("system_dictionary_nodes_parent_sort").on(t.parentId, t.sort),
    uniqueIndex("system_dictionary_nodes_root_key").on(t.key).where(sql`${t.parentId} IS NULL`),
    uniqueIndex("system_dictionary_nodes_sibling_key").on(t.parentId, t.key).where(sql`${t.parentId} IS NOT NULL`),
  ],
);
/** 兼容已部署的 0008 迁移表；新业务统一读写 system_dictionary。 */
export const templateDictionaryRows = moge.table(
  "template_dictionary",
  {
    kind: text()
      .$type<
        import("@/features/templates/config/template-dictionary").TemplateDictionaryKind
      >()
      .notNull(),
    key: text().notNull(),
    label: text().notNull(),
    active: boolean().notNull().default(true),
  },
  (t) => [primaryKey({ columns: [t.kind, t.key] })],
);
export const templateVersions = moge.table("template_versions", {
  id: uuid().defaultRandom().primaryKey(),
  templateId: text().notNull(),
  value: jsonb().notNull(),
  createdAt: created(),
});
export const orders = moge.table(
  "orders",
  {
    id: uuid().defaultRandom().primaryKey(),
    userId: uuid()
      .references(() => users.id)
      .notNull(),
    wallet: text().notNull(),
    status: text()
      .$type<"pending" | "confirmed" | "cancelled" | "review">()
      .default("pending")
      .notNull(),
    payment: jsonb().notNull(),
    submittedHash: text(),
    txHash: text(),
    chainId: integer().notNull(),
    reason: text(),
    createdAt: created(),
  },
  (t) => [uniqueIndex("order_transaction").on(t.chainId, t.txHash)],
);
export const aiJobs = moge.table("ai_jobs", {
  id: uuid().defaultRandom().primaryKey(),
  userId: uuid()
    .references(() => users.id)
    .notNull(),
  day: text().notNull(),
  task: text().notNull(),
  status: text()
    .$type<"reserved" | "success" | "failed">()
    .default("reserved")
    .notNull(),
  reservedTokens: integer().notNull(),
  tokens: integer().default(0).notNull(),
  reservedCost: text().default("0").notNull(),
  cost: text().default("0").notNull(),
  createdAt: created(),
});
export const events = moge.table("events", {
  id: uuid().defaultRandom().primaryKey(),
  documentId: uuid()
    .references(() => documents.id, { onDelete: "cascade" })
    .notNull(),
  kind: text().notNull(),
  visitor: text().notNull(),
  source: text().notNull(),
  day: text().notNull(),
  createdAt: created(),
});
export const eventTotals = moge.table(
  "event_totals",
  {
    documentId: uuid()
      .references(() => documents.id, { onDelete: "cascade" })
      .notNull(),
    day: text().notNull(),
    views: integer().default(0).notNull(),
    downloads: integer().default(0).notNull(),
    visitors: integer().default(0).notNull(),
  },
  (t) => [primaryKey({ columns: [t.documentId, t.day] })],
);
export const audit = moge.table("audit", {
  id: uuid().defaultRandom().primaryKey(),
  actor: text().notNull(),
  action: text().notNull(),
  target: text().notNull(),
  detail: jsonb(),
  createdAt: created(),
});
export const themeRows = moge.table("themes", {
  id: text().primaryKey(),
  draft: jsonb().notNull(),
  published: jsonb(),
  active: boolean().default(false).notNull(),
  position: integer().default(0).notNull(),
  updatedAt: created(),
});

export const communityTemplates = moge.table("community_templates", {
  id: uuid().defaultRandom().primaryKey(),
  authorId: uuid().references(() => users.id).notNull(),
  sourceDocumentId: uuid().references(() => documents.id),
  draft: jsonb().$type<import("@/types/business/templates/community").StoredCommunityDraft>().notNull(),
  draftRevision: integer().default(1).notNull(),
  status: text().$type<"draft" | "pending" | "returned">().default("draft").notNull(),
  submittedRevision: integer(),
  reviewReason: text().default("").notNull(),
  publishedVersion: uuid(),
  active: boolean().default(false).notNull(),
  firstPublishedAt: timestamp({ withTimezone: true }),
  createdAt: created(),
  updatedAt: created("updated_at"),
}, (t) => [index("community_author").on(t.authorId)]);
export const communityVersions = moge.table("community_versions", {
  id: uuid().defaultRandom().primaryKey(),
  templateId: uuid().references(() => communityTemplates.id).notNull(),
  revision: integer().notNull(),
  value: jsonb().$type<import("@/types/business/templates/community").StoredCommunityDraft>().notNull(),
  createdAt: created(),
}, (t) => [uniqueIndex("community_version_revision").on(t.templateId, t.revision)]);
export const templateUnlocks = moge.table("template_unlocks", {
  id: uuid().defaultRandom().primaryKey(),
  userId: uuid().references(() => users.id).notNull(),
  templateId: uuid().references(() => communityTemplates.id).notNull(),
  versionId: uuid().references(() => communityVersions.id).notNull(),
  acquiredVersions: jsonb().$type<string[]>().default([]).notNull(),
  documentId: uuid().references(() => documents.id).notNull(),
  price: integer().notNull(),
  settlement: text().$type<"paid" | "subsidy" | "free" | "self">().notNull(),
  valid: boolean().default(true).notNull(),
  exclusionReason: text().default("").notNull(),
  createdAt: created(),
}, (t) => [uniqueIndex("unlock_user_template").on(t.userId, t.templateId), index("unlock_popularity").on(t.templateId, t.createdAt)]);
export const creditLedger = moge.table("credit_ledger", {
  id: uuid().defaultRandom().primaryKey(),
  userId: uuid().references(() => users.id).notNull(),
  kind: text().$type<"initial" | "debit" | "receipt" | "subsidy" | "adjustment">().notNull(),
  amount: bigint({ mode: "number" }).notNull(),
  balance: bigint({ mode: "number" }).notNull(),
  settlementId: uuid().references(() => templateUnlocks.id),
  templateId: uuid().references(() => communityTemplates.id),
  reason: text().notNull(),
  createdAt: created(),
}, (t) => [index("ledger_user").on(t.userId, t.createdAt),
  uniqueIndex("ledger_initial_once").on(t.userId).where(sql`${t.kind} = 'initial'`),
  uniqueIndex("ledger_settlement_kind").on(t.settlementId, t.kind),
  check("ledger_nonnegative_balance", sql`${t.balance} >= 0`)]);
export const requestResults = moge.table("request_results", {
  userId: uuid().references(() => users.id).notNull(),
  key: text().notNull(),
  fingerprint: text().notNull(),
  result: jsonb().$type<{ id: string }>().notNull(),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.userId, t.key] })]);
export const requestLimits = moge.table("request_limits", {
  key: text().primaryKey(),
  count: integer().default(1).notNull(),
  resetsAt: timestamp({ withTimezone: true }).notNull(),
});
export const communityReports = moge.table("community_reports", {
  id: uuid().defaultRandom().primaryKey(),
  templateId: uuid().references(() => communityTemplates.id).notNull(),
  userId: uuid().references(() => users.id).notNull(),
  reason: text().notNull(),
  resolved: boolean().default(false).notNull(),
  resolution: text().default("").notNull(),
  createdAt: created(),
});
