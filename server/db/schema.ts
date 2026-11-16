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
} from "drizzle-orm/pg-core";
import type { Resume } from "../../lib/model";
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
