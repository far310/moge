import { markdownLanguage } from "@codemirror/lang-markdown";
import { markdownHardBreakTag } from "@/features/resume/markdown/hard-break";

// 这些语法需要保留完整边界。普通段落可以按源码换行拆分，列表可以从相邻项之间拆分。
const indivisibleNodes = new Set([
  "FencedCode", "CodeBlock", "Table", "HTMLBlock", "Blockquote", "ListItem",
  "Link", "Image", "InlineCode", "StrongEmphasis", "Emphasis", "Strikethrough",
]);

/** 将已选源码按实际换行尽量均分，在代码、表格或多行格式内部不切分。 */
export function splitMarkdownColumns(text: string): [string, string] {
  const tree = markdownLanguage.parser.parse(text);
  const separator = new RegExp(`\\r?\\n(?:[ \\t]*\\r?\\n)*|${markdownHardBreakTag.source}`, "gi");
  const first = text.search(/\S/);
  const end = text.trimEnd().length;
  const breaks = Array.from(text.matchAll(separator)).filter((match) => {
    const from = match.index;
    const to = from + match[0].length;
    if (from <= first || to >= end) return false;
    for (let node = tree.resolveInner(from, 1); node.parent; node = node.parent) {
      if (from > node.from && to < node.to && indivisibleNodes.has(node.name)) return false;
    }
    return true;
  });
  const split = breaks[Math.floor(breaks.length / 2)];
  if (!split) return [text, "右侧内容"];
  return [text.slice(0, split.index), text.slice(split.index + split[0].length)];
}
