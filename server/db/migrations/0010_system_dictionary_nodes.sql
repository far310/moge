CREATE TABLE "moge"."system_dictionary_nodes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"parent_id" uuid,
	"key" text NOT NULL,
	"value" text NOT NULL,
	"attributes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- 树形字典沿用 moge 私有表的访问边界。
ALTER TABLE "moge"."system_dictionary_nodes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE INDEX "system_dictionary_nodes_parent_sort" ON "moge"."system_dictionary_nodes" USING btree ("parent_id","sort");
--> statement-breakpoint
CREATE UNIQUE INDEX "system_dictionary_nodes_root_key" ON "moge"."system_dictionary_nodes" USING btree ("key") WHERE "parent_id" IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX "system_dictionary_nodes_sibling_key" ON "moge"."system_dictionary_nodes" USING btree ("parent_id","key") WHERE "parent_id" IS NOT NULL;
--> statement-breakpoint
-- 独立语句先写入根节点，使下一条语句可以读取其 ID。
INSERT INTO "moge"."system_dictionary_nodes" ("key", "value", "attributes", "sort")
SELECT namespaces."namespace", namespaces."namespace", '{}'::jsonb,
	row_number() OVER (ORDER BY namespaces."namespace") - 1
FROM (
	SELECT "namespace" FROM "moge"."system_dictionary"
	UNION SELECT 'template.role'
	UNION SELECT 'template.category'
	UNION SELECT 'order.status'
	UNION SELECT 'user.status'
	UNION SELECT 'review.status'
) namespaces
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- 保留旧词条的编码、名称、启停状态和扩展属性。
INSERT INTO "moge"."system_dictionary_nodes" ("parent_id", "key", "value", "attributes", "active", "sort")
SELECT roots."id", d."code", d."label", d."metadata", d."active", row_number() OVER (PARTITION BY d."namespace" ORDER BY d."label") - 1
FROM "moge"."system_dictionary" d
JOIN "moge"."system_dictionary_nodes" roots ON roots."key" = d."namespace" AND roots."parent_id" IS NULL
ON CONFLICT DO NOTHING;
