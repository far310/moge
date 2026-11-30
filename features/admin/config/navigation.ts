import {
  Activity,
  Users,
  ReceiptText,
  LayoutTemplate,
  Settings2,
  ScrollText,
  type LucideIcon,
} from "lucide-react";

/** 后台侧栏和快捷导航共用的分组，模板入口用于编辑内容及其版式。 */
export const adminGroups: {
  label: string;
  items: [string, string, LucideIcon][];
}[] = [
  { label: "工作空间", items: [["", "平台概览", Activity]] },
  {
    label: "业务管理",
    items: [
      ["users", "用户与会员", Users],
      ["orders", "订单管理", ReceiptText],
    ],
  },
  {
    label: "内容管理",
    items: [
      ["templates", "模板管理", LayoutTemplate],
      ["community", "社区模板与审核", LayoutTemplate],
    ],
  },
  {
    label: "平台设置",
    items: [
      ["settings", "系统配置", Settings2],
      ["audit", "审计日志", ScrollText],
      ["dictionary", "字典管理", ScrollText],
    ],
  },
];
