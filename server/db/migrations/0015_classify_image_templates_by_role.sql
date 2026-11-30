-- 使用现有岗位将旧图集归入求职分类。草稿和在架版本可能各有不同岗位，因此分别处理。
WITH old_values AS (
  SELECT t.id, source.slot, source.value,
    CASE lower(btrim(source.value->>'role'))
      WHEN '运营专员' THEN '产品运营'
      WHEN 'operations associate' THEN '产品运营'
      WHEN '行政专员' THEN '人力与行政'
      WHEN '行政助理' THEN '人力与行政'
      WHEN '视觉设计师' THEN '设计创意'
      WHEN '财务助理' THEN '财务与会计'
      ELSE '通用'
    END AS direction
  FROM "moge"."templates" t
  CROSS JOIN LATERAL (VALUES ('draft', t.draft), ('published', t.published)) AS source(slot, value)
  WHERE t.id ~ '^(image|collection)-[1-5]-[0-9]{3}$'
    AND source.value->>'category' IN ('中文简历', '英文简历', '表格简历', '多页简历精选')
), directions AS (
  SELECT entry."key", entry."value"
  FROM "moge"."system_dictionary_nodes" entry
  JOIN "moge"."system_dictionary_nodes" root ON root.id = entry."parent_id"
  WHERE root."parent_id" IS NULL AND root."key" = 'template.category' AND entry.active
), replacements AS (
  SELECT old.id, old.slot, jsonb_set(old.value, '{category}', to_jsonb(COALESCE(
    (SELECT d.value FROM directions d WHERE d.key = old.direction OR d.value = old.direction
      ORDER BY (d.value = old.direction) DESC, d.key LIMIT 1),
    (SELECT d.value FROM directions d WHERE d.key = '通用' OR d.value = '通用'
      ORDER BY (d.value = '通用') DESC, d.key LIMIT 1),
    '通用'
  ))) AS value
  FROM old_values old
)
UPDATE "moge"."templates" t
SET draft = COALESCE((SELECT r.value FROM replacements r WHERE r.id = t.id AND r.slot = 'draft'), t.draft),
    published = COALESCE((SELECT r.value FROM replacements r WHERE r.id = t.id AND r.slot = 'published'), t.published)
WHERE t.id IN (SELECT id FROM replacements);
