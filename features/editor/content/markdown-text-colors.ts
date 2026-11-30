import { readResumeTextSizeTag } from "@/features/resume/markdown/text-size";
import { Mark, type Attributes, type MarkdownTokenizer } from "@tiptap/core";
import Highlight from "@tiptap/extension-highlight";
import {
  normalizeResumeTextColor,
  readResumeColorTag,
  resumeColorTags,
  type ResumeTextColorKind,
} from "@/features/resume/markdown/text-colors";
import { readResumeFontTag } from "@/features/resume/markdown/text-fonts";

/** 查找匹配的闭合标签；同名下划线、字体和颜色标签可嵌套，代码和转义中的标签不是边界。 */
export function findInlineFormatEnd(content: string, tag: "span" | "mark" | "u") {
  const boundaries = /\\[\s\S]|(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)|<\/?(?:span|mark|u)\b[^>]*>/g;
  let depth = 1;
  for (const match of content.matchAll(boundaries)) {
    const value = match[0];
    if (value === `</${tag}>` && --depth === 0) return match.index;
    if ((tag === "u" && value === "<u>") || readResumeColorTag(value)?.tag === tag || (tag === "span" && (readResumeFontTag(value) || readResumeTextSizeTag(value)))) depth++;
  }
  return -1;
}

/** 读取固定属性的行内颜色标签，标签内继续按 Markdown 处理。 */
function colorTokenizer(name: string, kind: ResumeTextColorKind): MarkdownTokenizer {
  const { tag, attribute } = resumeColorTags[kind];
  const prefix = `<${tag} ${attribute}="`;
  const openingTag = new RegExp(`^${prefix}(#[\\da-fA-F]{6})">`);
  const closingTag = `</${tag}>`;
  return {
    name,
    level: "inline",
    start: (src) => src.indexOf(prefix),
    tokenize(src, _tokens, lexer) {
      const opening = openingTag.exec(src);
      if (!opening) return;
      const content = src.slice(opening[0].length);
      const end = findInlineFormatEnd(content, tag);
      if (end <= 0) return;
      return {
        type: name,
        raw: src.slice(0, opening[0].length + end + closingTag.length),
        color: opening[1].toLowerCase(),
        tokens: lexer.inlineTokens(content.slice(0, end)),
      };
    },
  };
}

/** 将经过校验的色值写入 Markdown，保留标签内的行内格式。 */
function renderColor(kind: ResumeTextColorKind, color: string, content: string) {
  const { tag, attribute } = resumeColorTags[kind];
  return `<${tag} ${attribute}="${color}">${content}</${tag}>`;
}

/** 在本地和协作编辑中保留字体颜色，HTML 粘贴仅接受项目的色值属性。 */
export const MarkdownTextColor = Mark.create({
  name: "resumeTextColor",
  addAttributes() {
    return { color: { default: null, rendered: false } };
  },
  parseHTML() {
    return [{
      tag: "span[data-resume-color]",
      getAttrs: (element) => {
        const color = normalizeResumeTextColor(element.getAttribute("data-resume-color"));
        return color ? { color } : false;
      },
    }];
  },
  renderHTML({ mark }) {
    const color = normalizeResumeTextColor(mark.attrs.color);
    return ["span", color ? { "data-resume-color": color, style: `color: ${color}` } : {}, 0];
  },
  markdownTokenizer: colorTokenizer("resumeTextColor", "text"),
  parseMarkdown(token, helpers) {
    return helpers.applyMark("resumeTextColor", helpers.parseInline(token.tokens || []), { color: token.color });
  },
  renderMarkdown(node, helpers) {
    const color = normalizeResumeTextColor(node.attrs?.color);
    const content = helpers.renderChildren(node);
    return color ? renderColor("text", color, content) : content;
  },
});

const backgroundTokenizer = colorTokenizer("highlight", "background");

/** 扩展原有高亮标记，使默认高亮继续支持 ==文字==，指定底色可往返保存。 */
export const MarkdownHighlight = Highlight.extend({
  addAttributes() {
    const attributes: Attributes = this.parent?.() ?? {};
    return {
      ...attributes,
      color: {
        ...attributes.color,
        parseHTML: (element) => normalizeResumeTextColor(element.getAttribute("data-resume-background"))
          ?? attributes.color?.parseHTML?.(element),
      },
    };
  },
  markdownTokenizer: {
    name: "highlight",
    level: "inline",
    start(src) {
      const legacy = src.indexOf("==");
      const colored = src.indexOf('<mark data-resume-background="');
      return legacy < 0 ? colored : colored < 0 ? legacy : Math.min(legacy, colored);
    },
    tokenize(src, tokens, lexer) {
      return backgroundTokenizer.tokenize(src, tokens, lexer) ?? Highlight.config.markdownTokenizer?.tokenize(src, tokens, lexer);
    },
  },
  parseMarkdown(token, helpers) {
    return helpers.applyMark("highlight", helpers.parseInline(token.tokens || []), { color: token.color ?? null });
  },
  renderMarkdown(node, helpers, context) {
    const color = normalizeResumeTextColor(node.attrs?.color);
    return color
      ? renderColor("background", color, helpers.renderChildren(node))
      : this.parent?.(node, helpers, context) ?? "";
  },
}).configure({ multicolor: true });
