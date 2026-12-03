import { paperCssProperty } from "../markdown/markdown";

/** 将纸面的实时参数对应到工作台中可直接调整的设置。 */
export const paperVariableNotes: Readonly<Record<string, string>> = {
  "--resume-color": "强调色，常用于章节标题、标题装饰和链接。",
  "--resume-paper-color": "纸张底色，影响整页背景。",
  "--resume-font": "整页的默认字体。部分版式会单独指定标题字体。",
  "--resume-size": "正文基准字号。以 em 表示的标题和间距会按此字号缩放。",
  "--resume-line": "默认行高倍数。值越大，同一段文字的各行越疏。",
  "--resume-left-ratio": "左栏占扣除栏距后宽度的比例。0.67 表示 67%，默认值来自「双栏比例」，单组双栏可通过纸面把手单独调整。",
  "--resume-column-gap": "双栏间距。栏宽比例可在纸面上拖动调整。",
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

/** 基础编辑只允许纸张排版属性和明确公开的纸张变量。纸型尺寸仍由纸型设置决定，display 可用于关闭照片绕排占位。 */
const baseProperty = /^(?:display|--resume-(?:color|paper-color|font|size|line|left-ratio|padding|column-gap)|background(?:-image|-position|-repeat|-size)?|border-(?:block|inline)(?:-start|-end)?(?:-(?:color|style|width))?)$/;

/** 检查选择器边界，防止未闭合的括号跳出生成的纸面作用域。 */
function isPaperSelector(selector: string) {
  if (!selector || !/^[-\w.*# >+~:()[\]="',\s]+$/.test(selector)) return false;
  const closing: string[] = [];
  for (const token of selector.matchAll(/"[^"]*"|'[^']*'|[()[\]"']/g)) {
    if (token[0] === "(") closing.push(")");
    else if (token[0] === "[") closing.push("]");
    else if (token[0].length === 1 && closing.pop() !== token[0]) return false;
  }
  return closing.length === 0;
}

/** 解析平铺的纸面规则，合并重复选择器的声明，保留首次出现的规则顺序。 */
function readRules(css: string, recoverDeclarations = false) {
  const rules = new Map<string, Map<string, string>>();
  const blocks = css.replace(/\/\*[\s\S]*?\*\//g, "").split("}");
  if (blocks.pop()?.trim()) return null;
  for (const block of blocks) {
    const [selectorText, body, extra] = block.split("{");
    if (body === undefined || extra !== undefined) return null;
    const selector = selectorText.trim();
    if (!isPaperSelector(selector)) {
      if (recoverDeclarations) continue;
      return null;
    }
    const declarations = rules.get(selector) ?? new Map<string, string>();
    for (const declaration of body.split(";")) {
      if (!declaration.trim()) continue;
      const match = declaration.match(/^\s*([\w-]+)\s*:\s*(.+?)\s*$/s);
      if (recoverDeclarations && (!match || !isEditablePaperBaseDeclaration(match[1], match[2]))) continue;
      if (!match) return null;
      declarations.set(match[1], match[2]);
    }
    rules.set(selector, declarations);
  }
  return rules;
}

type PaperRules = NonNullable<ReturnType<typeof readRules>>;

/** 判断基础样式是否允许该属性，供规则校验和源码补全共用。 */
export function isEditablePaperBaseProperty(property: string) {
  return paperCssProperty.test(property) || baseProperty.test(property);
}

/** 纸面可引用随平台发布的透明 PNG 装饰，路径限定在专用静态目录。 */
const paperDecoration = /^url\((['"]?)(\/templates\/decorations\/[a-z0-9-]+\.png)\1\)(?:,\s*(.+))?$/s;

/** 限制持久化样式使用静态值、纸张变量或专用装饰图，防止加载外部资源。 */
export function isEditablePaperBaseDeclaration(property: string, value: string) {
  // 首层只可引用本地装饰。第二层继续按既有静态渐变规则校验。
  const decoration = property === "background-image" && paperDecoration.exec(value);
  if (decoration && !decoration[3]) return true;
  const staticValue = decoration ? decoration[3] : value;
  return isEditablePaperBaseProperty(property) &&
    /^[-\w\s.,%#()+*/'"]+$/.test(staticValue) &&
    [...staticValue.matchAll(/([\w-]+)\s*\(/g)].every(([, name]) =>
      /^(?:rgb|rgba|hsl|hsla|oklch|oklab|color|color-mix|calc|min|max|clamp|var|(?:repeating-)?(?:linear|radial|conic)-gradient)$/i.test(name)) &&
    [...staticValue.matchAll(/var\s*\(([^),]*)/gi)].every(([, name]) => name.trim().startsWith("--resume-"));
}

/** 将规则逐条格式化，给常见元素和变量保留直接修改时需要的提示。 */
function formatRules(rules: PaperRules, annotate = false) {
  return Array.from(rules, ([selector, declarations]) => {
    const target = selector.replace(/\.(?:resume-paper|theme-[\w-]+)\s+/g, "");
    const note = annotate
      ? themeHeadingNotes[selector] ?? ruleNotes.find(([pattern]) => pattern.test(target))?.[1]
      : undefined;
    const lines = Array.from(declarations, ([property, value]) => {
      const hint = annotate ? paperVariableNotes[property] : undefined;
      return (hint ? `  /* ${hint} */\n` : "") + `  ${property}: ${value};`;
    });
    return (note ? `/* ${note} */\n` : "") + `${selector} {\n${lines.join("\n")}\n}`;
  }).join("\n\n");
}

/** 提取当前纸面的可编辑声明。草稿规则与当前版式规则排在通用规则之前。 */
export function readPaperStyles(paper?: HTMLElement | null, saved = "") {
  const defaults: PaperRules = new Map();
  const variantSelectors = new Set<string>();
  if (paper) {
    // 用纸面标记定位内置模板规则，尚未在当前原稿出现的元素也可提前修改。
    const variant = paper.dataset.paperVariant;
    defaults.set(".resume-paper", new Map(Array.from(paper.style).flatMap((property) => {
      const value = paper.style.getPropertyValue(property).trim();
      return isEditablePaperBaseDeclaration(property, value) ? [[property, value]] : [];
    })));
    for (const sheet of document.styleSheets) {
      if (sheet.ownerNode instanceof Element && sheet.ownerNode.closest(".resume-paper")) continue;
      let entries: CSSRuleList;
      try {
        entries = sheet.cssRules;
      } catch {
        // 跨域样式表无法读取，继续收集本站的纸面样式。
        continue;
      }
      for (const rule of entries) {
        if (!(rule instanceof CSSStyleRule) || !isPaperSelector(rule.selectorText) || !/\.(?:resume-|theme-)/.test(rule.selectorText)) continue;
        // 编辑把手和拖放反馈只属于工作台，不能写进模板。
        if (/resume-design|paper-drop|paper-(?:resize|column)-handle|resume-column-resizer|parallel-resizer|resume-photo-(?:resize|control)/.test(rule.selectorText)) continue;
        const isVariantRule = variant && Array.from(
          rule.selectorText.matchAll(/\[data-paper-variant\s*=\s*['"]?([\w-]+)['"]?\]/g),
          ([, name]) => name,
        ).includes(variant);
        // 伪元素没有可供工作台描边的纸面节点，仍由模板 CSS 文件维护。
        if (isVariantRule && rule.selectorText.includes("::")) continue;
        if (!isVariantRule && !paper.matches(rule.selectorText) && !paper.querySelector(rule.selectorText)) continue;
        const declarations = defaults.get(rule.selectorText) ?? new Map<string, string>();
        for (const property of rule.style) {
          const value = rule.style.getPropertyValue(property).trim();
          if (!rule.style.getPropertyPriority(property) && isEditablePaperBaseDeclaration(property, value)) {
            declarations.set(property, value);
          }
        }
        if (!declarations.size) continue;
        defaults.set(rule.selectorText, declarations);
        if (isVariantRule) variantSelectors.add(rule.selectorText);
      }
    }
  }
  const edited: PaperRules = new Map();
  const savedRules = readRules(saved);
  for (const [selector, declarations] of savedRules ?? []) {
    edited.set(selector, new Map([...(defaults.get(selector) ?? []), ...declarations]));
  }
  for (const selector of variantSelectors) {
    if (!edited.has(selector)) edited.set(selector, defaults.get(selector)!);
  }
  // 基础规则仍可编辑，未覆盖的规则放在已保存规则之后。
  for (const [selector, declarations] of defaults) {
    if (!edited.has(selector)) edited.set(selector, declarations);
  }
  return {
    defaults: formatRules(defaults),
    source: formatRules(edited, true),
    hasTemplateBase: variantSelectors.size > 0 ||
      Array.from(savedRules?.values() ?? []).some((declarations) => declarations.size > 0),
  };
}

/** 仅保存与默认样式不同的声明。移除声明后，纸面恢复使用对应的默认规则。 */
export function createPaperBaseCss(defaults: string, draft: string) {
  const baseline = readRules(defaults);
  const rules = readRules(draft);
  if (!baseline || !rules) return null;
  for (const [selector, declarations] of rules) {
    for (const [property, value] of declarations) {
      if (baseline.get(selector)?.get(property) === value) {
        declarations.delete(property);
      } else if (!isEditablePaperBaseDeclaration(property, value) ||
        (typeof CSS !== "undefined" && !CSS.supports(property, value))) {
        return null;
      }
    }
    if (declarations.size && typeof CSS !== "undefined" && !CSS.supports(`selector(:is(${selector}))`)) return null;
    if (!declarations.size) rules.delete(selector);
  }
  return formatRules(rules);
}

/** 仅恢复 AI 写入的平铺规则。保留支持的声明，结构损坏时退回编译器自带样式。 */
export function recoverGeneratedPaperCss(source: string, includeSelector?: (selector: string) => boolean) {
  const rules = readRules(source, true);
  if (!rules) return "";
  for (const [selector, declarations] of rules) {
    if (!declarations.size || (includeSelector && !includeSelector(selector))) rules.delete(selector);
  }
  return formatRules(rules);
}

/** 给基础改动加纸面作用域。有证件照时收起内置版头插图，兼容已保存的外观。 */
export function scopePaperBaseCss(css: string, scope = ".resume-paper", hasPortrait = false) {
  return Array.from(readRules(css) ?? [], ([selector, declarations]) => {
    // 编译器只在独立版头和混排姓名行使用内置印版。正文、纸边和自定义图片沿用原样。
    const headerPrint = hasPortrait &&
      (selector.includes(".resume-section:has(h1):not(:has(.resume-two-column))") ||
        selector.includes(".resume-section:has(> .resume-two-column) > h1")) &&
      /^url\(["']?\/templates\/decorations\/print-[a-z]+\.png["']?\)$/.test(declarations.get("background-image") ?? "");
    if (headerPrint) {
      declarations.delete("background-image");
      // 221px 与 286px 分别是旧版无照和有照时的插图预留宽度。
      const padding = declarations.get("padding");
      if (padding) declarations.set("padding", padding.replace(/^(\d+px\s+)(?:221|286)px(?=\s)/, (_, top) => top + "164px"));
    }
    const safe = [...declarations].flatMap(([property, value]) => {
      if (!isEditablePaperBaseDeclaration(property, value)) return [];
      // 纸张参数来自行内变量，根节点上的同名变量需要覆盖其默认值。
      const priority = selector === ".resume-paper" && property.startsWith("--resume-") ? " !important" : "";
      return [`${property}:${value}${priority};`];
    });
    return safe.length ? `:is(${selector}):where(${scope}, ${scope} *){${safe.join("")}}` : "";
  }).join("\n");
}
