import type { LucideIcon } from "lucide-react";
import {
  Award,
  BriefcaseBusiness,
  CalendarDays,
  Code2,
  Earth,
  FileText,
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

export type ResumeIconName =
  | "email"
  | "phone"
  | "location"
  | "github"
  | "linkedin"
  | "website"
  | "blog"
  | "link"
  | "earth"
  | "wechat"
  | "calendar"
  | "briefcase"
  | "education"
  | "school"
  | "code"
  | "award"
  | "trophy"
  | "star"
  | "heart"
  | "user"
  | "users"
  | "file"
  | "pin"
  | "wallet"
  | "sparkles";

export type ResumeIconCategory = "联系" | "经历" | "社交" | "成就";

export type ResumeIconDefinition = {
  name: ResumeIconName;
  label: string;
  category: ResumeIconCategory;
  Icon: LucideIcon;
};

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

export const resumeIconMap = Object.fromEntries(
  resumeIconDefinitions.map((item) => [item.name, item]),
) as Record<ResumeIconName, ResumeIconDefinition>;

export function ResumeIcon({
  name,
  size = 16,
  className,
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  const definition = resumeIconMap[name as ResumeIconName];
  if (!definition) return null;
  const Icon = definition.Icon;
  return <Icon aria-hidden="true" size={size} className={className} />;
}
