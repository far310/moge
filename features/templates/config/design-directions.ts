import { getTemplateComposition } from "./template-compositions";
import { getIllustratedPrint } from "./illustrated-prints";
import { templateArtDirections, type TemplateArtDirection } from "./template-art-catalog";
import { getPaperSize } from "@/features/resume/rendering/paper";
import { createMottoMasthead } from "./motto-masthead";
import { createPaperArtwork } from "./paper-artwork";

/** 提供现有编译器调用方使用的风格目录。 */
export { templateArtDirections, type TemplateArtDirection } from "./template-art-catalog";

/** 按 sRGB 相对亮度选择版头墨色，模型更换强调色后仍保留可读的明暗关系。 */
function relativeLuminance(color: string) {
  return [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
    const channel = parseInt(color.slice(1 + index * 2, 3 + index * 2), 16) / 255;
    return sum + weight * (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  }, 0);
}

/** 根据艺术方向、强调色和照片状态生成可编辑 CSS，版头兼容流排与自由布局的包装层。
 * @param id 新稿选择的艺术方向。
 * @param accent 标题与装饰使用的强调色。
 * @param hasPortrait 是否在版头为默认证件照留出文字空间。
 * @param english 是否使用英文装饰字标。
 * @param specimen 样张内嵌同一图形，便于独立缩略图加载。
 * @param plainHeader 是否省略姓名、定位、联系方式和照片的艺术方向装饰。
 * @returns 经过纸面范围约束前的艺术方向 CSS，格言气泡随引文行数增高。
 */
export function createArtDirectionStyles(id: TemplateArtDirection, accent: string, hasPortrait = true, english = false, specimen = false, plainHeader = false) {
  const direction = templateArtDirections[id];
  const family = "family" in direction ? direction.family : id;
  const gallery = family === "gallery";
  const swiss = family === "swiss";
  const editorial = family === "editorial";
  const bold = gallery || swiss;
  // 紧凑双栏里同一个 section 包含页首和整组正文，只有独立页首可以整块上色。
  const header = ".resume-section:has(h1):not(:has(.resume-two-column))";
  const mixedHeader = ".resume-section:has(> .resume-two-column)";
  const headerPaper = gallery ? direction.ink : swiss ? accent : direction.paper;
  // 对比同一个底色上的两种文字，尤其避免朱红版头上的浅色小字难以阅读。
  const backgroundLight = relativeLuminance(headerPaper);
  const darkHeader = (relativeLuminance("#F4F5E9") + 0.05) / (backgroundLight + 0.05)
    > (backgroundLight + 0.05) / (relativeLuminance(direction.ink) + 0.05);
  const accentContrast = (relativeLuminance(accent) + 0.05) / (relativeLuminance(direction.ink) + 0.05);
  const headerInk = gallery && accentContrast >= 3 ? accent : darkHeader ? "#FCFAF5" : direction.ink;
  const headerText = darkHeader ? "#F4F5E9" : direction.ink;
  // 照片按编辑器新添加比例放大后，版头右侧需容纳照片、浮动绕排间隔和文字留白。
  const defaultHeaderRightPadding = gallery || swiss ? 132 : family === "precision" ? 114 : 122;
  const headerRightPadding = hasPortrait ? 164 : defaultHeaderRightPadding;
  const mixedHeaderRightPadding = hasPortrait ? headerRightPadding : 124;
  // 构图决定页首的装订、分区和阅读轴；方向原有的字族、章节规则与几何细节继续叠加。
  const { frame: kind } = getTemplateComposition(id);
  const rule = `color-mix(in srgb, ${headerText} 26%, ${headerPaper})`;
  const tint = `color-mix(in srgb, ${headerText} 8%, ${headerPaper})`;
  const mastheads = {
    curveTimeline: { fill: headerPaper, edge: `border-top: 2px solid ${accent};`, inset: 0 },
    timeline: { fill: `radial-gradient(circle at 16px 50%, ${headerText} 0 6px, transparent 7px), linear-gradient(90deg, ${headerPaper} 15px, ${rule} 15px 17px, ${headerPaper} 17px)`, edge: "", inset: 46 },
    diptych: { fill: `linear-gradient(90deg, ${headerPaper} 0 66%, ${rule} 66% 66.5%, ${tint} 66.5%)`, edge: `border-block: 2px solid ${headerText};`, inset: 22 },
    storyboard: { fill: `repeating-linear-gradient(90deg, ${headerText} 0 12px, ${headerPaper} 12px 24px) top left / 100% 6px no-repeat, ${headerPaper}`, edge: `border-bottom: 9px solid ${headerText};`, inset: 28 },
    scorecard: { fill: `linear-gradient(140deg, ${headerPaper} 0 75%, ${tint} 75% 79%, ${headerPaper} 79% 82%, ${rule} 82% 87%, ${headerPaper} 87%)`, edge: `border-bottom: 2px solid ${headerText};`, inset: 20 },
    marginalia: { fill: `linear-gradient(90deg, ${tint} 0 12%, ${rule} 12% 12.3%, ${headerPaper} 12.3%)`, edge: "", inset: 98 },
    matrix: { fill: `linear-gradient(0deg, ${tint} 0 16px, ${headerPaper} 16px)`, edge: `border: 2px solid ${headerText}; border-left-width: 10px;`, inset: 20 },
    letter: { fill: headerPaper, edge: `border-top: 4px solid ${accent}; border-bottom: 1px solid ${rule};`, inset: 0 },
    poster: { fill: `linear-gradient(125deg, ${headerPaper} 0 72%, ${headerText} 72% 78%, ${headerPaper} 78%)`, edge: `border-bottom: 9px solid ${headerText};`, inset: 30 },
    index: { fill: `linear-gradient(90deg, ${rule} 0 12px, ${headerPaper} 12px 20px, ${rule} 20px 22px, ${headerPaper} 22px)`, edge: "", inset: 42 },
    ledger: { fill: `repeating-linear-gradient(0deg, ${headerPaper} 0 23px, ${tint} 23px 24px)`, edge: `border-block: 3px double ${headerText};`, inset: 16 },
    terminal: { fill: `linear-gradient(90deg, ${accent} 0 6px, ${headerPaper} 6px)`, edge: `border-top: 14px solid ${headerText}; border-bottom: 1px dashed ${rule};`, inset: 24 },
    feature: { fill: headerPaper, edge: `border-top: 8px solid ${headerText}; border-bottom: 4px double ${headerText};`, inset: 20 },
    thesis: { fill: headerPaper, edge: `border-bottom: 1px solid ${headerText};`, inset: 12 },
    field: { fill: `radial-gradient(ellipse at 100% 0%, ${rule} 0 16%, ${tint} 16% 32%, ${headerPaper} 32%)`, edge: `border-radius: 34px 0 34px 0; border: 1px solid ${rule};`, inset: 32 },
    gallery: { fill: `linear-gradient(90deg, ${headerPaper} 0 76%, ${tint} 76%)`, edge: `border-left: 12px solid ${accent};`, inset: 32 },
    binding: { fill: `linear-gradient(90deg, ${tint} 0 34px, ${rule} 34px 36px, ${headerPaper} 36px 41px, ${rule} 41px 42px, ${headerPaper} 42px)`, edge: "", inset: 64 },
    ticket: { fill: `radial-gradient(circle at 84% 50%, ${tint} 0 12%, ${headerPaper} 12%)`, edge: `border-block: 3px dashed ${headerText}; border-inline: 1px solid ${rule};`, inset: 24 },
    drawing: { fill: `repeating-linear-gradient(90deg, transparent 0 23px, ${tint} 23px 24px), repeating-linear-gradient(0deg, ${headerPaper} 0 23px, ${tint} 23px 24px)`, edge: `border: 2px solid ${headerText};`, inset: 22 },
  }[kind];
  // 实验印刷的纹理集中在版头右半部，左侧保留纯色文字区。
  const printedHeaders: Partial<Record<TemplateArtDirection, string>> = {
    moire: `repeating-radial-gradient(ellipse at 98% 130%, transparent 0 7px, ${rule} 8px 9px, transparent 10px 15px), repeating-radial-gradient(ellipse at 90% 118%, ${headerPaper} 0 8px, ${tint} 9px 10px, ${headerPaper} 11px 15px)`,
    contour: `repeating-radial-gradient(ellipse at 88% 110%, ${headerPaper} 0 13px, ${rule} 14px 15px, ${headerPaper} 16px 21px)`,
    oscilloscope: `repeating-linear-gradient(0deg, transparent 0 15px, ${rule} 16px 17px), repeating-linear-gradient(90deg, ${headerPaper} 0 15px, ${rule} 16px 17px)`,
    vanishing: `repeating-conic-gradient(from 220deg at 94% 80%, ${headerPaper} 0deg 9deg, ${rule} 10deg 11deg)`,
    prismPrint: `linear-gradient(130deg, transparent 50%, #63A8AA 50% 63%, transparent 63%), linear-gradient(40deg, ${headerPaper} 58%, #EBCB65 58% 78%, ${headerPaper} 78%)`,
    scanFilm: `repeating-linear-gradient(0deg, ${headerPaper} 0 5px, ${rule} 6px 7px)`,
  };
  const texture = printedHeaders[id];
  // 字标与人物图标独占左侧，气泡高度随可编辑引文增长。窄纸优先给文字保留宽度。
  const quote = ".resume-section:has(> h1) > blockquote";
  const masthead = `${specimen ? ".sample-page" : ".resume-paper"} > .resume-section:first-of-type > blockquote:first-child`;
  // 字标宽高比为 4:1，横幅的外层留白为单行气泡旁的完整字标留出至少 50px。
  const mastheadWidth = "min(43%, 200px)";
  const mastheadImage = id === "mottoStripe" && (specimen
    ? "data:image/svg+xml," + encodeURIComponent(createMottoMasthead(english))
    : `/templates/decorations/motto-masthead-${english ? "en" : "zh"}.png`);
  const mottoRules = direction.style === "motto" ? `
    ${quote} { margin: 14px 0 0; padding: 8px 16px 8px 14px; background: ${direction.paper}; border: 0; border-left: 3px solid ${direction.ink}; }
    ${quote} > p:first-of-type { color: ${direction.ink}; margin: 0; padding: 0; border: 0; font-family: ${direction.headingFont}; font-size: ${id === "mottoManifest" ? 22 : 15}px; line-height: 1.55; }
    ${id === "mottoStripe" ? `
      ${masthead} { margin: 0 0 16px; border: 0; padding: 7px 0 7px ${mastheadWidth}; background: transparent; background-image: url("${mastheadImage}"); background-size: ${mastheadWidth} auto; background-position: left center; background-repeat: no-repeat; }
      ${masthead} > p:first-of-type { background: #181818; color: #FFFFFF; margin: 0; border: 0; padding: 8px 13px; border-radius: 5px; font-family: ${direction.headingFont}; font-size: 13px; line-height: 1.65; overflow-wrap: anywhere; text-align: left; }
      ${hasPortrait ? `.resume-paper > .resume-section:first-of-type:is(:not(:has(h1)), :has(> .resume-two-column)) > blockquote:first-child { margin-right: ${headerRightPadding}px; }` : ""}
    ` : ""}
  ` : "";
  const headerBackground = texture ? `linear-gradient(90deg, ${headerPaper} 0 41%, transparent 70%), ${texture}` : mastheads.fill;
  // 版头保存可单独使用的印版规则，纸面渲染时根据实际照片状态确定是否使用。
  const illustrated = !!getIllustratedPrint(id);
  const printWidth = hasPortrait ? 118 : 195;
  const printRight = hasPortrait ? 154 : 12;
  const printSpace = printWidth + printRight + 14;
  const printCss = illustrated ? `background: ${headerPaper}; background-image: url("/templates/decorations/print-${id.toLowerCase()}.png"); background-size: ${printWidth}px auto; background-position: right ${printRight}px center; background-repeat: no-repeat;` : "";
  const headerEdge = illustrated ? `border-block-end: ${direction.style === "brutalist" ? 5 : 2}px solid ${headerText};` : mastheads.edge;
  const alignment = id === "playbill" || id === "steppedDeco" ? "center" : texture || illustrated ? "left" : kind === "thesis" ? "center" : kind === "feature" ? "right" : "left";
  const headerPadding = `${bold ? 32 : 22}px ${illustrated ? printSpace : hasPortrait ? headerRightPadding : alignment === "left" ? 32 : mastheads.inset}px ${bold ? 32 : 22}px ${illustrated ? 24 : mastheads.inset}px`;
  // 成果块跟随证据的阅读方式：海报突出数字，图纸留标注框，书页收作批注。
  const evidenceFrames = {
    curveTimeline: "border: 0; border-top: 1px solid currentColor; padding: 8px 0;",
    timeline: "border: 0; border-left: 2px solid currentColor; padding: 6px 18px;",
    diptych: "border: 0; border-block: 2px solid currentColor; padding: 8px 12px;",
    storyboard: "border: 2px solid currentColor; padding: 12px 14px;",
    scorecard: "border: 0; padding: 18px 24px;",
    marginalia: "border: 0; border-left: 4px solid currentColor; padding: 10px 16px;",
    matrix: "border: 1px solid currentColor; padding: 8px 14px;",
    letter: "border-left: 2px solid currentColor; padding: 6px 16px;",
    poster: "border: 0; border-top: 6px solid currentColor; padding: 14px 0;",
    index: "border: 0; border-left: 8px solid currentColor; padding: 8px 16px;",
    ledger: "border: 0; border-block: 3px double currentColor; padding: 8px 0;",
    terminal: "border: 1px dashed currentColor; padding: 12px 14px;",
    feature: "border: 0; border-block: 1px solid currentColor; padding: 14px 0; text-align: center;",
    thesis: "border: 0; border-top: 1px solid currentColor; padding: 12px 18px; text-align: center;",
    field: "border: 1px solid currentColor; border-radius: 16px 0 16px 0; padding: 12px 18px;",
    gallery: "border: 0; border-bottom: 5px solid currentColor; padding: 16px 20px;",
    binding: "border: 0; border-left: 4px double currentColor; padding: 6px 18px;",
    ticket: "border: 1px solid currentColor; border-right: 3px dashed currentColor; padding: 12px 16px;",
    drawing: "border: 2px solid currentColor; border-top: 6px double currentColor; padding: 8px 16px;",
  }[kind];
  // 保守方向通过可见的强调色面和章节标记建立层级，保留克制的排版节奏。
  const chapter = "chapter" in direction ? direction.chapter : editorial
    ? `display: block; border-left: 4px solid ${accent}; border-top: 1px solid color-mix(in srgb, ${accent} 42%, ${direction.paper}); border-bottom: 1px solid color-mix(in srgb, ${accent} 24%, ${direction.paper}); background: linear-gradient(90deg, color-mix(in srgb, ${accent} 9%, ${direction.paper}) 0 42%, transparent 42%); padding: 7px 12px 6px; color: ${direction.ink}; letter-spacing: 1.5px;`
    : family === "precision"
      ? `display: block; border-left: 3px solid ${accent}; border-top: 1px solid ${accent}; border-bottom: 1px solid color-mix(in srgb, ${accent} 34%, ${direction.paper}); background: color-mix(in srgb, ${accent} 6%, ${direction.paper}); padding: 7px 12px; color: ${direction.ink}; letter-spacing: 1.25px;`
      : gallery
        ? `display: table; background: ${direction.ink}; color: ${direction.paper}; border-left: 8px solid ${accent}; padding: 7px 12px; letter-spacing: 1.4px;`
        : `display: block; border-top: 3px solid ${direction.ink}; border-bottom: 1px solid ${direction.ink}; background: linear-gradient(90deg, ${accent} 0 20px, transparent 20px); padding: 8px 0 7px 34px; color: ${direction.ink}; letter-spacing: 1.25px;`;
  const columnGap = gallery || swiss ? 38 : editorial ? 34 : 40;
  const cardAccent = family === "precision" ? direction.ink : accent;
  const cardFill = gallery
    ? `color-mix(in srgb, ${accent} 9%, ${direction.paper})`
    : swiss
      ? `color-mix(in srgb, ${accent} 10%, ${direction.paper})`
      : `color-mix(in srgb, ${accent} 5%, ${direction.paper})`;
  // 为普通编辑器节点设置构图细节。日期节点、镜号、批注和对照单元格随正文一起换页。
  const bodyRules: Partial<Record<typeof kind, string>> = {
    curveTimeline: `h2 { display: block; font-family: Georgia, "Songti SC", serif; font-size: 19px; line-height: 1.25; color: ${accent}; border: 0; padding: 0; letter-spacing: 0; }
      h3 { margin: 8px 0 4px; }`,
    timeline: `h3 { padding: 4px 0 4px 25px; margin-bottom: 0; background: radial-gradient(circle at 7px 50%, ${direction.ink} 0 5px, transparent 6px); }
      h3 + p, h3 + p + ul { border-left: 2px solid ${direction.ink}; margin-left: 6px; padding-left: 17px; }`,
    diptych: `table th { text-align: left; border-bottom: 3px solid ${direction.ink}; }
      table th:first-child { background: ${direction.paper}; color: ${direction.ink}; }
      table td + td { border-left: 2px solid ${direction.ink}; font-weight: 600; }`,
    storyboard: `h3 { display: table; background: ${direction.ink}; color: ${direction.paper}; padding: 5px 12px; margin-bottom: 0; }
      h3 + p { padding: 8px 12px; border: 1px solid ${direction.ink}; }
      h3 + p + ul { margin-bottom: 22px; }`,
    scorecard: `.resume-section article { background: ${direction.ink}; }
      .resume-section article h4 { font-size: 52px; color: ${direction.paper}; letter-spacing: -2px; }
      .resume-section article p { color: ${direction.paper}; }`,
    marginalia: `blockquote { margin: 14px 0 18px 16px; padding: 10px 16px; border-left: 4px double ${direction.ink}; font-family: Georgia, serif; font-size: 15px; background: ${cardFill}; }`,
    matrix: `table th, table td { border: 1px solid ${direction.ink}; text-align: left; }
      table td:first-child { font-weight: 700; background: ${cardFill}; }
      table th:first-child { background: ${direction.paper}; color: ${direction.ink}; }`,
  };
  // 显式复位主题的底纹、左右装饰线及衬线继承，让新生成稿件只使用当前艺术方向。
  return `
    .resume-paper { color: ${direction.ink}; background: ${direction.paper}; }
    ${plainHeader ? "" : `h1 { font-family: ${direction.headingFont}; font-size: ${direction.nameSize}px; line-height: 1.04; font-weight: ${direction.nameWeight}; color: ${headerInk}; letter-spacing: ${gallery || swiss ? -2.5 : editorial ? -0.6 : -1}px; margin: 0 0 14px; }`}
    h2 { font-family: "PingFang SC", "Microsoft YaHei", sans-serif; font-size: ${bold ? 12 : 11}px; line-height: 1.5; font-weight: 800; text-transform: uppercase; border: 0; border-block: 0; border-inline: 0; background: none; border-radius: 0; margin: ${bold ? 32 : 28}px 0 14px; padding: 0; ${chapter} }
    h3 { font-family: "PingFang SC", "Microsoft YaHei", sans-serif; font-size: ${bold ? 15 : 14}px; line-height: 1.45; font-weight: 700; color: ${direction.ink}; margin: ${bold ? 20 : 17}px 0 5px; letter-spacing: ${gallery ? 0.1 : 0}px; }
    h3 + p { color: ${direction.muted}; font-size: 10.5px; margin: 0 0 10px; letter-spacing: ${gallery ? 0.4 : 0}px; }
    h3 + p strong { font-weight: 500; }
    p { margin: 0 0 10px; }
    ul, ol { margin: 9px 0 15px; padding-inline-start: ${bold ? 1.35 : 1.4}em; }
    li { margin: ${bold ? 6 : 5}px 0; padding-inline-start: 2px; }
    a, .resume-link { color: ${gallery ? direction.ink : accent}; text-decoration: ${gallery ? "underline" : "none"}; text-decoration-thickness: 1px; }
    ${plainHeader ? "" : `
    ${header} { background: ${headerBackground}; ${printCss} border: 0; ${headerEdge} padding: ${headerPadding}; text-align: ${alignment}; margin: 0 0 ${gallery || swiss ? 40 : 26}px; }
    ${header} h1 { border-bottom: ${bold ? 1 : 0}px solid ${headerText}; padding-bottom: ${bold ? 12 : 0}px; }
    ${header} p { color: ${headerText}; font-size: ${bold ? 11 : 10.5}px; line-height: 1.8; margin: 0 0 8px; }
    ${header} p:first-of-type { ${bold ? `border-left: 4px solid ${headerInk}; padding-left: 11px; letter-spacing: 1px;` : `letter-spacing: 0.35px;`} }
    ${header} p:nth-of-type(2) { font-size: 10px; letter-spacing: 0.45px; }
    ${header} p strong { font-size: ${bold ? 17 : 16}px; font-weight: 600; letter-spacing: ${bold ? 1.2 : 0.8}px; color: ${headerInk}; }
    ${header} a, ${header} .resume-link { color: ${headerText}; }
    ${mixedHeader} > h1 { background: ${headerBackground}; ${printCss} ${illustrated ? "background-size: auto 90%;" : ""} color: ${headerInk}; margin: 0; padding: 20px ${illustrated ? printSpace : hasPortrait ? mixedHeaderRightPadding : 24}px 8px ${illustrated ? 24 : mastheads.inset}px; text-align: ${alignment}; border-top: 3px solid ${accent}; }
    ${mixedHeader} > h1 ~ p { background: ${illustrated ? headerPaper : headerBackground}; color: ${headerText}; margin: 0; padding: 3px ${hasPortrait ? mixedHeaderRightPadding : 24}px 8px ${illustrated ? 24 : mastheads.inset}px; text-align: ${alignment}; }
    ${mixedHeader} > h1 ~ p strong { color: ${headerInk}; font-size: 16px; }
    ${mixedHeader} > h1 ~ p a { color: ${headerText}; }
    `}
    .resume-free-section > .resume-section > h2 { margin-top: 0; }
    .resume-free-section > h2 { margin-top: 0; }
    .resume-two-column, .resume-section-columns { --resume-column-gap: ${columnGap}px; }
    .resume-two-column [data-column="left"] { padding-right: ${bold ? 0 : 6}px; }
    .resume-two-column [data-column="right"] { padding-left: ${bold ? 18 : 6}px; }
    ${plainHeader ? "" : `.resume-photo { border: ${bold ? 5 : 3}px solid ${bold ? direction.paper : "#FFFFFF"}; border-radius: ${gallery ? 14 : 0}px; }`}
    table { border: 0; border-radius: 0; margin: 14px 0 18px; font-size: 11px; }
    table th { background: ${direction.ink}; color: ${direction.paper}; padding: 9px 10px; border-bottom: ${bold ? 4 : 2}px solid ${accent}; }
    table td { border-top: 1px solid color-mix(in srgb, ${direction.ink} 18%, ${direction.paper}); padding: 8px 10px; }
    table tbody tr:nth-child(even) td { background: color-mix(in srgb, ${direction.ink} 4%, ${direction.paper}); }
    code { background: ${cardFill}; color: ${direction.ink}; border-radius: 2px; }
    blockquote { border-left: ${bold ? 6 : 3}px solid ${cardAccent}; color: ${direction.ink}; }
    .resume-section article, .resume-section aside { ${evidenceFrames} margin: ${bold ? "14px 0 22px" : "12px 0 20px"}; background: ${cardFill}; }
    .resume-section article h4, .resume-section aside h4 { color: ${direction.ink}; font-size: ${kind === "poster" || kind === "gallery" ? 46 : bold ? 27 : 22}px; line-height: 1.2; font-weight: 700; margin: 0 0 7px; letter-spacing: ${gallery ? -0.4 : 0}px; }
    .resume-section article p, .resume-section aside p { margin: 0; }
    ${bodyRules[kind] ?? ""}
    ${mottoRules}
  `;
}

/** 从四边向偏心焦点绘制笔锋，按纸宽限制深度，适配切换纸型后的最小页边距。 */
function createPaperSpeedLines(width: number, height: number) {
  // 背景按 contain 显示，笔锋深度最多随纸宽放大到约 16px，给 24px 页边距留出空隙。
  const depth = width * .02;
  const edges = [
    { length: width, from: (n: number) => [n, 0], inward: [0, 1], tangent: [1, 0], focus: width * .73, distance: height * .37 },
    { length: height, from: (n: number) => [width, n], inward: [-1, 0], tangent: [0, 1], focus: height * .30, distance: width * .65 },
    { length: width, from: (n: number) => [n, height], inward: [0, -1], tangent: [1, 0], focus: width * .24, distance: height * .40 },
    { length: height, from: (n: number) => [0, n], inward: [1, 0], tangent: [0, 1], focus: height * .71, distance: width * .58 },
  ];
  const strokes = edges.flatMap(({ length, from, inward, tangent, focus, distance }, edge) => {
    const count = Math.round(length / 16);
    return Array.from({ length: count }, (_, index) => {
      const n = (index + .2 + (index * 7 % 9) / 17) * length / count;
      const [x, y] = from(n);
      const bold = (index + edge * 2) % 7 === 0;
      const reach = depth * (bold ? 1 : .27 + ((index * 13 + edge) % 19) / 28);
      const slant = (focus - n) * reach / distance;
      const [tx, ty] = tangent;
      const [ix, iy] = inward;
      const tip = [Math.round(x + tx * slant + ix * reach), Math.round(y + ty * slant + iy * reach)];
      const weight = bold ? 4 : .7 + index % 4 * .45;
      return `M${Math.round(x)} ${Math.round(y)}L${tip.join(" ")}l${(x + tx * weight - tip[0]).toFixed(1)} ${(y + ty * weight - tip[1]).toFixed(1)}z`;
    });
  });
  return `<svg viewBox='0 0 ${width} ${height}'><path d='${strokes.join("")}' fill='#151515'/></svg>`;
}

/** 为预览、工作台和导出绘制同一张纸的背景，按实际纸型重复到各页。 */
export function createArtDirectionGraphic(id: TemplateArtDirection, accent: string, paperSize?: string) {
  const direction = templateArtDirections[id];
  const { width, height } = getPaperSize(paperSize);
  if (id === "penBurst") return createPaperSpeedLines(width, height);
  const artwork = createPaperArtwork(id, accent, direction.ink, width, height);
  if (artwork) return artwork;
  if ("edge" in direction) {
    // 亮色方向在纸上使用深墨描边，避免续页图形消失在浅色纸面上。
    const stroke = relativeLuminance(accent) > 0.5 ? direction.ink : accent;
    return `<svg viewBox='0 0 794 1123'><path d='${direction.edge}' stroke='${stroke}' stroke-width='${direction.nameSize >= 60 ? 4 : 1.5}' fill='none'/></svg>`;
  }
  if (id === "editorial") {
    return `<svg viewBox='0 0 794 1123'><path d='M690 0h104v104' fill='none' stroke='${accent}' stroke-width='2' opacity='.55'/><path d='M48 1083H520' stroke='${direction.ink}' stroke-width='1'/><circle cx='724' cy='1082' r='28' fill='none' stroke='${accent}' stroke-width='1' opacity='.6'/></svg>`;
  }
  if (id === "precision") {
    return `<svg viewBox='0 0 794 1123'><path d='M650 0h144v144' fill='none' stroke='${accent}' stroke-width='2' opacity='.55'/><path d='M0 72H794' stroke='${accent}' stroke-width='1' opacity='.18'/><path d='M48 1083H610' stroke='${direction.ink}' stroke-width='1'/><path d='M704 1050v66M734 1050v66M764 1050v66' stroke='${accent}' stroke-width='1' opacity='.55'/></svg>`;
  }
  if (id === "swiss") {
    return `<svg viewBox='0 0 794 1123'><path d='M0 0H794V12H0Z' fill='${direction.ink}'/><path d='M0 0H180L0 180Z' fill='${accent}' opacity='.85'/><path d='M650 0H794V144L704 54Z' fill='${direction.ink}'/><path d='M0 970H110V1123H0Z' fill='${accent}'/><path d='M640 1123a154 154 0 0 1 154-154v154Z' fill='${direction.ink}'/><path d='M696 1123a97 97 0 0 1 97-97v97Z' fill='${accent}'/><path d='M48 1083H600' stroke='${direction.ink}' stroke-width='1'/></svg>`;
  }
  if (id === "gallery") {
    return `<svg viewBox='0 0 794 1123'><path d='M0 0H14V1123H0Z' fill='${direction.ink}'/><path d='M0 0H14V360H0Z' fill='${accent}'/><path d='M644 0H794V150L724 80Z' fill='${accent}' opacity='.8'/><path d='M730 408h64v470h-64Z' fill='${accent}' opacity='.18'/><circle cx='744' cy='1010' r='78' fill='none' stroke='${accent}' stroke-width='4' opacity='.72'/><path d='M636 1083h110v16H636Z' fill='${direction.ink}'/><circle cx='756' cy='1091' r='8' fill='${accent}'/><path d='M48 1083H592' stroke='${direction.ink}' stroke-width='1'/></svg>`;
  }
  return undefined;
}
