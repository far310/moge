/** 后台可分页查询的页面资源。 */
export type ListKind = "users" | "orders" | "templates" | "audit";

/** 平台模板的全量发布状态计数，与分页和当前筛选无关。 */
export type TemplateListSummary = {
  all: number;
  active: number;
  inactive: number;
};
