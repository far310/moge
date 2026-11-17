import {
  Activity,
  Users,
  ReceiptText,
  LayoutTemplate,
  Palette,
  Bot,
  CreditCard,
  GitPullRequest,
  ScrollText,
  type LucideIcon,
} from "lucide-react";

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
      ["templates", "平台精选模板", LayoutTemplate],
      ["community", "社区模板与审核", LayoutTemplate],
      ["themes", "主题管理", Palette],
    ],
  },
  {
    label: "平台设置",
    items: [
      ["ai", "AI 设置", Bot],
      ["billing", "支付与权益", CreditCard],
      ["releases", "配置发布", GitPullRequest],
      ["audit", "审计日志", ScrollText],
    ],
  },
];
