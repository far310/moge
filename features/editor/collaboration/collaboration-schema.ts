import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { MarkdownManager } from "@tiptap/markdown";
import Highlight from "@tiptap/extension-highlight";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import { LayoutBlock, MarkdownUnderline, RawHtml } from "../content/tiptap-extensions";
import { ResumeIconNode } from "../content/resume-icon-node";
export function contentExtensions() {
  return [
    StarterKit.configure({ underline: false, undoRedo: false }),
    MarkdownUnderline,
    LayoutBlock,
    RawHtml,
    ResumeIconNode,
    Image.configure({ allowBase64: true }),
    TableKit,
    Highlight,
  ];
}
export const markdownManager = () =>
  new MarkdownManager({ extensions: contentExtensions() });
export const documentSchema = () => getSchema(contentExtensions());
