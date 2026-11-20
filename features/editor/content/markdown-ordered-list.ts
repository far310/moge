import { ListItem, OrderedList } from "@tiptap/extension-list";
import { resumeListHint, resumeNumbering } from "@/features/resume/markdown/list-numbering";

/** 保留官方列表 schema 和命令，写出通用 Markdown 能解析的数字项及样式提示。 */
export const MarkdownOrderedList = OrderedList.extend({
  renderHTML({ node, HTMLAttributes }) {
    // HTML 的 type 属性选择器不区分大小写；用白名单样式明确区分 A/a 和 I/i。
    const numbering = resumeNumbering.find(({ value }) => value === (node.attrs.type ?? "1"));
    return this.parent?.({ node, HTMLAttributes: numbering ? { ...HTMLAttributes, style: `list-style-type: ${numbering.style}` } : HTMLAttributes }) ?? ["ol", 0];
  },
  parseMarkdown(token, helpers) {
    const first = token.items?.[0];
    const block = first?.tokens?.[0];
    const [open, close, ...rest] = block?.tokens ?? [];
    const type = open?.type === "html" && close?.type === "html" && close.raw === "</span>"
      ? resumeListHint.exec(open.raw ?? "")?.[1] : undefined;
    if (!type || !first || !block) return this.parent?.(token, helpers) ?? [];
    // 去掉提示再交还官方解析器，起始编号和嵌套列表沿用原生结构。
    return this.parent?.({ ...token, typeMarker: type, items: [
      { ...first, tokens: [{ ...block, tokens: rest }, ...(first.tokens ?? []).slice(1)] },
      ...(token.items ?? []).slice(1),
    ] }, helpers) ?? [];
  },
});

/** 仅替换列表项的编号前缀，嵌套缩进与内容继续由官方序列化器生成。 */
export const MarkdownListItem = ListItem.extend({
  renderMarkdown(node, helpers, context) {
    const type = context.meta?.parentAttrs?.type;
    if (context.parentType !== "orderedList" || !/^[AaIi]$/.test(type ?? "")) return this.parent?.(node, helpers, context) ?? "";
    const text = this.parent?.(node, helpers, { ...context, meta: { ...context.meta, parentAttrs: { ...context.meta?.parentAttrs, type: null } } }) ?? "";
    // 首项附加样式提示；Markdown 和预览仍按标准数字列表解析所有项。
    return context.index === 0 ? text.replace(/^(\d+\.)(?: |(?=\n|$))/, `$1 <span data-resume-list="${type}"></span>`) : text;
  },
});
