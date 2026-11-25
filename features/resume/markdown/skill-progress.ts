import { normalizeResumeTextColor } from "./text-colors";
import { readResumeFont } from "./text-fonts";

/** 技能进度条独占一个 Markdown 围栏，便于在源码中修改和复制。 */
export const skillProgressLanguage = "moge-skill-v1";

/** 缺省样式跟随模板。旧原稿的空等级按熟练度自动计算；清空文字后显式隐藏。 */
export interface SkillProgress {
  label: string;
  /** 已应用行内格式时另存 Markdown，旧原稿仍以纯文字名称读取。 */
  labelMarkdown?: string;
  level: string;
  levelMarkdown?: string;
  levelHidden?: true;
  value: number;
  labelPosition?: "above" | "below";
  /** 名称相对于进度条所在行的对齐方式，旧原稿默认左对齐。 */
  labelAlign?: "left" | "center" | "right";
  font?: string;
  fontSize?: number;
  textColor?: string;
  fillColor?: string;
  width?: number;
  height?: number;
}

/** 插入时使用的占位名称和熟练度，视觉与源码入口共用。 */
export const defaultSkillProgress: SkillProgress = { label: "技能", level: "", value: 75 };

/** 数值字段的边界与编辑初始值，宽度以当前栏宽的百分比保存。 */
export const skillProgressSizes = {
  fontSize: { min: 8, max: 32, defaultValue: 14 },
  width: { min: 25, max: 100, defaultValue: 100 },
  height: { min: 2, max: 24, defaultValue: 6 },
} as const;

/** 只接受指定范围内的整数，未设置的样式保留模板默认值。 */
function readSize(value: unknown, { min, max }: { min: number; max: number }) {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : undefined;
}

/** 标准化旧节点和新节点，样式只接受已知字体、颜色、尺寸和对齐方式。 */
export function normalizeSkillProgress(input: unknown): SkillProgress | undefined {
  if (!input || typeof input !== "object") return;
  const data = input as Partial<SkillProgress>;
  const value = readSize(data.value, { min: 0, max: 100 });
  if (typeof data.label !== "string" || typeof data.level !== "string" || value === undefined) return;
  const label = data.label.trim();
  const level = data.level.trim();
  if (!label || /[\r\n]/.test(label + level)) return;
  return {
    label,
    labelMarkdown: typeof data.labelMarkdown === "string" && !/[\r\n]/.test(data.labelMarkdown) ? data.labelMarkdown || undefined : undefined,
    level,
    levelMarkdown: typeof data.levelMarkdown === "string" && !/[\r\n]/.test(data.levelMarkdown) ? data.levelMarkdown || undefined : undefined,
    levelHidden: data.levelHidden === true ? true : undefined,
    value,
    labelPosition: data.labelPosition === "above" ? "above" : undefined,
    labelAlign: data.labelAlign === "left" || data.labelAlign === "center" || data.labelAlign === "right" ? data.labelAlign : undefined,
    font: readResumeFont(data.font)?.id,
    fontSize: readSize(data.fontSize, skillProgressSizes.fontSize),
    textColor: normalizeResumeTextColor(data.textColor) ?? undefined,
    fillColor: normalizeResumeTextColor(data.fillColor) ?? undefined,
    width: readSize(data.width, skillProgressSizes.width),
    height: readSize(data.height, skillProgressSizes.height),
  };
}

/** 读取剪贴板或 Markdown 中的技能数据，无效正文交给常规代码块。 */
export function readSkillProgress(source: string) {
  try {
    return normalizeSkillProgress(JSON.parse(source));
  } catch {
    return;
  }
}

/** 将技能条写成可往返的 Markdown 块，JSON 转义保留标签中的标点。 */
export function formatSkillProgress(skill: SkillProgress) {
  return `\`\`\`${skillProgressLanguage}\n${JSON.stringify(skill)}\n\`\`\``;
}

/** 60% 起为熟练，85% 起为精通；自定义说明优先于自动等级。 */
export function skillProgressLevel({ level, value, levelHidden }: SkillProgress) {
  if (levelHidden) return "";
  return level || (value >= 85 ? "精通" : value >= 60 ? "熟练" : "熟悉");
}

/** 为纸面和可视化节点提供一致的无障碍读法。 */
export function skillProgressValueText(skill: SkillProgress) {
  const level = skillProgressLevel(skill);
  return level ? `${level}（${skill.value}%）` : `${skill.value}%`;
}

/** 由已校验的属性生成样式变量，供正文、预览和 HTML 剪贴板共用。 */
export function skillProgressStyle(skill: SkillProgress) {
  return {
    "--skill-label-align": skill.labelAlign,
    "--skill-font": readResumeFont(skill.font)?.family,
    "--skill-font-size": skill.fontSize ? `${skill.fontSize}px` : undefined,
    "--skill-text-color": skill.textColor,
    "--skill-fill-color": skill.fillColor,
    "--skill-width": skill.width ? `${skill.width}%` : undefined,
    "--skill-height": skill.height ? `${skill.height}px` : undefined,
  };
}
