/** 将纸面的实时参数对应到工作台中可直接调整的设置。 */
const variableNotes: Readonly<Record<string, string>> = {
  "--resume-color": "强调色，常用于章节标题、标题装饰和链接。",
  "--resume-paper-color": "纸张底色，影响整页背景。",
  "--resume-width": "当前纸型在预览里的宽度。换纸型时自动更新。",
  "--resume-height": "当前纸型在预览里的最小高度。正文超出时纸面会继续延伸。",
  "--resume-print-width": "打印纸张的实际宽度，单位为毫米，随纸型变化。",
  "--resume-print-height": "打印纸张的实际高度，单位为毫米，随纸型变化。",
  "--resume-font": "整页的默认字体。部分版式会单独指定标题字体。",
  "--resume-size": "正文基准字号。以 em 表示的标题和间距会按此字号缩放。",
  "--resume-line": "默认行高倍数。值越大，同一段文字的各行越疏。",
  "--resume-left-ratio": "左栏占扣除栏距后宽度的比例。0.67 表示 67%，默认值来自「双栏比例」，单组双栏可通过纸面把手单独调整。",
  "--resume-padding": "页边留白，也用于证件照的默认定位。值越大，文字离纸边越远。",
};

/** 按选择器给常用纸面规则补充用途，具体子元素优先于整组说明。 */
const ruleNotes: ReadonlyArray<readonly [RegExp, string]> = [
  [/^\.resume-paper$/, "整张纸的默认外观。background 是底色，padding 是页边留白，color 是默认正文颜色。"],
  [/^\.resume-two-column\s+\[data-column/, "独立双栏各栏的内侧留白。"],
  [/^\.resume-two-column$/, "编辑器与纸面共用的独立双栏。栏位来自原稿，宽度由双栏比例决定，--resume-column-gap 调整栏间留白。"],
  [/^\.resume-flow-columns\b/, "旧版连续流排，按纸面高度自动换栏。"],
  [/^\.resume-paper\[data-section-columns\]$/, "原稿已有栏位时，纸面使用原稿中的栏位。"],
  [/\.resume-section-columns\b/, "兼容旧稿的章节栏位，宽度也由「双栏比例」控制。"],
  [/^\.theme-columns:not\(/, "兼容尚未保存栏位的旧模板，保留纸面的自动换栏。"],
  [/^\.resume-row > div$/, "此基础样式对左右布局的字号设置。"],
  [/^h1,\s*h2$/, "页首姓名和章节标题共用的字体设置。"],
  [/^h1$/, "页首姓名或一级标题。font-size 调大小，font-weight 调粗细，letter-spacing 调字距。"],
  [/^h2$/, "章节标题（如工作经历、教育经历）。border 调分隔线，margin 调标题上下留白，color 调文字颜色。"],
  [/^h3$/, "小标题（如公司或项目名称）。font-weight 调粗细，margin 调与相邻内容的距离。"],
  [/^> section:first-of-type > p:first-of-type$/, "页首第一段介绍（如求职意向）。这里调字号、文字颜色和下方留白。"],
  [/^p$/, "正文段落。margin 调段与段之间的距离，行内疏密用正文行高设置。"],
  [/^li\.task-list-item/, "清单勾选框及其对齐位置。"],
  [/^:is\(ul,\s*ol\)$|^li\b/, "项目符号和编号列表。缩进决定文字离标记多远，margin 调列表或各项的上下间距。"],
  [/^a\b|^\.resume-link\b/, "网页和邮箱等链接。color 调链接颜色，text-decoration 调下划线。"],
  [/^pre\b/, "代码块的底色、内边距和换行。"],
  [/^code$/, "行内代码的字号、底色和圆角。"],
  [/^strong$/, "正文加粗文字。font-weight 调强调程度。"],
  [/^\.resume-row > div:(?:last-child|nth-child\(2\))$/, "左右布局的右侧文字对齐方式。"],
  [/^\.resume-right$/, "设为右对齐的内容块。"],
  [/^\.resume-row$/, "左右布局（如左侧公司名、右侧日期）使用自己的比例与间距。"],
  [/^table\b.*tr:nth-child/, "表格隔行底色，用于区分相邻行。"],
  [/^table th$/, "表头。这里调底色、文字颜色和粗细。"],
  [/^table td\b/, "表格正文。这里调单元格分隔线或首列的文字粗细。"],
  [/^table\b/, "表格整体与单元格排版。border-radius 调外框圆角，padding 调单元格内的留白。"],
  [/\.resume-image-caption\b/, "图片下方的说明文字，可调对齐、字号和与图片的间隔。"],
  [/^img\b|^\.resume-captioned-image\b/, "正文插图的尺寸、对齐和图注布局。"],
  [/^blockquote$/, "引用段落。border-left 调左侧装饰线，padding-left 调文字与线的间距。"],
  [/^hr$/, "正文分隔线。border-top 调线的外观，margin 调上下留白。"],
  [/^mark$/, "高亮文字。background 调高亮底色。"],
  [/^\.resume-photo-space$/, "证件照的预留空间，防止正文与照片重叠。"],
  [/^\.resume-photo$/, "证件照。border-radius 调照片圆角，位置和大小也可在纸面直接调整。"],
  [/^\.resume-photo(?:\[|-)/, "证件照在工作台中的拖动或操作提示。"],
];

/** 版式对章节标题的特殊处理优先说明实际变化，其余规则沿用通用说明。 */
const themeHeadingNotes: Readonly<Record<string, string>> = {
  ".theme-minimal h2": "极简版式的章节标题。这里调细线颜色、字号和字距。",
  ".theme-line h2": "线条版式的章节标题。border-left 调左侧竖线，padding 调文字与竖线的距离。",
  ".theme-serif h2": "雅致版式的章节标题。border-block 调上下装饰线，letter-spacing 调字距。",
  ".theme-bold h2": "深色版式的章节标题。background 调色条底色，color 调标题文字颜色。",
};

/** 为浏览器返回的规则补注释，保留原始选择器、声明和层叠顺序。 */
function annotatePaperRule(rule: CSSStyleRule) {
  const { selectorText, cssText } = rule;
  const target = selectorText.replace(/\.(?:resume-paper|theme-[\w-]+)\s+/g, "");
  const headingNote = themeHeadingNotes[selectorText];
  if (headingNote) return `/* ${headingNote} */\n${cssText}`;

  const note = ruleNotes.find(([selector]) => selector.test(target))?.[1] ?? "";
  const theme = /^\.theme-/.test(selectorText) ? "所选版式的专属规则。" : "";
  return note || theme ? `/* ${theme}${note} */\n${cssText}` : cssText;
}

/** 读取当前纸面匹配的基础规则与实时变量，并生成用于设计参考的中文注释。 */
export function readPaperStyles(paper?: HTMLElement | null) {
  if (!paper) return "";
  const variables = Array.from(paper.style)
    .filter((key) => key.startsWith("--resume-"))
    .map((key) => {
      const declaration = `  ${key}: ${paper.style.getPropertyValue(key).trim()};`;
      return variableNotes[key] ? `  /* ${variableNotes[key]} */\n${declaration}` : declaration;
    });
  const rules: string[] = [];
  for (const sheet of document.styleSheets) {
    if (sheet.ownerNode instanceof Element && sheet.ownerNode.closest(".resume-paper")) continue;
    let entries: CSSRuleList;
    try {
      entries = sheet.cssRules;
    } catch {
      // 跨域字体和样式表不允许读取，不影响本站纸面规则。
      continue;
    }
    for (const rule of entries) {
      if (!(rule instanceof CSSStyleRule) || !/\.(?:resume-|theme-)/.test(rule.selectorText)) continue;
      // 编辑手柄只属于交互纸面，不纳入模板可覆盖的基础样式。
      if (/resume-design|paper-drop|paper-(?:resize|column)-handle|resume-column-resizer|parallel-resizer|resume-photo-(?:resize|control)/.test(rule.selectorText)) continue;
      if (paper.matches(rule.selectorText) || paper.querySelector(rule.selectorText)) {
        rules.push(annotatePaperRule(rule));
      }
    }
  }
  return [
    `/* 当前纸张参数，随工作台里的配色、字体、纸张和分栏设置更新。 */\n.resume-paper {\n${variables.join("\n\n")}\n}`,
    ...rules,
  ].join("\n\n");
}
