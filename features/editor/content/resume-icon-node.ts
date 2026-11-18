import { Node } from "@tiptap/core";
import { isResumeIconName } from "@/features/resume/config/icon-names";

/** 客户端编辑器和服务端共享的图标节点与 Markdown 转换。 */
export const ResumeIconNode = Node.create({
  name: "resumeIcon",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes() {
    return { name: { default: "email" } };
  },
  parseHTML() {
    return [
      {
        tag: "span[data-resume-icon]",
        getAttrs: (element) => ({
          name: (element as HTMLElement).dataset.resumeIcon,
        }),
      },
    ];
  },
  renderHTML({ node }) {
    return [
      "span",
      { "data-resume-icon": node.attrs.name, class: "resume-icon-placeholder" },
      `icon:${node.attrs.name}`,
    ];
  },
  markdownTokenizer: {
    name: "resumeIcon",
    level: "inline",
    start: (src) => src.indexOf("icon:"),
    tokenize(src) {
      const match = /^icon:([a-z0-9_-]+)/i.exec(src);
      // 保留既有可渲染集合；file 只是类型中预留的名称。
      if (!match || !isResumeIconName(match[1].toLowerCase())) return undefined;
      return {
        type: "resumeIcon",
        raw: match[0],
        name: match[1].toLowerCase(),
      };
    },
  },
  parseMarkdown(token) {
    return { type: "resumeIcon", attrs: { name: token.name } };
  },
  renderMarkdown(node) {
    return `icon:${node.attrs?.name || "email"}`;
  },
});
