import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";
import { normalizeResumeImageUrl } from "./image";

/** 供可视化编辑和纸面共同使用的 HTML 结构，属性只接受明确支持的值。 */
export type ResumeHtmlElement = {
  tag: string;
  attrs: Record<string, string>;
  children: (ResumeHtmlElement | string)[];
};

/** 行内标签可以嵌在 Markdown 正文中，块级标签由 Markdown 的 HTML 块解析。 */
export const resumeInlineHtmlTags = new Set([
  "a", "abbr", "b", "br", "cite", "code", "del", "em", "i", "img", "ins",
  "kbd", "mark", "q", "s", "samp", "small", "span", "strong", "sub", "sup", "u", "var",
]);
const blockTags = new Set([
  "article", "aside", "blockquote", "caption", "dd", "details", "div", "dl", "dt",
  "figcaption", "figure", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "li", "ol",
  "p", "pre", "section", "summary", "table", "tbody", "td", "th", "thead", "tr", "ul",
]);
const hiddenTags = new Set(["script", "style", "template", "iframe", "object", "embed", "textarea"]);

/** 仅接收普通阅读链接和站内相对路径。 */
function readLink(value: string) {
  const url = value.trim();
  return url && !/[\u0000-\u0020\u007f\\]/.test(url) && (/^(?:https?:\/\/|mailto:|tel:)/i.test(url) || !/^[^/?#]*:/.test(url));
}

/** 返回完整 HTML 元素后的 Markdown 标题起点，未显式闭合的块沿用原解析规则。 */
export function markdownHeadingAfterHtml(source: string) {
  const tag = /^ {0,3}<([a-z][\w-]*)(?=[\s/>])/i.exec(source)?.[1].toLowerCase();
  if (!tag || !blockTags.has(tag)) return;
  // Markdown HTML 块在空行前结束，只检查可能被吞掉的这一段。
  const fragment = source.split(/\n[ \t]*\n/, 1)[0];
  if (!/\n {0,3}#{1,6}(?:[ \t]|$)/m.test(fragment)) return;
  const html = parseFragment(fragment, { sourceCodeLocationInfo: true });
  let end = 0;
  for (const child of html.childNodes) {
    if (child.nodeName === "#text" && "value" in child && !child.value.trim()) continue;
    if (!("tagName" in child) || (!child.sourceCodeLocation?.endTag && child.tagName !== "hr")) break;
    end = child.sourceCodeLocation?.endOffset ?? end;
    const boundary = /^[ \t]*\n(?= {0,3}#{1,6}(?:[ \t]|$))/m.exec(fragment.slice(end));
    if (boundary?.index === 0) return end + boundary[0].length;
  }
}

/** 解析片段并投影到可渲染结构，原稿仍保存原始 HTML 字符串。 */
export function readResumeHtml(raw: string): (ResumeHtmlElement | string)[] {
  /** 丢弃可执行内容及外部命名空间，限制嵌套深度以保护渲染调用栈。 */
  function read(node: DefaultTreeAdapterTypes.ChildNode, depth: number): (ResumeHtmlElement | string)[] {
    if (depth > 64) return [];
    if (node.nodeName === "#text" && "value" in node) return [node.value];
    if (!("tagName" in node) || node.namespaceURI !== "http://www.w3.org/1999/xhtml" || hiddenTags.has(node.tagName)) return [];
    const tag = node.tagName;
    const children = node.childNodes.flatMap((child) => read(child, depth + 1));
    if (!resumeInlineHtmlTags.has(tag) && !blockTags.has(tag)) return children;
    const attrs: Record<string, string> = {};
    for (const { name, value, namespace } of node.attrs) {
      if (namespace) continue;
      if (name === "title" || (tag === "img" && name === "alt")) attrs[name] = value;
      if (tag === "a" && name === "href" && readLink(value)) attrs.href = value.trim();
      if (tag === "img" && name === "src") {
        try {
          attrs.src = normalizeResumeImageUrl(value);
        } catch {
          // 忽略无效图片地址，其余内容仍可显示。
        }
      }
      if ((tag === "td" || tag === "th") && /^(?:colspan|rowspan)$/.test(name) && /^[1-9]\d?$/.test(value)) attrs[name] = value;
    }
    return [{ tag, attrs, children }];
  }
  return parseFragment(raw).childNodes.flatMap((node) => read(node, 0));
}
