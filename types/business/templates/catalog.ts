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
  style: string;
  theme: string;
  color: string;
  description: string;
  markdown: string;
}
