import type { LucideIcon } from "lucide-react";
import type { ResumeIconName, ResumeIconCategory } from "@/types/business/resume/icons";
import {
  Award,
  BriefcaseBusiness,
  CalendarDays,
  Code2,
  Earth,
  File,
  FileText,
  Folder,
  GraduationCap,
  Globe2,
  Heart,
  Link2,
  GitBranch,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Pin,
  School,
  Sparkles,
  Star,
  Trophy,
  UserRound,
  UsersRound,
  WalletCards,
} from "lucide-react";

/** 图标组件所需的标签、分类和 React 渲染实现。 */
type ResumeIconDefinition = {
  name: ResumeIconName;
  label: string;
  category: ResumeIconCategory;
  Icon: LucideIcon;
};

/** Markdown 与可视化编辑器的图标库，按用途提供中文名称。 */
export const resumeIconDefinitions: ResumeIconDefinition[] = [
  { name: "email", label: "邮箱", category: "联系", Icon: Mail },
  { name: "phone", label: "电话", category: "联系", Icon: Phone },
  { name: "location", label: "地址", category: "联系", Icon: MapPin },
  { name: "website", label: "网站", category: "联系", Icon: Globe2 },
  { name: "blog", label: "博客", category: "联系", Icon: FileText },
  { name: "calendar", label: "日期", category: "联系", Icon: CalendarDays },
  {
    name: "briefcase",
    label: "工作",
    category: "经历",
    Icon: BriefcaseBusiness,
  },
  { name: "education", label: "教育", category: "经历", Icon: GraduationCap },
  { name: "school", label: "学校", category: "经历", Icon: School },
  { name: "code", label: "代码", category: "经历", Icon: Code2 },
  { name: "user", label: "个人", category: "经历", Icon: UserRound },
  { name: "users", label: "团队", category: "经历", Icon: UsersRound },
  { name: "folder", label: "项目文件夹", category: "经历", Icon: Folder },
  { name: "file", label: "文件", category: "经历", Icon: File },
  { name: "github", label: "GitHub", category: "社交", Icon: GitBranch },
  {
    name: "linkedin",
    label: "LinkedIn",
    category: "社交",
    Icon: BriefcaseBusiness,
  },
  { name: "wechat", label: "微信", category: "社交", Icon: MessageCircle },
  { name: "link", label: "链接", category: "社交", Icon: Link2 },
  { name: "earth", label: "全球", category: "社交", Icon: Earth },
  { name: "pin", label: "置顶", category: "社交", Icon: Pin },
  { name: "award", label: "奖项", category: "成就", Icon: Award },
  { name: "trophy", label: "奖杯", category: "成就", Icon: Trophy },
  { name: "star", label: "收藏", category: "成就", Icon: Star },
  { name: "heart", label: "喜欢", category: "成就", Icon: Heart },
  { name: "wallet", label: "证书", category: "成就", Icon: WalletCards },
  { name: "sparkles", label: "亮点", category: "成就", Icon: Sparkles },
];

/** 按短码查询图标定义，供纸面与编辑器复用。 */
export const resumeIconMap = Object.fromEntries(
  resumeIconDefinitions.map((item) => [item.name, item]),
) as Record<ResumeIconName, ResumeIconDefinition>;

/** 渲染指定名称的内置图标，未登记名称返回空。 */
export function ResumeIcon({
  name,
  size = 16,
  className,
  style,
}: {
  name: string;
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  const definition = Object.hasOwn(resumeIconMap, name)
    ? resumeIconMap[name as ResumeIconName]
    : undefined;
  if (!definition) return null;
  const Icon = definition.Icon;
  return <Icon aria-hidden="true" size={size} className={className} style={style} />;
}
