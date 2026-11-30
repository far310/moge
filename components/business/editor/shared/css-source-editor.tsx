"use client";

import { useLayoutEffect, useRef } from "react";
import { Button } from "@heroui/react";
import { Plus } from "lucide-react";
import { autocompletion, CompletionContext, startCompletion, type Completion, type CompletionResult } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { css, cssCompletionSource } from "@codemirror/lang-css";
import { bracketMatching, defaultHighlightStyle, indentOnInput, syntaxHighlighting, syntaxTree } from "@codemirror/language";
import { Annotation, Compartment, EditorState, Transaction } from "@codemirror/state";
import { EditorView, highlightActiveLine, keymap, lineNumbers, placeholder } from "@codemirror/view";
import { scopeCss, paperCssProperty } from "@/features/resume/markdown/markdown";
import { isEditablePaperBaseDeclaration, isEditablePaperBaseProperty, paperVariableNotes } from "@/features/resume/rendering/paper-styles";
import type { CssSourceProps } from "./css-source";

/** 标记切换模板、重置排版或远端同步带来的外部更新。 */
const externalUpdate = Annotation.define<boolean>();

/** 编辑区域独立滚动，边框和焦点状态沿用当前页面的主题。 */
const editorTheme = EditorView.theme({
  "&": {
    height: "100%",
    border: "1px solid var(--border)",
    borderRadius: "0.625rem",
    backgroundColor: "var(--surface)",
    color: "var(--foreground)",
    fontSize: "0.875rem",
  },
  "&.cm-focused": { outline: "2px solid var(--focus)", outlineOffset: "2px" },
  ".cm-scroller": { overflow: "auto", lineHeight: "1.6" },
  ".cm-content, .cm-gutter": { paddingBlock: "0.5rem" },
  ".cm-gutters": { backgroundColor: "var(--surface)", color: "var(--muted)", borderColor: "var(--border)" },
  ".cm-activeLine": { backgroundColor: "color-mix(in oklab, var(--accent) 6%, transparent)" },
  ".cm-placeholder": { color: "var(--muted)" },
  // 补全列表沿用当前编辑区的表面和选中颜色，兼容明暗主题。
  ".cm-tooltip.cm-tooltip-autocomplete": {
    backgroundColor: "var(--surface)",
    color: "var(--foreground)",
    border: "1px solid var(--border)",
    borderRadius: "0.5rem",
    boxShadow: "0 4px 16px color-mix(in oklab, var(--foreground) 16%, transparent)",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: "var(--accent)",
    color: "var(--accent-foreground)",
  },
});

/** 用纸面实际使用的选择器补全常见内容块。 */
const paperSelectors: readonly Completion[] = [
  { label: "h1", detail: "姓名或一级标题", type: "type" },
  { label: "h2", detail: "章节标题", type: "type", boost: 5 },
  { label: "h3", detail: "经历或小标题", type: "type" },
  { label: "p", detail: "正文段落", type: "type" },
  { label: "a", detail: "链接", type: "type" },
  { label: "strong", detail: "加粗文字", type: "type" },
  { label: "ul", detail: "无序列表", type: "type" },
  { label: "ol", detail: "有序列表", type: "type" },
  { label: "li", detail: "列表项", type: "type" },
  { label: "blockquote", detail: "引用段落", type: "type" },
  { label: "hr", detail: "分隔线", type: "type" },
  { label: "table", detail: "表格", type: "type" },
  { label: "th", detail: "表头", type: "type" },
  { label: "td", detail: "单元格", type: "type" },
  { label: "img", detail: "正文图片", type: "type" },
  { label: ".resume-paper", detail: "整张纸", type: "class", boost: 10 },
  { label: ".resume-row", detail: "左右布局", type: "class" },
  { label: ".resume-two-column", detail: "独立双栏", type: "class" },
  { label: '.resume-two-column [data-column="left"]', detail: "左栏", type: "class" },
  { label: '.resume-two-column [data-column="right"]', detail: "右栏", type: "class" },
  { label: ".resume-section", detail: "简历章节", type: "class" },
  { label: ".resume-page-header", detail: "页首", type: "class" },
  { label: ".resume-page-entry", detail: "经历条目", type: "class" },
  { label: ".resume-photo", detail: "证件照", type: "class" },
  { label: ".resume-captioned-image", detail: "正文图片容器", type: "class" },
  { label: ".resume-image-caption", detail: "图片说明", type: "class" },
  { label: ".resume-link", detail: "链接", type: "class" },
  { label: ".resume-icon-inline", detail: "行内图标", type: "class" },
  { label: ".resume-skill-progress", detail: "技能进度条", type: "class" },
  { label: ".resume-skill-progress-fill", detail: "技能进度填充", type: "class" },
];

/** 常用属性排在前面，空白声明处也可以直接选择。 */
const commonProperties = [
  "color", "background-color", "font-size", "font-family", "font-weight", "line-height",
  "letter-spacing", "text-align", "margin", "padding", "border", "border-radius",
  "background", "background-image", "display", "margin-block", "padding-inline", "border-bottom-color",
  "overflow-wrap", "word-break", "text-wrap",
];

/** 常用值按属性提供，字体名、数字和尺寸由 CSS 语言包以外的纸面词表补充。 */
const commonValues: Readonly<Record<string, readonly string[]>> = {
  "font-size": ["10px", "11px", "12px", "13px", "14px", "16px", "1em", "1.2em"],
  "font-weight": ["400", "500", "600", "650", "700", "800", "normal", "bold"],
  "line-height": ["1", "1.25", "1.4", "1.5", "1.65", "1.8", "2"],
  "font-family": ['"PingFang SC", sans-serif', '"Microsoft YaHei", sans-serif', "Arial, sans-serif", '"Noto Sans SC", sans-serif', 'Georgia, serif', "system-ui", "serif", "sans-serif", "monospace"],
  "text-align": ["left", "center", "right", "justify", "start", "end"],
  "text-wrap": ["wrap", "nowrap", "balance", "pretty", "stable"],
  "text-wrap-style": ["auto", "balance", "pretty", "stable"],
  "background-image": ["none", "linear-gradient(90deg, #ffffff, #f1f5f9)"],
  border: ["0", "1px solid #d1d5db", "1px dashed #64748b"],
  display: ["block", "inline-block", "flex", "grid", "none"],
  "--resume-left-ratio": ["0.3", "0.35", "0.4", "0.5", "0.6", "0.65", "0.7"],
};
const colorValues = ["#111827", "#334155", "#64748b", "#2563eb", "#ffffff", "currentColor", "transparent"];
const spacingValues = ["0", "2px", "4px", "6px", "8px", "12px", "16px", "24px", "0.5em", "1em"];
/** 边框缩写中的各个部分可独立补全，按浏览器语法校验组合。 */
const borderParts = [...spacingValues, ...colorValues, "solid", "dashed", "dotted", "double", "none"];

/** 对应纸面变量的取值类型，并提供常用排版属性可引用的变量。 */
const variableProperties: Readonly<Record<string, string>> = {
  "--resume-color": "color",
  "--resume-paper-color": "background-color",
  "--resume-font": "font-family",
  "--resume-size": "font-size",
  "--resume-line": "line-height",
  "--resume-column-gap": "padding",
  "--resume-padding": "padding",
};

/** 从语言包读取内置词表，在真实文档中的空声明和未完成的值里也能使用。 */
function readCssCatalog() {
  const doc = "h2 { color: red; }";
  const state = EditorState.create({ doc, extensions: [css()] });
  /** 按示例声明的语法位置获取对应词表。 */
  function labelsAt(position: number) {
    const result = cssCompletionSource(new CompletionContext(state, position, true));
    return result && "options" in result ? result.options.map(({ label }) => label) : [];
  }
  return {
    properties: labelsAt(doc.indexOf(":")),
    values: labelsAt(doc.indexOf(";")),
  };
}

let catalog: ReturnType<typeof readCssCatalog> | undefined;

/** 用已有的作用域校验过滤补全值，再检查浏览器是否支持该属性和值。 */
function supportsPaperValue(property: string, value: string, base: boolean) {
  return CSS.supports(variableProperties[property] ?? property, value) &&
    (base ? isEditablePaperBaseDeclaration(property, value) : Boolean(scopeCss(`h2 {${property}: ${value}}`)));
}

/** 为当前值补全单位或常用值，复合值按已有部分一起校验。 */
function completePaperValue(context: CompletionContext, property: string, valueStart: number, base: boolean, keywords: string[]): CompletionResult | null {
  const { state, pos } = context;
  const value = state.sliceDoc(valueStart, pos);
  const tail = state.sliceDoc(pos, state.doc.lineAt(pos).to);
  // var() 中只提供可引用的纸面变量，替换名称时保留原有右括号。
  const variable = base && value.match(/\bvar\(\s*(--[\w-]*|-)?$/i);
  if (variable) {
    return {
      from: pos - (variable[1]?.length ?? 0),
      to: pos + (tail.match(/^[\w-]*/)?.[0].length ?? 0),
      options: Object.entries(paperVariableNotes)
        .filter(([label]) => label !== property)
        .map(([label, note]) => ({ label, type: "variable", info: note })),
    };
  }
  if (/\([^)]*$/.test(value)) return null;
  const valueProperty = variableProperties[property] ?? property;
  // 字体列表中的引号是字体名的一部分，替换整段时也要消耗原有的闭合引号。
  const fontName = valueProperty === "font-family" ? value.match(/(?:^|,)\s*(["'][^"'\n]*)$/)?.[1] : undefined;
  const prefix = fontName ?? value.match(/[-#\w.%]+$/)?.[0] ?? "";
  const previous = value.slice(0, value.length - prefix.length);
  const numeric = prefix.match(/^(-?(?:\d+(?:\.\d*)?|\.\d+))[a-z%]*$/i);
  const color = /color$/.test(valueProperty) || valueProperty === "background";
  const spacing = /^(?:padding|margin|letter-spacing|word-spacing|text-indent)|(?:radius|width|thickness)$/.test(valueProperty);
  const border = /^border(?:-(?:top|right|bottom|left|block|inline)(?:-start|-end)?)?$/.test(valueProperty);
  const samples = [
    ...(previous.trim() && valueProperty === "border" ? [] : commonValues[valueProperty] ?? []),
    ...(color ? colorValues : spacing ? spacingValues : border ? borderParts : []),
  ];
  const variables = base && !property.startsWith("--")
    ? Object.entries(variableProperties)
      .filter(([name, mapped]) => mapped === valueProperty || (color && mapped.endsWith("color")) || (name === "--resume-padding" && spacing))
      .map(([name]) => `var(${name})`)
    : [];
  const units = numeric ? ["px", "em", "rem", "pt", "mm", "%"].map((unit) => numeric[1] + unit) : [];
  const preferred = new Set([...units, ...samples, ...variables]);
  // 字体和变量可接受任意标识符，由常用值提供词表，避免无关的 CSS 关键字淹没结果。
  const generic = valueProperty === "font-family" || valueProperty.startsWith("--")
    ? ["inherit", "initial", "unset"]
    : keywords;
  // 跟随正在输入的引号提供字体名。保留后续原有的字体回退列表。
  const labels = fontName
    ? new Set(samples.flatMap((sample) => {
      const name = sample.match(/^"([^"]+)"(?:,|$)/)?.[1];
      return name ? [fontName[0] + name + fontName[0]] : [];
    }))
    : new Set([...preferred, ...generic]);
  const suffix = fontName
    ? tail.match(/^[^"'\n;,}]*(?:["'])?/)?.[0]
    : tail.match(/^[-#\w.%]*/)?.[0];
  return {
    from: pos - prefix.length,
    to: pos + (suffix?.length ?? 0),
    options: [...labels]
      .filter((label) => supportsPaperValue(property, (previous + label).trim(), base))
      .map((label) => ({ label, type: "constant", boost: preferred.has(label) ? 10 : 0 })),
    // 数字或复合值改变时重新取词，确保单位建议与当前数字一致。
  };
}

/** 复用语言包的建议，补齐不完整规则中的属性、属性值、单位和纸面变量。 */
function completePaperCss(context: CompletionContext, base: boolean): CompletionResult | null {
  const { state, pos } = context;
  if (state.readOnly) return null;
  const node = syntaxTree(state).resolveInner(pos, -1);
  if (node.name === "Comment") return null;
  catalog ??= readCssCatalog();

  // 输入冒号、分号或空格时，解析器可能把光标放在前一条声明的外面。
  let declaration = node;
  while (declaration.parent && !["Declaration", "Block", "StyleSheet"].includes(declaration.name)) {
    declaration = declaration.parent;
  }
  const prior = declaration.name === "Block" ? declaration.childBefore(pos) : null;
  if (prior?.name === "Declaration") declaration = prior;
  const propertyNode = declaration.name === "Declaration"
    ? declaration.getChild("PropertyName") ?? declaration.getChild("VariableName")
    : null;
  const colon = propertyNode && declaration.getChild(":");
  const property = propertyNode ? state.sliceDoc(propertyNode.from, propertyNode.to).toLowerCase() : "";
  const word = context.matchBefore(/[.#]?[\w-]+$|[.#]$/);
  // 未写冒号的属性可能被解析为 TagName，节点范围会吞进尾随空白。
  // 补全只匹配并替换光标所在的标识符，避免换行过滤掉所有候选。
  const identifierEnd = pos + (state.sliceDoc(pos, state.doc.lineAt(pos).to).match(/^[-\w]+/)?.[0].length ?? 0);
  const propertyAllowed = base ? isEditablePaperBaseProperty : (name: string) => paperCssProperty.test(name);

  if (colon && pos >= colon.to) {
    // 普通字符串保持原文，字体族允许在引号内继续补全。
    if (node.name === "StringLiteral" && (variableProperties[property] ?? property) !== "font-family") return null;
    return propertyAllowed(property) ? completePaperValue(context, property, colon.to, base, catalog.values) : null;
  }
  if (node.name === "StringLiteral") return null;

  if (declaration.name === "Block" || declaration.name === "Declaration") {
    const labels = new Set([...commonProperties, ...catalog.properties, ...Object.keys(paperVariableNotes)]);
    // 编辑已有属性时替换完整名称，并保留后面的冒号和值。
    return {
      from: propertyNode ? propertyNode.from : word?.from ?? pos,
      to: propertyNode?.to ?? identifierEnd,
      options: [...labels].filter(propertyAllowed).map((label) => ({
        label, type: "property", apply: colon ? label : label + ": ", boost: commonProperties.includes(label) ? 5 : 0,
      })),
      validFor: /^[-\w]*$/,
    };
  }

  // 两个编辑区均可匹配纸张根节点，属性选择器需使用基础样式。
  if (!word && !context.explicit) return null;
  for (let selector = node; selector.parent && selector.name !== "RuleSet"; selector = selector.parent) {
    if (/^(?:AttributeSelector|PseudoClassSelector|PseudoElementSelector|AtRule|AtKeyword)$/.test(selector.name)) return null;
  }
  const selectors = paperSelectors.filter(({ label }) => base || !label.includes("["));
  return {
    from: word?.from ?? pos,
    to: identifierEnd,
    options: word?.text.startsWith(".") ? selectors.filter(({ type }) => type === "class") : selectors,
    validFor: /^\.?[-\w]*$/,
  };
}

/** 配置输入权限，允许在只读状态下通过键盘聚焦和复制 CSS。 */
function cssPermissions(readOnly: boolean) {
  return [
    EditorState.readOnly.of(readOnly),
    EditorView.editable.of(!readOnly),
    EditorView.contentAttributes.of({
      tabindex: "0",
      "aria-readonly": String(readOnly),
    }),
  ];
}

/** 读取主光标所在的顶层规则，光标位于声明内时也返回完整选择器列表。 */
function readActiveSelector(state: EditorState) {
  const tree = syntaxTree(state);
  const position = state.selection.main.head;
  // 在规则的起止边界分别尝试两侧，覆盖行首和输入最后一个右括号的情况。
  for (const side of [-1, 1] as const) {
    let node = tree.resolveInner(position, side);
    while (node.parent && node.parent.name !== "StyleSheet") node = node.parent;
    const block = node.name === "RuleSet" ? node.getChild("Block") : null;
    if (block) return state.sliceDoc(node.from, block.from).replace(/\/\*[\s\S]*?\*\//g, "").trim();
  }
  return "";
}

/** 管理 CodeMirror 实例和补全，回传用户编辑及主光标对应的纸面选择器。 */
export function CssSourceEditor(props: Omit<CssSourceProps, "className">) {
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const latest = useRef(props);
  const permissions = useRef(new Compartment());
  const { value, readOnly = false } = props;

  useLayoutEffect(() => {
    latest.current = props;
  }, [props]);

  useLayoutEffect(() => {
    if (!host.current) return;
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: latest.current.value,
        extensions: [
          css(),
          // 使用 CodeMirror 的补全列表、键盘交互和历史事务。
          autocompletion({
            override: [(context) => completePaperCss(context, latest.current.styleKind === "base")],
            activateOnCompletion: (completion) => completion.type === "property" && typeof completion.apply === "string" && completion.apply.endsWith(": "),
            activateOnTypingDelay: 75,
            maxRenderedOptions: 24,
          }),
          syntaxHighlighting(defaultHighlightStyle),
          lineNumbers(),
          highlightActiveLine(),
          bracketMatching(),
          indentOnInput(),
          history(),
          keymap.of([...historyKeymap, ...defaultKeymap]),
          placeholder("h2 { letter-spacing: 2px; }"),
          EditorView.lineWrapping,
          editorTheme,
          permissions.current.of(cssPermissions(latest.current.readOnly ?? false)),
          EditorView.contentAttributes.of({
            "aria-label": latest.current.label ?? "自定义 CSS",
            "aria-multiline": "true",
            spellcheck: "false",
            autocapitalize: "off",
            autocorrect: "off",
          }),
          EditorState.transactionFilter.of((transaction) => {
            if (!transaction.docChanged || transaction.annotation(externalUpdate)) return transaction;
            if (transaction.startState.readOnly) return [];
            // 粘贴超出上限时保留原稿。历史草稿即使已超限，也能逐步删减。
            if (
              transaction.newDoc.length <= latest.current.maxLength ||
              transaction.newDoc.length < transaction.startState.doc.length
            ) return transaction;
            latest.current.onLimit();
            return [];
          }),
          EditorView.updateListener.of((update) => {
            if (update.transactions.some((transaction) => transaction.docChanged && !transaction.annotation(externalUpdate))) {
              latest.current.onChange(update.state.doc.toString());
            }
            // 长原稿可能分段解析，语法树补齐后也要同步当前规则。
            if (update.selectionSet || syntaxTree(update.state) !== syntaxTree(update.startState)) {
              latest.current.onSelectorChange?.(readActiveSelector(update.state));
            }
          }),
        ],
      }),
    });
    viewRef.current = view;
    latest.current.onSelectorChange?.(readActiveSelector(view.state));
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    // 输入回传通常已与编辑器同值。外部替换只同步内容，不写入本次编写历史。
    const view = viewRef.current;
    if (!view || view.state.doc.toString() === value) return;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: value },
      annotations: [externalUpdate.of(true), Transaction.addToHistory.of(false)],
    });
  }, [value]);

  useLayoutEffect(() => {
    // 连接状态和权限可以动态变化，更新配置时保留当前实例及光标。
    viewRef.current?.dispatch({ effects: permissions.current.reconfigure(cssPermissions(readOnly)) });
  }, [readOnly]);

  /** 在原稿末尾追加空规则并聚焦属性位置，让用户直接挑选要覆盖的样式。 */
  function addRule() {
    const view = viewRef.current;
    if (!view || view.state.readOnly) return;
    const previous = view.state.doc.toString();
    const from = previous.trim() ? previous.length : 0;
    const start = from ? `${previous.endsWith("\n") ? "\n" : "\n\n"}h2 {\n  ` : "h2 {\n  ";
    if (from + start.length + 2 > latest.current.maxLength) {
      latest.current.onLimit();
      return;
    }
    view.dispatch({
      changes: { from, to: view.state.doc.length, insert: start + "\n}" },
      selection: { anchor: from + start.length },
      scrollIntoView: true,
      userEvent: "input",
    });
    view.focus();
    startCompletion(view);
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {props.showAddRule && !readOnly && (
        <Button size="sm" variant="outline" className="shrink-0 self-start" onPress={addRule}>
          <Plus size={14} aria-hidden="true" />
          添加自定义规则
        </Button>
      )}
      <div ref={host} className="min-h-0 flex-1" />
    </div>
  );
}
