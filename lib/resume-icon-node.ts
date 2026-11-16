import { Node } from "@tiptap/core";
import { resumeIconMap } from "./resume-icons";

// Shared schema and Markdown conversion; usable by server routes and the editor.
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
      if (
        !match ||
        !resumeIconMap[match[1].toLowerCase() as keyof typeof resumeIconMap]
      )
        return undefined;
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
