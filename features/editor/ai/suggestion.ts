import type { JSONContent } from "@tiptap/core";
import { markdownManager } from "@/features/editor/collaboration/collaboration-schema";

const supportedNodes = new Set([
  "paragraph",
  "bulletList",
  "orderedList",
  "listItem",
  "blockquote",
  "hardBreak",
  "text",
]);
const textOnlyNodes = new Set([
  "taskList",
  "taskItem",
  "table",
  "tableRow",
  "tableHeader",
  "tableCell",
]);
const supportedMarks = new Set(["bold", "italic", "strike"]);
let manager: ReturnType<typeof markdownManager> | undefined;

/** 生成建议只接受已有的正文格式；外部资源、HTML 和自定义布局留给编辑器操作。 */
function safeNode(node: JSONContent): JSONContent | null {
  if (node.type === "text")
    return node.text
      ? {
          type: "text",
          text: node.text,
          marks: node.marks
            ?.filter(({ type }) => supportedMarks.has(type))
            .map(({ type }) => ({ type })),
        }
      : null;
  if (!node.type || (!supportedNodes.has(node.type) && node.type !== "heading"))
    return null;
  const content: JSONContent[] =
    node.content?.flatMap((child) => safeNode(child) ?? []) ?? [];
  if (node.type === "heading") {
    // 建议中的小标题用加粗段落，避免意外创建简历页眉或改变章节索引。
    return {
      type: "paragraph",
      content: content.map((child) =>
        child.type === "text" &&
        !child.marks?.some(({ type }) => type === "bold")
          ? { ...child, marks: [{ type: "bold" }, ...(child.marks ?? [])] }
          : child,
      ),
    };
  }
  if (node.type === "hardBreak") return { type: "hardBreak" };
  if (node.type !== "paragraph" && !content.length) return null;
  const start = node.attrs?.start;
  return {
    type: node.type,
    ...(node.type === "orderedList" && Number.isSafeInteger(start) && start > 1
      ? { attrs: { start } }
      : {}),
    content,
  };
}

/** 预览和写回使用同一份编辑器节点，多行内容可转为用于选区的单段纯文本。 */
export function readInlineSuggestion(raw: string) {
  manager ??= markdownManager();
  const source = raw.trim();
  // 模型偶尔为全文额外加 Markdown 围栏，去除外层包装后仍走结构白名单。
  const unwrapped =
    /^(`{3,})(?:markdown|md|text)?[ \t]*\r?\n([\s\S]*?)\r?\n\1$/i.exec(
      source,
    )?.[2] ?? source;
  const parsed = manager.parse(unwrapped).content ?? [];
  const blocks = parsed.flatMap((node) => safeNode(node) ?? []);
  /** 用块边界分隔句子，行内标记本身不参与拼接。 */
  function plain(node: JSONContent): string {
    if (node.type === "text") return node.text ?? "";
    if (node.type === "hardBreak") return " ";
    return (node.content ?? [])
      .map(plain)
      .join(node.type === "paragraph" ? "" : " ");
  }
  // 模型误加清单和表格时，选区模式只读其中的文字。
  function rewriteText(node: JSONContent): string {
    if (node.type && textOnlyNodes.has(node.type))
      return (node.content ?? []).map(rewriteText).join(" ");
    const safe = safeNode(node);
    return safe ? plain(safe) : "";
  }
  return {
    blocks,
    text: blocks.map(plain).join(" ").replace(/\s+/g, " ").trim(),
    rewrite: parsed.map(rewriteText).join(" ").replace(/\s+/g, " ").trim(),
    markdown: manager.serialize({ type: "doc", content: blocks }),
  };
}

/** 列表本身提供项目符号和编号，去掉模型额外添加的常见非 Markdown 列表前缀。 */
export function listItemRewrite(text: string) {
  return text.replace(
    /^(?:[•◦▪●]\s*|(?:\d{1,3}|[一二三四五六七八九十]+)[、．]\s*)/,
    "",
  );
}
