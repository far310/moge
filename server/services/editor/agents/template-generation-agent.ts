import { z } from "zod";
import { compileResumeTemplate, TemplateCompilationError } from "@/features/templates/config/compile-template";
import { modelTemplateDesignSchema, templateContentLimits, templateDesignAppearanceSchema, type TemplateDesign, type TemplateGenerationRequest } from "@/features/templates/config/generation";
import { Problem, requireThat } from "@/server/http/problem";
import { defaultPaperBackgroundStyle } from "@/features/resume/rendering/paper-images";
import { templateGenerationInstructions } from "../skills/template-generation";
import { getTemplateComposition } from "@/features/templates/config/template-compositions";
import { getSpatialComposition } from "@/features/templates/config/spatial-compositions";
import { getTemplateDirections, sampleTemplateMotto, templateArtDirections, templateDesignStyles, type TemplateArtDirection } from "@/features/templates/config/template-art-catalog";

/** 将正文校验路径映射为页面可读的组件字段提示。 */
const blockFieldLabels = {
  type: "组件类型",
  text: "段落文字",
  title: "条目标题",
  detail: "条目说明",
  bullets: "条目要点",
  label: "技能名称",
  value: "技能进度",
  columns: "并排列数",
  gap: "并排间距",
  items: "列表或并排内容",
  headers: "表头",
  rows: "表格行",
  html: "HTML 内容",
};

/** 定位无法恢复的章节、正文块和字段，避免回显模型正文。 */
function describeInvalidDesign(error: z.ZodError) {
  const [key, index, sectionField, blockIndex, blockField] = error.issues[0]?.path ?? [];
  if (key === "sections") {
    if (typeof index !== "number") return `AI 未返回 2–${templateContentLimits.sections} 个有效章节，请重试。`;
    const location = `AI 返回的第 ${index + 1} 章`;
    if (sectionField === "title") return `${location}缺少有效的单行标题，请重试。`;
    if (sectionField !== "blocks" || typeof blockIndex !== "number") {
      return `${location}缺少有效的正文组件，请重试。`;
    }
    const label = typeof blockField === "string" && Object.hasOwn(blockFieldLabels, blockField)
      ? blockFieldLabels[blockField as keyof typeof blockFieldLabels] : "组件结构";
    return `${location}第 ${blockIndex + 1} 个正文块的${label}格式不正确，请重试。`;
  }
  if (key === "name" || key === "heading" || key === "subtitle") {
    return "AI 返回的模板名称或页首文字格式无效，请重试。";
  }
  return "AI 返回的模板字段格式无效，请重试。";
}

/** 容许模型用单个 JSON 围栏包装结果。结构错误只报告校验阶段。 */
function readDesign(output: string): unknown {
  const text = output.trim();
  const fenced = /^```(?:json)?[ \t]*\r?\n([\s\S]+?)\r?\n```$/i.exec(text);
  try {
    return JSON.parse(fenced?.[1] ?? text);
  } catch {
    throw new Problem(502, "AI 未返回可读取的模板数据，请重试。", "TEMPLATE_JSON_INVALID");
  }
}

/** 仅应用工作台支持的外观值，省略或无效的选项使用纸面默认值。 */
function readAppearance(value: unknown) {
  const appearance = z.record(z.string(), z.unknown()).safeParse(value);
  // 模型常省略居中、缩放等默认值，补齐后仍按工作台的完整范围校验透明度与尺寸。
  const fields = { ...templateDesignAppearanceSchema.shape,
    paperBackgroundStyle: templateDesignAppearanceSchema.shape.paperBackgroundStyle.unwrap().partial()
      .transform((style) => ({ ...defaultPaperBackgroundStyle, ...style })).optional(),
  };
  const settings = Object.entries(fields).flatMap(([key, field]) => {
    const result = field.safeParse(appearance.data?.[key]);
    return result.success && result.data !== undefined ? [[key, result.data] as const] : [];
  });
  return { theme: "moge", ...Object.fromEntries(settings) };
}

/** 模型常用的版式名称仅在生成入口归一化，编译器仍接收标准协议。 */
const modelLayouts = new Map<string, TemplateDesign["layout"]>([
  ["single", "single"], ["singlecolumn", "single"], ["onecolumn", "single"],
  ["two", "two"], ["twocolumn", "two"], ["twocolumns", "two"],
  ["free", "free"], ["freeform", "free"], ["freelayout", "free"],
  ["splitcover", "splitCover"],
]);

/** 明确选择优先；自动选版恢复等价名称，缺省时根据已校验章节的坐标、栏位决定，普通正文使用单栏。 */
function resolveLayout(requested: TemplateGenerationRequest["layout"], generated: unknown, sections: TemplateDesign["sections"]): TemplateDesign["layout"] {
  if (requested !== "auto") return requested;
  const name = typeof generated === "string" ? generated.toLowerCase().replace(/[\s_-]+/g, "") : "";
  const layout = modelLayouts.get(name);
  if (layout) return layout;
  if (sections.some(({ position }) => position !== undefined)) return "free";
  return sections.some(({ column }) => column !== undefined) ? "two" : "single";
}

/** 识别设计要求中明确禁止个人信息装饰的常用句式，避免艺术方向或模型结果覆盖。 */
function requestsPlainHeader(brief: string) {
  const header = "(?:个人信息|姓名区|页首|页眉|版头|personal information|contact information|header|masthead)";
  const decoration = "(?:装饰|样式|色带|底纹|边框|太突出|过于突出|过分突出|decoration|styling)";
  const negative = "(?:不要|不加|不用|不做|不添加|不使用|禁止|无|no|without)";
  const plain = "(?:纯文本|纯文字|朴素|unstyled|plain)";
  const gap = "[^。！？；，,;.!?\\n]{0,18}";
  return new RegExp([header + gap + negative + gap + decoration,
    negative + gap + header + gap + decoration, header + gap + plain, plain + gap + header].join("|"), "i").test(brief);
}

/** 模板 Agent 使用独立规则，沿用平台的模型调用与用量登记。 */
export function prepareTemplateGenerationAgent(input: TemplateGenerationRequest, outputLimit = 8000) {
  const creative = /设计|创意|品牌|建筑|艺术|design|creative|brand|architect/i.test(input.role);
  // 用户指定具体风格时以其所属分组为准，同时兼容仅提交分组的旧请求。
  const style = input.artDirection ? templateArtDirections[input.artDirection].style : input.designStyle ?? "conservative";
  // 每个随机请求抽取跨组参考，只提供灵感；模型也可完全另创纸面。
  const groups = Object.keys(templateDesignStyles) as (keyof typeof templateDesignStyles)[];
  const candidates = input.artDirection ? [input.artDirection] : style === "random"
    ? Array.from({ length: 3 }, () => {
      const [group] = groups.splice(Math.floor(Math.random() * groups.length), 1);
      const options = getTemplateDirections(group);
      return options[Math.floor(Math.random() * options.length)];
    }) : getTemplateDirections(style);
  // 旧入口沿用岗位兜底；新分组在模型省略方向时采用该组的第一款。
  let defaultDirection: TemplateArtDirection = candidates[0];
  if (style === "bold") defaultDirection = creative ? "gallery" : "swiss";
  if (style === "conservative") defaultDirection = creative ? "editorial" : "precision";
  const direction = (style === "random" ? "本次为随机风格，下列是本次抽取的创作参考。\n"
    : `本次采用${templateDesignStyles[style].label}设计。${templateDesignStyles[style].description}\n`) + candidates.map(id => {
    const item = templateArtDirections[id];
    const composition = getTemplateComposition(id);
    return `${id}（${item.label}）：${item.description} 建议版式 ${composition.layout}。构图：${composition.brief}`;
  }).join("\n");
  const length = input.length === "multi"
    ? "本次目标为多页简历。完整展开工作经历、项目案例及成果，允许自然跨页，fit 必须为 false。"
    : input.length === "one" ? "本次目标为一页简历。精简文字、控制条目密度并合理设置字号与留白。"
      : "本次按内容需要自动分页。";
  const selection = input.artDirection
    ? `用户指定了 ${input.artDirection}（${templateArtDirections[input.artDirection].label}），appearance.artDirection 必须使用此值，并依照该方向组织版式与图形。`
    : style === "random" ? "可自由采用目录中的任一方向或独立原创。优先遵守用户的设计要求与岗位需求。原创时省略 appearance.artDirection，通过 baseCss 写出版头与章节样式，配合实际章节排列、字级或原创 SVG 实现自己的设计，把风格名称写进 name。"
      : `从目录中选择 style 为 ${style} 的方向，按岗位与 brief 决定，缺少线索时使用 ${defaultDirection}。`;
  const plainHeaderRequested = requestsPlainHeader(input.brief);
  const systemPrompt = [...templateGenerationInstructions, direction, selection, length,
    ...(plainHeaderRequested ? ["用户要求弱化个人信息区，设置 appearance.headerStyle 为 plain，其余构图继续遵循所选艺术方向。"] : []),
    `当前日期为 ${new Date().toISOString().slice(0, 10)}，示例履历中的「至今」、工作年限和毕业时间须据此核对。`,
    `本次最大输出 ${outputLimit} tokens。将 JSON 控制在此额度的约 80%，优先完整履历和闭合结构，SVG 用少量路径表达完整构图，避免逐点堆叠。无需输出设计分析，直接生成最终 JSON。`,
  ].join("\n\n");
  const userPrompt = JSON.stringify(input);
  return {
    estimatedInput: systemPrompt.length + userPrompt.length,
    /** 复用平台模型适配器，校验输出完整性后返回草稿。 */
    async run<Completion extends { output: unknown; finishReason: unknown }>(
      complete: (messages: { role: "system" | "user"; content: string }[]) => Promise<Completion>,
    ) {
      const completion = await complete([
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ]);
      const { output, finishReason } = completion;
      requireThat(
        (!finishReason || finishReason === "stop") && typeof output === "string" && output.trim() && output.length <= 30000,
        502,
        "AI 没有完整生成模板，请缩短要求后重试。",
        "TEMPLATE_OUTPUT_INCOMPLETE",
      );
      const raw = z.record(z.string(), z.unknown()).safeParse(readDesign(output));
      requireThat(raw.success, 502, "AI 返回的模板缺少有效章节或正文，请重试。", "TEMPLATE_DESIGN_INVALID");
      const { layout, appearance, ...design } = raw.data;
      const validated = modelTemplateDesignSchema.safeParse({
        ...design,
        // 先校验完整正文，再以通过校验的章节推断自动版式，避免模型漏填版式阻断有效内容。
        layout: input.layout === "auto" ? "single" : input.layout,
        appearance: { ...readAppearance(appearance), ...(input.length === "multi" ? { fit: false } : {}) },
      });
      if (!validated.success) {
        // 仅附带字段路径和校验类型，便于定位失败而不暴露生成正文。
        throw new Problem(502, describeInvalidDesign(validated.error), "TEMPLATE_DESIGN_INVALID", {
          issues: validated.error.issues.map(({ path, code }) => ({ path, code })),
        });
      }
      // 只在本次设计要求明确要求弱化个人信息时强制使用朴素版头。
      if (plainHeaderRequested) validated.data.appearance.headerStyle = "plain";
      const selectedDirection = validated.data.appearance.artDirection;
      // 模型漏填或选错风格档位时补全同档艺术方向，使页面入口始终得到完整的设计基线。
      if (input.artDirection) {
        validated.data.appearance.artDirection = input.artDirection;
      } else if (style !== "random" && (!selectedDirection || templateArtDirections[selectedDirection].style !== style)) {
        validated.data.appearance.artDirection = defaultDirection;
      }
      // 空间构图和曲线时间轴需要章节坐标，显式指定的栏数仍由表单决定。
      const directionId = validated.data.appearance.artDirection;
      // 用户选择的生成语言也用于格言兜底，姓名和岗位可使用外语。
      if (directionId && templateArtDirections[directionId].style === "motto") {
        validated.data.motto ??= sampleTemplateMotto(input.language === "en");
      }
      const positioned = directionId === "curveTimeline" || !!getSpatialComposition(directionId);
      const resolved = resolveLayout(input.layout, layout, validated.data.sections);
      // 局部摘要双栏适用于所有篇幅；多页自动选择普通双栏时也让案例恢复通栏。
      validated.data.layout = resolved;
      if (input.layout === "auto" && resolved !== "splitCover") {
        if (positioned) validated.data.layout = "free";
        else if (input.length === "multi" && resolved === "two") validated.data.layout = "splitCover";
      }
      try {
        // 装饰字标沿用表单语言，允许中文履历沿用英文姓名或职位。
        return { output, translations: undefined, template: compileResumeTemplate(validated.data, input.language), completion };
      } catch (error) {
        if (error instanceof TemplateCompilationError) {
          throw new Problem(502, error.message, "TEMPLATE_COMPILATION_FAILED");
        }
        throw error;
      }
    },
  };
}
