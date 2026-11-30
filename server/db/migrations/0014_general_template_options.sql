-- 后台与作者共用模板字典，启用已有的「通用」词条。
UPDATE "moge"."system_dictionary_nodes" entry
SET "active" = true
FROM "moge"."system_dictionary_nodes" root
WHERE entry."parent_id" = root.id
  AND root."parent_id" IS NULL
  AND root."key" IN ('template.role', 'template.category')
  AND entry."value" = '通用'
  AND NOT entry."active";
--> statement-breakpoint
-- 为尚无「通用」的分组补齐词条；保留不同显示名称的既有编码。
INSERT INTO "moge"."system_dictionary_nodes" ("parent_id", "key", "value", "sort")
SELECT root.id,
       CASE WHEN EXISTS (
         SELECT 1 FROM "moge"."system_dictionary_nodes" entry
         WHERE entry."parent_id" = root.id AND entry."key" = '通用'
       ) THEN 'general-' || root.id::text ELSE '通用' END,
       '通用',
       COALESCE((SELECT max(entry."sort") + 1 FROM "moge"."system_dictionary_nodes" entry WHERE entry."parent_id" = root.id), 0)
FROM "moge"."system_dictionary_nodes" root
WHERE root."parent_id" IS NULL
  AND root."key" IN ('template.role', 'template.category')
  AND NOT EXISTS (
    SELECT 1 FROM "moge"."system_dictionary_nodes" entry
    WHERE entry."parent_id" = root.id AND entry."value" = '通用'
  )
ON CONFLICT DO NOTHING;
