/** 简历 Markdown 支持的段落和标题对齐值。 */
export const markdownAlignments = ["left", "center", "right", "justify"] as const;
/** 正文工具栏与 Markdown 序列化共用的对齐值。 */
export type MarkdownAlignment = (typeof markdownAlignments)[number];

/** 将围栏里的值限制在四种文本对齐方式内。 */
export function isMarkdownAlignment(value: unknown): value is MarkdownAlignment {
  return markdownAlignments.some((alignment) => alignment === value);
}

/** 识别对齐围栏的起止行。闭合标记与双栏围栏区分，二者可以组合。 */
export const markdownAlignmentOpening = /^::: align=(left|center|right|justify)[ \t]*$/;
export const markdownAlignmentClosing = /^::: endalign[ \t]*$/;

/** 匹配一个对齐块，包含起止行与正文，保留围栏之后的换行。 */
export const markdownAlignmentBlock = /^::: align=(left|center|right|justify)[ \t]*\n\n((?:(?!^::: align=)[\s\S])*?)\n\n::: endalign[ \t]*(?=\n|$)/m;

/** 写入可往返转换的对齐块，空行让普通 Markdown 解析器保留段落和标题结构。 */
export function formatAlignedMarkdown(content: string, alignment: MarkdownAlignment) {
  return `::: align=${alignment}\n\n${content || "&nbsp;"}\n\n::: endalign`;
}
