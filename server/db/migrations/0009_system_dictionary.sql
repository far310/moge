CREATE TABLE "moge"."system_dictionary" (
	"namespace" text NOT NULL,
	"code" text NOT NULL,
	"label" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "system_dictionary_namespace_code_pk" PRIMARY KEY("namespace","code")
);
--> statement-breakpoint
INSERT INTO "moge"."system_dictionary" ("namespace", "code", "label", "active")
SELECT CASE "kind"
	WHEN 'role' THEN 'template.role'
	WHEN 'category' THEN 'template.category'
	ELSE 'template.' || "kind"
END, "key", "label", "active"
FROM "moge"."template_dictionary"
ON CONFLICT ("namespace", "code") DO UPDATE SET
	"label" = EXCLUDED."label",
	"active" = EXCLUDED."active";
--> statement-breakpoint
INSERT INTO "moge"."system_dictionary" ("namespace", "code", "label") VALUES
	('order.status', 'pending', '待支付'),
	('order.status', 'confirmed', '已确认'),
	('order.status', 'cancelled', '已取消'),
	('order.status', 'review', '待审核'),
	('user.status', 'active', '正常'),
	('user.status', 'suspended', '已限制'),
	('review.status', 'pending', '待审核'),
	('review.status', 'approved', '已通过'),
	('review.status', 'rejected', '已驳回')
ON CONFLICT ("namespace", "code") DO NOTHING;
