/** 内置或已发布的简历模板目录条目。 */
export interface ResumeTemplate {
  publishedTheme?: {
    style: "classic" | "minimal" | "line" | "serif" | "bold" | "columns";
    css: string;
  };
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
