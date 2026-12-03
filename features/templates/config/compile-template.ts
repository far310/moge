import { documentSchema, markdownManager } from "@/features/editor/collaboration/collaboration-schema";
import { themes } from "@/features/resume/config/themes";
import { formatColumnBlock } from "@/features/resume/markdown/columns";
import { formatParallelLayout } from "@/features/resume/markdown/parallel-layout";
import { formatSkillProgress } from "@/features/resume/markdown/skill-progress";
import { readResumeHtml, type ResumeHtmlElement } from "@/features/resume/markdown/safe-html";
import { paperAppearanceSchema } from "@/features/resume/model/model";
import { initialPhotoScale } from "@/features/resume/rendering/photo";
import { defaultPaperBackgroundStyle } from "@/features/resume/rendering/paper-images";
import { createPaperBaseCss, recoverGeneratedPaperCss } from "@/features/resume/rendering/paper-styles";
import { compilePaperSvg } from "@/features/resume/rendering/paper-svg";
import { getPaperSize } from "@/features/resume/rendering/paper";
import { getTimelineLane } from "@/features/resume/rendering/curve-timeline";
import { getSpatialComposition, getSpatialSlots } from "./spatial-compositions";
import { sampleTemplateMotto } from "./template-art-catalog";
import { samplePortraitPath } from "./sample-portrait";
import { getSectionPlacementKeys } from "@/features/resume/rendering/section-position";
import { templateDesignSchema, type GeneratedResumeTemplate, type TemplateDesign } from "./generation";
import { createArtDirectionGraphic, createArtDirectionStyles, templateArtDirections } from "./design-directions";

/** 章节强调与个人信息区的样式分别处理。 */
const headingRules = {
  theme: "",
  rule: "h2 { border-bottom: 2px solid var(--resume-color); }",
  band: "h2 { background: color-mix(in srgb, var(--resume-color) 10%, transparent); padding: 5px 8px; border-radius: 4px; }",
};

/** 返回可向调用方展示的正文校验错误，不回显模板原文。 */
export class TemplateCompilationError extends Error {}

/** 原创矢量图经静态白名单校验后作为图片保存，错误在写入草稿前报告。 */
function compileGraphic(svg: string) {
  const src = compilePaperSvg(svg);
  if (!src) throw new TemplateCompilationError("生成的 SVG 图形含不支持的结构，请使用静态路径、几何图形和渐变。");
  return src;
}

/** 仅转义普通文本中的 Markdown 标点，避免修改作品集链接的参数、片段和邮箱。 */
function escapeText(value: string) {
  // 原样交给 GFM 识别 URL；栏位和表格分隔符仍交给普通文本分支处理。
  return value.replace(/(?:https?:\/\/|www\.)[^\s<>\\|\x60，。；、]+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|[\\\x60*_{}\[\]<>#+!|~&]/gi,
    (match) => match.length === 1 ? "\\" + match : match)
    .replace(/^(?::{3}|[-=]|\d+[.)]|\$)/, (marker) => marker.replace(/[:\-=.)$]/, "\\$&"));
}

/** 核对成果卡片只产生一个 HTML 节点，章节、任职条目和表格由结构化字段负责。 */
function formatHtmlCard(value: string) {
  const raw = value.trim();
  const parsed = markdownManager().parse(raw);
  const nodes = readResumeHtml(raw).filter((node) => typeof node !== "string" || node.trim());
  const root = nodes[0];
  /** 卡片内保留局部小标题，章节标题、表格和不受支持的图片不进入卡片。 */
  function containsUnsupportedContent(node: ResumeHtmlElement | string): boolean {
    return typeof node !== "string" &&
      (/^(?:h[1-3]|table)$/.test(node.tag) ||
        (node.tag === "img" && !/^data:image\/(?:png|jpeg|webp);base64,/i.test(node.attrs.src ?? "")) ||
        node.children.some(containsUnsupportedContent));
  }
  if (parsed.content?.length !== 1 || parsed.content[0].type !== "rawHtml" ||
    nodes.length !== 1 || typeof root !== "object" || !["article", "div", "aside", "section", "figure"].includes(root.tag) ||
    containsUnsupportedContent(root)) {
    throw new TemplateCompilationError("成果卡片需使用一个 HTML 容器，章节和表格请使用原生结构，图片请嵌入 PNG/JPG/WebP。");
  }
  return raw;
}

/** 使用编辑器现有围栏和表格语法，把单个正文组件写成可编辑 Markdown。 */
function formatBlock(block: TemplateDesign["sections"][number]["blocks"][number]): string {
  switch (block.type) {
    case "html":
      return formatHtmlCard(block.html);
    case "paragraph":
      return escapeText(block.text);
    case "list":
      return block.items.map((item) => "- " + escapeText(item)).join("\n");
    case "entry":
      return ["### " + escapeText(block.title), block.detail && "**" + escapeText(block.detail) + "**",
        block.bullets.map((item) => "- " + escapeText(item)).join("\n")].filter(Boolean).join("\n\n");
    case "skill":
      return formatSkillProgress({ label: block.label, level: "", value: block.value });
    case "parallel":
      return formatParallelLayout(block.items.map((item) => typeof item === "string"
        ? escapeText(item) : formatSkillProgress({ ...item, level: "" })), block);
    case "table": {
      if (block.rows.some((row) => row.length !== block.headers.length)) {
        throw new TemplateCompilationError("生成的表格与表头列数不一致，请重试或简化表格要求。");
      }
      const line = (cells: string[]) => "| " + cells.map(escapeText).join(" | ") + " |";
      return [line(block.headers), "| " + block.headers.map(() => "---").join(" | ") + " |",
        ...block.rows.map(line)].join("\n");
    }
  }
}

/** 补齐双栏。沿用已分配的章节与显式宽度，无宽度时让占用空间较多的一栏更宽。 */
function assignColumns<T extends { column?: "left" | "right"; weight: number }>(sections: T[], rightWidth?: number) {
  const largest = sections.reduce((first, second) => second.weight > first.weight ? second : first);
  const main = rightWidth === undefined ? largest.column ?? "right" : rightWidth >= 50 ? "right" : "left";
  const side = main === "right" ? "left" : "right";
  const assigned = sections.map((section) => ({ ...section, column: section.column ?? main }));
  if (assigned.every(({ column }) => column === main)) {
    // 优先移动未指定栏位的最短章节，一整栏缺失时才调整显式栏位。
    const candidates = sections.map((section, index) => ({ ...section, index }))
      .sort((first, second) => Number(!!first.column) - Number(!!second.column) || first.weight - second.weight);
    assigned[candidates[0].index].column = side;
  } else if (assigned.every(({ column }) => column === side)) {
    assigned[sections.indexOf(largest)].column = main;
  }
  const right = assigned.filter(({ column }) => column === "right");
  const left = assigned.filter(({ column }) => column === "left");
  const rightWeight = right.reduce((sum, section) => sum + section.weight, 0);
  const leftWeight = left.reduce((sum, section) => sum + section.weight, 0);
  return { left, right, rightWidth: rightWidth ?? (rightWeight >= leftWeight ? 66 : 34) };
}

/** 按字号、栏宽及原生块结构估计新草稿高度，为自由布局的碰撞修复保留阅读间距。 */
function estimateSectionHeight(section: TemplateDesign["sections"][number], width: number, fontSize: number, lineHeight: number) {
  const line = fontSize * lineHeight;
  /** 中英文按近似字宽计算换行，列表缩进与表格内边距预留额外空间。 */
  const textHeight = (text: string, availableWidth = width - 24) => Math.max(1, Math.ceil(
    [...text].reduce((sum, character) => sum + (/^[\x00-\x7f]$/.test(character) ? 0.55 : 1), 0) * fontSize / Math.max(40, availableWidth),
  )) * line;
  return 44 + section.blocks.reduce((height, block) => {
    switch (block.type) {
      case "paragraph": return height + textHeight(block.text) + 12;
      case "list": return height + block.items.reduce((sum, item) => sum + textHeight(item) + 5, 0) + 12;
      case "entry": return height + textHeight(block.title) + (block.detail ? line + 8 : 0)
        + block.bullets.reduce((sum, item) => sum + textHeight(item) + 5, 0) + 24;
      case "skill": return height + line + 18;
      case "parallel": return height + Math.ceil(block.items.length / block.columns)
        * Math.max(...block.items.map((item) => typeof item === "string" ? textHeight(item, width / block.columns - 16) + 12 : line + 18));
      case "table": return height + [block.headers, ...block.rows].reduce((sum, row) => sum
        + Math.max(...row.map((cell) => textHeight(cell, width / row.length - 20))) + 16, 0);
      case "html": return height + textHeight(block.html.replace(/<[^>]*>/g, " ")) + 48;
    }
  }, 0);
}

/** 从原生正文取一条首页摘要，长章原文留到续页，表格保留表头与第一行的对应关系。 */
function openingSummary(section: TemplateDesign["sections"][number]) {
  const block = section.blocks[0];
  let text: string;
  switch (block.type) {
    case "paragraph": text = block.text; break;
    case "list": text = block.items[0]; break;
    case "entry": text = [block.title, block.bullets[0]].join(" · "); break;
    case "table": text = block.headers.map((label, index) => label + " " + block.rows[0][index]).join(" · "); break;
    case "skill": text = block.label; break;
    case "parallel": text = block.items.map(i => typeof i === "string" ? i : i.label).join(" · "); break;
    case "html": text = block.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(); break;
  }
  const excerpt = Array.from(text);
  return ["## " + escapeText(section.title), escapeText(excerpt.length > 100 ? excerpt.slice(0, 99).join("") + "…" : text)].join("\n\n");
}

/** 校验模型或 MCP 传入的设计，返回可在 Moge 纸面与可视化编辑器使用的草稿。
 * @param input 模型或 MCP 返回的结构化模板设计。
 * @param language 可选的界面请求语言，直接编译时从姓名和职业定位推断。
 * @returns 带 Markdown 正文和校验后纸面外观的可编辑草稿。
 */
export function compileResumeTemplate(input: unknown, language?: "zh-CN" | "en"): GeneratedResumeTemplate {
  const design = templateDesignSchema.parse(input);
  const twoColumns = design.layout === "two";
  const splitCover = design.layout === "splitCover";
  const { artDirection, headerStyle, headingAccent = "theme", sidebarWidth, theme: themeId, baseCss = "", paperDecorations, paperBackgroundSvg, ...settings } = design.appearance;
  const plainHeader = headerStyle === "plain";
  const direction = artDirection && templateArtDirections[artDirection];
  // 只有实际双栏方案使用双栏主题，避免默认纸面再次自动分栏。
  const theme = themes.find(({ id }) => id === (themeId === "columns" && !twoColumns ? "moge" : themeId))!;
  const sections = design.sections.map(({ title, blocks, column, position }) => {
    let text: string;
    try {
      text = ["## " + escapeText(title), ...blocks.map(formatBlock)].join("\n\n");
    } catch (error) {
      if (error instanceof TemplateCompilationError) throw new TemplateCompilationError("「" + title + "」：" + error.message);
      throw error;
    }
    // 项目条目和表格除了文字还需要标题、行间距和单元格空间。
    const weight = text.length + blocks.filter(({ type }) => type === "entry" || type === "table").length * 240;
    return { column, text, weight, position };
  });
  // 从全部章节挑选可扫读的信息，经历与项目按原顺序在栏后自然流排。
  let continuation: typeof sections = [];
  let opening: typeof sections = [];
  if (splitCover) {
    const paper = getPaperSize(settings.paperSize);
    const padding = settings.pagePadding ?? 48;
    const safeWidth = (paper.width - 2 * padding - 40) * Math.min(sidebarWidth ?? 34, 100 - (sidebarWidth ?? 34)) / 100;
    const heightBudget = (paper.height - (direction?.contentTop ?? 260) - padding) / 3;
    const shortTitle = /简介|摘要|概览|技能|专长|资格|证书|语言|教育|联系|summary|profile|skills?|education|certifications?|languages?/i;
    const candidates = design.sections.map((section, index) => {
      const height = estimateSectionHeight(section, safeWidth, settings.fontSize ?? 12, settings.lineHeight ?? 1.7);
      const overview = shortTitle.test(section.title);
      const detailed = section.blocks.some(block => ["entry", "html", "table"].includes(block.type))
        || /经历|项目|案例|experience|projects?|case stud/i.test(section.title);
      const compact = height <= heightBudget && !detailed;
      return { index, compact, priority: compact ? (overview ? 0 : 1) : 2, height };
    }).sort((a, b) => a.priority - b.priority || a.height - b.height).slice(0, 2)
      .sort((a, b) => a.index - b.index);
    // 缺少独立短章时仅在栏内引用摘要，原生长条目完整保留在正文中。
    opening = candidates.map(({ index, compact }) => {
      if (compact) return sections[index];
      const text = openingSummary(design.sections[index]);
      return { ...sections[index], text, weight: text.length };
    });
    const used = new Set(candidates.filter(({ compact }) => compact).map(({ index }) => index));
    continuation = sections.filter((_, index) => !used.has(index));
  }
  // 整篇双栏沿用成对的有效栏位，缺项由已有的结构兜底补齐。
  const columns = splitCover ? assignColumns(opening, sidebarWidth) : twoColumns ? assignColumns(sections, sidebarWidth) : undefined;
  /** 按原章节顺序拼接编译后的正文。 */
  const joinSections = (items: typeof sections) => items.map(({ text }) => text).join("\n\n");
  const body = columns ? [formatColumnBlock(joinSections(columns.left), joinSections(columns.right)), joinSections(continuation)].filter(Boolean).join("\n\n") : joinSections(sections);
  const subtitle = design.contact && !plainHeader ? "**" + escapeText(design.subtitle) + "**" : escapeText(design.subtitle);
  // MCP 可直接编译设计；漏填格言时按履历语言补上可编辑的原生引用块。
  const english = language ? language === "en" : !/\p{Script=Han}/u.test(design.subtitle + design.heading);
  const motto = design.motto ?? (direction?.style === "motto" ? sampleTemplateMotto(english) : undefined);
  const quote = motto && "> " + escapeText(motto);
  // 线描字标横幅是页首第一块，保留原生引用节点和下方独立的姓名标题。
  const openingMotto = artDirection === "mottoStripe";
  const source = [openingMotto && quote, "# " + escapeText(design.heading), subtitle, design.contact && escapeText(design.contact),
    !openingMotto && quote, body].filter(Boolean).join("\n\n") + "\n";
  const accent = settings.color ?? (direction ? direction.accent : theme.color);
  const directionCss = artDirection ? createArtDirectionStyles(artDirection, accent, design.portrait !== false, english, false, plainHeader) : "";
  // 朴素页首沿用可编辑标题，移除主题可能自带的色带与边线，把字号留在正文层级附近。
  const plainHeaderCss = plainHeader ? `
    h1 { background: none; border: 0; border-block: 0; border-inline: 0; padding: 0; font-size: 2em; font-weight: 650; color: inherit; letter-spacing: 0; }
    .resume-section:has(> h1) > p { font-size: 1em; color: inherit; }
  ` : "";
  // 朴素页首只接收以正文章节节点为目标的模型规则，避免根、容器和通用段落规则装饰个人信息。
  const includeBodyRule = plainHeader ? (selector: string) => selector.split(",").every(part =>
    /^(?:h[2-6]|table|li|ul|ol|article|aside|blockquote|\.resume-two-column)(?:$|[\s.:#>+~\[])/i.test(part.trim())) : undefined;
  const generatedCss = recoverGeneratedPaperCss(baseCss, includeBodyRule);
  const baseline = createPaperBaseCss("", directionCss + "\n" + headingRules[headingAccent] + "\n" + plainHeaderCss);
  if (baseline === null) {
    throw new TemplateCompilationError("生成的纸面样式校验失败，请重试。");
  }
  /** 给纸面基线补充选择器优先级，包含纸面根节点。 */
  const scopeBaseCss = (css: string) => css.replace(/([^{}]+)\{/g, (_rule, selector: string) =>
    `.resume-paper:is(${selector.trim()}), .resume-paper :is(${selector.trim()}) {`);
  const combined = generatedCss ? createPaperBaseCss("", baseline + "\n" + generatedCss) : baseline;
  // 叠加时仍须满足编辑器校验和保存长度，无法应用的补充样式退回已校验基线。
  const scoped = combined === null ? "" : scopeBaseCss(combined);
  const scopedCss = combined !== null && scoped.length <= 12000 ? scoped : scopeBaseCss(baseline);
  // 集中线是该目录款的固定纸边构图，使用内置图形控制深度，防止生成的深色笔锋进入正文。
  const builtInSpeedLines = artDirection === "penBurst";
  const backgroundSvg = (builtInSpeedLines ? undefined : paperBackgroundSvg) ?? (
    artDirection && (builtInSpeedLines || !settings.paperBackground)
    ? createArtDirectionGraphic(artDirection, accent, settings.paperSize)
    : undefined);
  const appearance = paperAppearanceSchema.parse({
    color: accent,
    font: theme.id === "serif" ? "serif" : "sans",
    ...(direction && { paperColor: direction.paper, pagePadding: 48, lineHeight: 1.7, fontSize: 12 }),
    ...settings,
    ...(backgroundSvg && { paperBackground: compileGraphic(backgroundSvg) }),
    // 连续长页以纸宽约束背景，靠上定位，分页仍在每页绘制同一张背景。
    ...(builtInSpeedLines && { paperBackgroundStyle: { ...defaultPaperBackgroundStyle, fit: "contain", y: 0 } }),
    photo: design.portrait !== false ? samplePortraitPath : "",
    // 新生成照片沿用编辑器新添加照片的比例，并让原图保持宽高比。
    ...(design.portrait !== false && { photoScale: initialPhotoScale }),
    theme: theme.id,
    layout: theme.style,
    ...(columns && { sidebarWidth: columns.rightWidth }),
    templateBaseStyle: scopedCss ? "custom" : "preset",
    baseCss: scopedCss,
    // 装饰图标识仅在当前稿件内使用，编译结果在反复预览时保持一致。
    ...(paperDecorations && { paperDecorations: paperDecorations.map(({ svg, ...image }, index) => ({
      ...image, src: svg ? compileGraphic(svg) : image.src,
      name: image.name ?? "装饰图", id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    })) }),
  });
  if (design.layout === "free") {
    const paper = getPaperSize(appearance.paperSize);
    const keys = [...getSectionPlacementKeys(source)].filter(([start]) => source.startsWith("## ", start));
    // 模型偶尔把辅栏占比当作横坐标。仅修复新草稿中互相覆盖的双栏网格，整行章节独立保留。
    const groups = new Map<number, number>();
    for (const { position } of sections) {
      if (position && position.width < 0.8) groups.set(position.x, Math.max(groups.get(position.x) ?? 0, position.width));
    }
    const grid = [...groups].toSorted(([first], [second]) => first - second);
    const [left, right] = grid;
    const overlappingColumns = grid.length === 2 && right[0] - left[0] >= 0.1 && left[0] + left[1] > right[0];
    const padding = appearance.pagePadding / paper.width;
    const available = 1 - padding * 2 - 0.04;
    const leftWidth = overlappingColumns ? available * left[1] / (left[1] + right[1]) : 0;
    let nextY = direction ? direction.contentTop : 170;
    const spatialPlan = getSpatialComposition(artDirection);
    const slots = spatialPlan && getSpatialSlots(spatialPlan, sections.length, paper.width, appearance.pagePadding);
    let rowTop = nextY;
    const placed: { x: number; y: number; width: number; height: number }[] = [];
    appearance.sectionPositions = Object.fromEntries(sections.map((section, index) => {
      // 固定同排的基线，各格独立下沉；下一排越过前一排最高章节的底边。
      if (slots) {
        const slot = slots[index];
        if (slot.row !== slots[index - 1]?.row) rowTop = nextY;
        const y = rowTop + slot.drop;
        const height = estimateSectionHeight(design.sections[index], slot.width, appearance.fontSize, appearance.lineHeight);
        nextY = Math.max(nextY, y + height + 32);
        return [keys[index]?.[1], { x: slot.x / paper.width, y, widthPx: slot.width }] as const;
      }
      // 曲线构图为各阶段留出独立坐标，模型建议的普通网格不占用中间连线区。
      if (artDirection === "curveTimeline") {
        const lane = getTimelineLane(index, paper.width, appearance.pagePadding);
        const y = nextY;
        const height = estimateSectionHeight(design.sections[index], lane.width, appearance.fontSize, appearance.lineHeight);
        // 相邻章位于两侧可部分并排，同侧前一章的实际估高决定最小纵向间距。
        const previousOnSide = placed[index - 2];
        const top = Math.max(y, previousOnSide ? previousOnSide.y + previousOnSide.height + 28 : 0);
        placed.push({ x: lane.x / paper.width, width: lane.width / paper.width, y: top, height });
        nextY = top + Math.max(108, Math.ceil(height * 0.62));
        return [keys[index]?.[1], { x: lane.x / paper.width, y: top, widthPx: lane.width, timelineStop: true }] as const;
      }
      // 未指定坐标的章节顺序排列，仍使用可拖放的独立章节坐标。
      const position = { ...(section.position ?? {
        x: appearance.pagePadding / paper.width,
        y: nextY,
        width: 1 - 2 * appearance.pagePadding / paper.width,
      }) };
      // 艺术版头有固定的排版留白，正文坐标至少避开页首，避免模型沿用旧的 170px 起点。
      if (direction) position.y = Math.max(direction.contentTop, position.y);
      if (overlappingColumns && position.width < 0.8) {
        position.x = position.x === left[0] ? padding : padding + leftWidth + 0.04;
        position.width = position.x === padding ? leftWidth : available - leftWidth;
      }
      const height = estimateSectionHeight(design.sections[index], paper.width * position.width, appearance.fontSize, appearance.lineHeight);
      // 按章节顺序只修复重叠的初始坐标，左右互不相交的栏目仍能并排放置。
      for (const previous of placed.toSorted((first, second) => first.y - second.y)) {
        const horizontalOverlap = position.x < previous.x + previous.width - 0.005 && position.x + position.width > previous.x + 0.005;
        if (horizontalOverlap && position.y < previous.y + previous.height + 24 && position.y + height + 24 > previous.y) {
          position.y = previous.y + previous.height + 24;
        }
      }
      placed.push({ ...position, height });
      nextY = Math.max(nextY, position.y + height + 24);
      // 设计协议使用纸宽比例，编辑器拖放与导出实际读取像素宽度。
      return [keys[index]?.[1], { x: position.x, y: position.y, widthPx: Math.round(paper.width * position.width) }] as const;
    }).filter(([key]) => key !== undefined).map(([key, position]) => [key, { ...position, avoidOverlap: true as const }]));
  }
  const parser = markdownManager();
  const schema = documentSchema();
  const document = schema.nodeFromJSON(parser.parse(source));
  document.check();
  // 往返一致也可能保留空标题或嵌套标题，生成稿只接收正文和栏内的有效履历标题。
  document.descendants((node, _offset, parent) => {
    if (node.type.name !== "heading") return;
    const level = node.attrs.level;
    const isDocumentHeading = parent === document;
    if (!node.textContent.trim() || level < 1 || level > 3 ||
      (!isDocumentHeading && (level === 1 || parent?.type.name !== "twoColumnLane"))) {
      throw new TemplateCompilationError("生成稿包含空标题或无效的章节层级，请重试。");
    }
  });
  const roundTrip = schema.nodeFromJSON(parser.parse(parser.serialize(document.toJSON())));
  if (!document.eq(roundTrip)) {
    // 报告第一个发生变化的章节，让工作台与 MCP 都能定位到需要调整的内容。
    const offset = document.content.findDiffStart(roundTrip.content) ?? 0;
    let location = "页首";
    document.nodesBetween(0, Math.min(offset + 1, document.content.size), (node) => {
      if (node.type.name === "heading" && node.attrs.level === 2) location = "「" + node.textContent + "」";
    });
    throw new TemplateCompilationError(location + "的正文在编辑器保存后发生变化，请调整该处的格式。");
  }
  return {
    name: design.name,
    markdown: source,
    appearance,
  };
}
