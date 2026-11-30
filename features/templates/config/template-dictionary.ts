import { z } from "zod";

/** 系统内置字典命名空间，供业务读取稳定的固定词条。 */
export const builtInSystemDictionaryNamespaceSchema = z.enum([
  "template.role",
  "template.category",
  "order.status",
  "user.status",
  "review.status",
]);
/** 字典命名空间同时支持固定业务字典和后台创建的自定义字典。 */
export const systemDictionaryNamespaceSchema = z.string().trim().min(1).max(120).regex(/^[a-z][a-z0-9_.-]*$/);
export type BuiltInSystemDictionaryNamespace = z.infer<typeof builtInSystemDictionaryNamespaceSchema>;
export type SystemDictionaryNamespace = z.infer<typeof systemDictionaryNamespaceSchema>;

/** 后台展示用的字典分组；状态字典只维护文案和启用状态，不改变代码状态机。 */
export const systemDictionaryNamespaces: readonly {
  namespace: SystemDictionaryNamespace;
  label: string;
  description: string;
  kind: "template" | "status";
  codeEditable: boolean;
}[] = [
  {
    namespace: "template.role",
    label: "模板岗位",
    description: "控制模板适用的岗位选项。",
    kind: "template",
    codeEditable: false,
  },
  {
    namespace: "template.category",
    label: "模板分类",
    description: "控制模板目录中的分类选项。",
    kind: "template",
    codeEditable: false,
  },
  {
    namespace: "order.status",
    label: "订单状态",
    description: "维护订单状态的显示文案，代码流转仍由业务规则控制。",
    kind: "status",
    codeEditable: true,
  },
  {
    namespace: "user.status",
    label: "用户状态",
    description: "维护用户状态的显示文案，代码流转仍由业务规则控制。",
    kind: "status",
    codeEditable: true,
  },
  {
    namespace: "review.status",
    label: "审核状态",
    description: "维护审核状态的显示文案，代码流转仍由业务规则控制。",
    kind: "status",
    codeEditable: true,
  },
];

/** 自定义字典挂在后台树的业务分组下，由数据库保存其名称和说明。 */
export type SystemDictionaryGroup = {
  namespace: SystemDictionaryNamespace;
  label: string;
  description: string;
  parent: "template" | "status";
  kind: "custom";
  codeEditable: true;
};

/** 通用系统字典词条；code 是程序稳定标识，label 是可配置显示文案。 */
export type SystemDictionaryEntry = {
  namespace: SystemDictionaryNamespace;
  code: string;
  label: string;
  active: boolean;
  metadata: Record<string, unknown>;
};

/** 模板字段仍以 role/category 表达，内部统一映射到系统字典命名空间。 */
export const templateDictionaryKindSchema = z.enum(["role", "category"]);
export type TemplateDictionaryKind = z.infer<
  typeof templateDictionaryKindSchema
>;
export type TemplateDictionaryEntry = SystemDictionaryEntry & {
  kind: TemplateDictionaryKind;
};

export const templateDictionaryNamespace = {
  role: "template.role",
  category: "template.category",
} as const satisfies Record<TemplateDictionaryKind, SystemDictionaryNamespace>;

/** 统一空白、全角字母及大小写，防止同一词条重复收录。 */
export function templateDictionaryKey(label: string) {
  return label.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
}

/** 新建平台和社区模板共用的岗位及分类默认值。 */
export const generalTemplateLabel = "通用";

/** 通用字典新增时的基础词条，状态 code 不参与业务状态流转定义。 */
export const systemDictionaryStarter: Record<
  BuiltInSystemDictionaryNamespace,
  readonly { code: string; label: string }[]
> = {
  "template.role": [
    generalTemplateLabel,
    "AI 应用工程师",
    "移动端开发工程师",
    "测试工程师",
    "运维工程师",
    "数据工程师",
    "产品设计师",
    "视觉设计师",
    "用户研究员",
    "内容运营",
    "市场营销专员",
    "销售经理",
    "客户成功经理",
    "人力资源专员",
    "财务会计",
    "行政专员",
    "供应链专员",
  ].map((label) => ({ code: templateDictionaryKey(label), label })),
  "template.category": [
    generalTemplateLabel,
    "开发工程",
    "产品运营",
    "设计创意",
    "数据算法",
    "应届校招",
    "职能管理",
    "市场营销",
    "销售与客户服务",
    "财务与会计",
    "人力与行政",
    "供应链与制造",
  ].map((label) => ({ code: templateDictionaryKey(label), label })),
  "order.status": [
    { code: "pending", label: "待支付" },
    { code: "confirmed", label: "已确认" },
    { code: "cancelled", label: "已取消" },
    { code: "review", label: "待审核" },
  ],
  "user.status": [
    { code: "active", label: "正常" },
    { code: "suspended", label: "已限制" },
  ],
  "review.status": [
    { code: "pending", label: "待审核" },
    { code: "approved", label: "已通过" },
    { code: "rejected", label: "已驳回" },
  ],
};

/** 兼容旧调用方读取模板初始词条的结构，实际数据源已统一为系统字典。 */
export const templateDictionaryStarter: Record<
  TemplateDictionaryKind,
  readonly string[]
> = {
  role: systemDictionaryStarter["template.role"].map((item) => item.label),
  category: systemDictionaryStarter["template.category"].map(
    (item) => item.label,
  ),
};
