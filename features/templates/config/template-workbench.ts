import { customBaseAppearanceSchema, defaultAppearance } from "@/features/resume/model/model";
import { themes } from "@/features/resume/config/themes";
import type { Appearance, Resume } from "@/types/business/resume/model";
import { sampleMarkdown } from "./templates";

/** 返回编辑器选中的基础样式。旧稿的默认主题仅用于渲染，按自定义处理。 */
export function templateBaseStyle(
  appearance: Pick<Appearance, "theme" | "templateBaseStyle" | "paperVariant">,
) {
  const preset = themes.find(({ id }) => id === appearance.theme);
  if (
    preset &&
    (appearance.templateBaseStyle === "preset" ||
      (!appearance.templateBaseStyle &&
        !appearance.paperVariant &&
        appearance.theme !== defaultAppearance.theme))
  ) return preset;
  return { id: "custom", name: "自定义" } as const;
}

/** 新建模板直接展示完整的示例履历，平台与社区工作台共用。 */
export const templateSampleMarkdown = sampleMarkdown;

/** 手动新建模板展示完整正文，证件照由用户按需添加。 */
export const templateSampleAppearance: Appearance = {
  ...defaultAppearance,
  photo: "",
};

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
export const templateCustomAppearanceSchema = customBaseAppearanceSchema;
