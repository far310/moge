import { appearanceSchema } from "@/features/resume/model/model";
import type { Resume } from "@/types/business/resume/model";

/** 新建模板使用可替换的示例正文，平台和社区工作台共用同一起点。 */
export const templateSampleMarkdown =
  "# 你的姓名\n\n求职方向 · 联系方式\n\n## 工作经历\n\n在这里补充职位、职责和成果。\n\n## 技能\n\n在这里补充与岗位相关的技能。\n";

/** 预览工具开关属于工作台会话，无需写进发布版本。 */
export const templatePlugins: Resume["plugins"] = [
  "fit",
  "sync",
  "font",
  "color",
  "photo",
  "spacing",
  "size",
];

/** 预设替换时暂存的自定义字段，仅供草稿恢复样式。 */
export const templateCustomAppearanceSchema = appearanceSchema.pick({
  theme: true,
  layout: true,
  paperVariant: true,
  color: true,
  font: true,
  css: true,
  baseCss: true,
});
