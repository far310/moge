-- 将已有内置选项和迁移时的模板取值收录为可维护的词条。
WITH defaults(namespace, code, label) AS (
  VALUES
    ('template.role', 'ai 应用工程师', 'AI 应用工程师'),
    ('template.role', '移动端开发工程师', '移动端开发工程师'),
    ('template.role', '测试工程师', '测试工程师'),
    ('template.role', '运维工程师', '运维工程师'),
    ('template.role', '数据工程师', '数据工程师'),
    ('template.role', '产品设计师', '产品设计师'),
    ('template.role', '视觉设计师', '视觉设计师'),
    ('template.role', '用户研究员', '用户研究员'),
    ('template.role', '内容运营', '内容运营'),
    ('template.role', '市场营销专员', '市场营销专员'),
    ('template.role', '销售经理', '销售经理'),
    ('template.role', '客户成功经理', '客户成功经理'),
    ('template.role', '人力资源专员', '人力资源专员'),
    ('template.role', '财务会计', '财务会计'),
    ('template.role', '行政专员', '行政专员'),
    ('template.role', '供应链专员', '供应链专员'),
    ('template.role', '全栈工程师', '全栈工程师'),
    ('template.role', '前端开发工程师', '前端开发工程师'),
    ('template.role', '产品经理', '产品经理'),
    ('template.role', 'ui / ux 设计师', 'UI / UX 设计师'),
    ('template.role', '应届生 · 第一份简历', '应届生 · 第一份简历'),
    ('template.role', '数据分析师', '数据分析师'),
    ('template.role', '后端开发工程师', '后端开发工程师'),
    ('template.role', '用户运营', '用户运营'),
    ('template.role', '品牌策划', '品牌策划'),
    ('template.role', '算法工程师', '算法工程师'),
    ('template.role', '项目经理', '项目经理'),
    ('template.role', '校园实习生', '校园实习生'),
    ('template.role', '图形和网页设计师', '图形和网页设计师'),
    ('template.role', '实习生', '实习生'),
    ('template.role', '实施顾问', '实施顾问'),
    ('template.category', '市场营销', '市场营销'),
    ('template.category', '销售与客户服务', '销售与客户服务'),
    ('template.category', '财务与会计', '财务与会计'),
    ('template.category', '人力与行政', '人力与行政'),
    ('template.category', '供应链与制造', '供应链与制造'),
    ('template.category', '开发工程', '开发工程'),
    ('template.category', '产品运营', '产品运营'),
    ('template.category', '设计创意', '设计创意'),
    ('template.category', '应届校招', '应届校招'),
    ('template.category', '数据算法', '数据算法'),
    ('template.category', '职能管理', '职能管理')
), historical AS (
  SELECT v.namespace, lower(regexp_replace(normalize(trim(v.label), NFKC), '[[:space:]]+', ' ', 'g')) AS code,
         trim(v.label) AS label
  FROM "moge"."templates" t
  CROSS JOIN LATERAL (VALUES
    ('template.role', t.draft->>'role', 100),
    ('template.category', t.draft->>'category', 50),
    ('template.role', t.published->>'role', 100),
    ('template.category', t.published->>'category', 50)
  ) v(namespace, label, max_length)
  WHERE char_length(trim(v.label)) BETWEEN 1 AND v.max_length
), candidates AS (
  SELECT namespace, code, label, active, metadata AS attributes, 0 AS priority
  FROM "moge"."system_dictionary" WHERE namespace IN ('template.role', 'template.category')
  UNION ALL SELECT namespace, code, label, true, '{}'::jsonb, 1 FROM defaults
  UNION ALL SELECT namespace, code, label, true, '{}'::jsonb, 2 FROM historical
), entries AS (
  SELECT DISTINCT ON (namespace, code) namespace, code, label, active, attributes
  FROM candidates ORDER BY namespace, code, priority, label
)
INSERT INTO "moge"."system_dictionary_nodes" ("parent_id", "key", "value", "active", "attributes", "sort")
SELECT root.id, entry.code, entry.label, entry.active, entry.attributes,
       coalesce((SELECT max(existing.sort) FROM "moge"."system_dictionary_nodes" existing WHERE existing.parent_id = root.id), -1)
         + row_number() OVER (PARTITION BY root.id ORDER BY entry.label, entry.code)
FROM entries entry
JOIN "moge"."system_dictionary_nodes" root ON root.parent_id IS NULL AND root.key = entry.namespace
WHERE NOT EXISTS (
  SELECT 1 FROM "moge"."system_dictionary_nodes" existing
  WHERE existing.parent_id = root.id AND (existing.key = entry.code OR existing.value = entry.label)
)
ON CONFLICT DO NOTHING;
