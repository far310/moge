import { z } from "zod";
import { paperAppearanceSchema } from "@/features/resume/model/model";
import { themes } from "@/features/resume/config/themes";
import { parallelColumns, parallelGaps } from "@/features/resume/markdown/parallel-layout";
import { paperSvgLimit } from "@/features/resume/rendering/paper-svg";
import { templateArtDirections, templateDesignStyles, type TemplateDesignStyle } from "./template-art-catalog";

/** 表单请求与模型输出共用风格目录，增加风格时同时更新两端校验。 */
const artDirectionSchema = z.enum(Object.keys(templateArtDirections) as [keyof typeof templateArtDirections, ...Array<keyof typeof templateArtDirections>]);

/** 生成请求只包含目标岗位和设计要求，当前工作台原稿独立保存。 */
export const templateGenerationRequest = z.strictObject({
  role: z.string().trim().min(1).max(100),
  brief: z.string().trim().max(1200),
  language: z.enum(["zh-CN", "en"]),
  layout: z.enum(["auto", "single", "two", "free", "splitCover"]),
  // random 是开放式创作模式，具体风格目录仅收录可预览的固定方向。
  designStyle: z.enum(["random", ...Object.keys(templateDesignStyles) as TemplateDesignStyle[]]).optional(),
  artDirection: artDirectionSchema.optional(),
  length: z.enum(["auto", "one", "multi"]).optional(),
});

/** 模板创作所需的岗位、语言与版式偏好。 */
export type TemplateGenerationRequest = z.infer<typeof templateGenerationRequest>;

/** 内容上限用于约束资源消耗；一页模板的建议密度由 Skill 决定。 */
export const templateContentLimits = { sections: 12, blocks: 20, items: 30, text: 2000 } as const;

/** 文本字段通过格式化器写入 Markdown，禁止换行注入新的正文块。 */
const line = z.string().trim().min(1).max(templateContentLimits.text).regex(/^[^\r\n\u2028\u2029]+$/);
const skill = z.strictObject({
  label: line,
  value: z.number().int().min(0).max(100),
});
/** 经历条目允许省略单独显示的角色或周期。 */
const entry = z.strictObject({
  type: z.literal("entry"),
  title: line,
  detail: line.optional(),
  bullets: z.array(line).min(1).max(templateContentLimits.items),
});
/** 并排容器的单元格数量与编辑器协议保持一致。 */
const parallelItems = <Item extends z.ZodType>(item: Item) => z.array(item).min(1).max(templateContentLimits.items);

/** 并排容器的每个单元格接受单行文本或技能条。 */
const parallel = z.strictObject({
  type: z.literal("parallel"),
  columns: z.literal(parallelColumns),
  gap: z.literal(parallelGaps).optional(),
  items: parallelItems(z.union([line, skill])),
});
/** AI 和 MCP 复用相同的组件字段和数据范围。 */
const paragraph = z.strictObject({ type: z.literal("paragraph"), text: line });
const list = z.strictObject({ type: z.literal("list"), items: z.array(line).min(1).max(templateContentLimits.items) });
const skillBlock = z.strictObject({ type: z.literal("skill"), ...skill.shape });
const table = z.strictObject({
  type: z.literal("table"),
  headers: z.array(line).min(2).max(4),
  rows: z.array(z.array(line).min(2).max(4)).min(1).max(templateContentLimits.items),
});
/** HTML 沿用编辑器静态渲染和过滤规则，允许完整的多行语义结构。 */
const html = z.strictObject({ type: z.literal("html"), html: z.string().trim().min(1).max(8000) });
const block = z.discriminatedUnion("type", [paragraph, list, entry, skillBlock, parallel, table, html]);
const paper = paperAppearanceSchema.shape;

/** AI 可选的现有装饰素材，预览、保存和导出共用同源文件。 */
export const templateVisualAssets = [
  { src: "/templates/decorations/1-056.png", description: "蓝色斜切页眉与页脚，适合整页背景" },
  { src: "/templates/decorations/1-052.png", description: "浅紫色斜切角，适合淡色背景或角部装饰" },
] as const;

/** 原创 SVG 使用字符串传入，编译器统一校验并转为独立图片。 */
const svg = z.string().trim().min(1).max(paperSvgLimit);

/** 装饰可使用已有素材或原创 SVG，编译时补齐图片地址及唯一标识。 */
const decoration = paper.paperDecorations.unwrap().element.omit({ id: true }).extend({
  name: z.string().max(120).optional(),
  src: paper.paperDecorations.unwrap().element.shape.src.optional(),
  svg: svg.optional(),
}).refine(({ src, svg }) => Boolean(src) !== Boolean(svg), "装饰图须提供 src 或 svg 中的一项");

/** 模型和 MCP 共用纸面字段定义，取值范围与工作台滑块一致。 */
export const templateDesignAppearanceSchema = z.strictObject({
  // 艺术方向在编译时转换为现有 CSS、颜色和图片，旧外观快照无需迁移。
  artDirection: artDirectionSchema.optional(),
  color: paper.color.unwrap().optional(),
  paperColor: paper.paperColor.unwrap().optional(),
  paperSize: paper.paperSize.unwrap().optional(),
  font: paper.font.unwrap().optional(),
  fontSize: paper.fontSize.unwrap().optional(),
  lineHeight: paper.lineHeight.unwrap().optional(),
  pagePadding: paper.pagePadding.unwrap().optional(),
  sidebarWidth: paper.sidebarWidth,
  fit: paper.fit.unwrap().optional(),
  theme: z.enum(themes.map(({ id }) => id)),
  // 仅控制新稿页首，章节标题样式继续使用 headingAccent。
  headerStyle: z.enum(["plain", "decorated"]).optional(),
  headingAccent: z.enum(["theme", "rule", "band"]).optional(),
  baseCss: paper.baseCss,
  paperBackground: paper.paperBackground,
  paperBackgroundSvg: svg.optional(),
  paperBackgroundStyle: paper.paperBackgroundStyle,
  paperDecorations: z.array(decoration).max(8).optional(),
});

/** 只接受纸面实际支持的设计参数，布局与栏目由结构化方案描述。 */
export const templateDesignSchema = z.strictObject({
  name: line.max(80),
  heading: line,
  subtitle: line,
  // 将职业定位与联系方式分开排版，省略时沿用已有的单行副标题协议。
  contact: line.optional(),
  // 座右铭作为独立引文编入页首，保存后可直接修改。
  motto: line.optional(),
  // AI 生成使用固定示例照片，明确要求无照片时可关闭。
  portrait: z.boolean().optional(),
  layout: z.enum(["single", "two", "free", "splitCover"]),
  appearance: templateDesignAppearanceSchema,
  sections: z.array(z.strictObject({
    title: line,
    column: z.enum(["left", "right"]).optional(),
    // 使用现有章节坐标协议，y 是连续纸面的未缩放像素。
    position: z.strictObject({
      x: z.number().min(0).max(0.85),
      y: z.number().min(0).max(10000),
      width: z.number().min(0.15).max(1),
    }).refine(({ x, width }) => x + width <= 1.001, "章节超出纸张右边界").optional(),
    blocks: z.array(block).min(1).max(templateContentLimits.blocks),
  })).min(2).max(templateContentLimits.sections),
});

/** 模型文本中的换行只作为文字空白，避免编译时生成额外的 Markdown 块。 */
const modelLine = z.preprocess(
  (value) => typeof value === "string" ? value.replace(/[\r\n\u2028\u2029]+/g, " ") : value,
  line,
);

/** 仅转换明确的数字或百分数字符串，范围和整数要求仍由原字段校验。 */
function readModelNumber(value: unknown) {
  if (typeof value !== "string") return value;
  const match = /^(\d+(?:\.\d+)?)%?$/.exec(value.trim());
  return match ? Number(match[1]) : value;
}

/** 将明确的文字包装转换为单行内容，同时保留可选标签。 */
const modelParagraphItem = z.object({
  type: z.enum(["paragraph", "text", "listItem"]).optional(),
  label: modelLine.optional(),
  text: modelLine,
}).transform(({ label, text }) => label ? label + " · " + text : text);

/** 列表文字可接受标签与说明，技能进度由并排组件单独校验。 */
const modelTextItem = z.union([
  modelLine,
  modelParagraphItem,
  z.object({
    label: modelLine,
    value: z.union([modelLine, z.number()]),
  }).transform(({ label, value }) => label + " · " + value),
]);

/** 将分行列表转换为条目数组；已有数组保留原始顺序及所有条目。 */
function readModelItems(value: unknown) {
  if (typeof value !== "string") return value;
  return value.split(/[\r\n\u2028\u2029]+/).map((item) => item.trim()).filter(Boolean);
}

/** 技能条数值归一化后使用原范围校验，避免空值被自动转换为零。 */
const modelSkill = skill.strip().extend({
  label: modelLine,
  value: z.preprocess(readModelNumber, skill.shape.value),
});

/** 仅模型入口忽略多余字段并恢复等价表示，最终仍通过严格编译器。 */
const modelBlock = z.discriminatedUnion("type", [
  paragraph.strip().extend({ text: modelLine }),
  list.strip().extend({
    items: z.preprocess(readModelItems, z.array(modelTextItem).min(1).max(templateContentLimits.items)),
  }),
  entry.strip().extend({
    title: modelLine,
    detail: z.preprocess(
      (value) => value === null || (typeof value === "string" && !value.trim()) ? undefined : value,
      modelLine.optional(),
    ),
    bullets: z.preprocess(readModelItems, z.array(modelTextItem).min(1).max(templateContentLimits.items)),
  }),
  skillBlock.strip().extend(modelSkill.shape),
  parallel.strip().extend({
    // 模型的一列排列可无损展开为顺序节点，二至四列仍保留原生并排容器。
    columns: z.preprocess((value) => value == null ? 2 : readModelNumber(value), z.literal([1, ...parallelColumns])),
    gap: z.preprocess((value) => value == null ? undefined : readModelNumber(value), parallel.shape.gap),
    // 技能条先匹配，保留进度节点；文字包装仅用于普通并排单元格。
    items: z.preprocess(readModelItems, parallelItems(z.union([modelSkill, modelLine, modelParagraphItem]))),
  }),
  table.strip().extend({
    headers: z.array(modelLine).min(2).max(4),
    rows: z.array(z.array(modelLine).min(2).max(4)).min(1).max(templateContentLimits.items),
  }),
  html.strip(),
]);

/** 仅在模型的章节入口容许未提供可用的栏位，编译器将据版式补齐。 */
export const modelTemplateSectionsSchema = templateDesignSchema.shape.sections.element.strip().extend({
  title: modelLine,
  column: templateDesignSchema.shape.sections.element.shape.column.catch(undefined),
  blocks: modelBlock.array().min(1).max(templateContentLimits.blocks).transform((blocks) => blocks.flatMap((block) => {
    if (block.type !== "parallel" || block.columns !== 1) return [block];
    return block.items.map((item) => typeof item === "string"
      ? { type: "paragraph" as const, text: item }
      : { type: "skill" as const, ...item });
  })),
}).array().min(2).max(templateContentLimits.sections);

/** 模型入口采用兼容表示，转换结果与 MCP 编译输入共用同一套内容范围。 */
export const modelTemplateDesignSchema = templateDesignSchema.strip().extend({
  heading: modelLine,
  subtitle: modelLine,
  contact: modelLine.optional(),
  motto: modelLine.optional().catch(undefined),
  sections: modelTemplateSectionsSchema,
}).pipe(templateDesignSchema);

/** 结构化模板设计，供模型和外部工具使用。 */
export type TemplateDesign = z.infer<typeof templateDesignSchema>;

/** 可直接预览和写入工作台的模板正文与纸张设置。 */
export type GeneratedResumeTemplate = {
  name: string;
  markdown: string;
  appearance: z.infer<typeof paperAppearanceSchema>;
};
