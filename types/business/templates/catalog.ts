import type { Appearance } from "@/types/business/resume/model";

/** 内置或已发布的简历模板目录条目。 */
export interface ResumeTemplate {
  /** 使用 V2 保存的完整纸张参数，旧条目仍可读取基础样式。 */
  publishedAppearance?: Appearance;
  publishedTheme?: {
    style: "classic" | "minimal" | "line" | "serif" | "bold" | "columns";
    css: string;
  };
  /** 发布设计中的侧栏宽度，单位为百分比。 */
  sidebarWidth?: number;
  premium?: boolean;
  cover?: string;
  id: string;
  name: string;
  role: string;
  category: string;
  /** 目录匹配到的启用分类名称，历史标签未命中字典时为 null。 */
  catalogCategory?: string | null;
  /** 对外目录使用与编辑器一致的基础样式名称。 */
  style: string;
  theme: string;
  color: string;
  description: string;
  markdown: string;
}
