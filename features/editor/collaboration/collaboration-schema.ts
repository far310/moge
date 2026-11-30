import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { MarkdownManager } from "@tiptap/markdown";
import { MarkdownImage } from "../content/markdown-image";
import { resumeTableExtensions } from "@/features/editor/content/markdown-table";
import TextAlign from "@tiptap/extension-text-align";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import FindAndReplace from "@tiptap/extension-find-and-replace";
import { Selection, TrailingNode } from "@tiptap/extensions";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import {
  LayoutBlock,
  FlowColumnBlock,
  TwoColumnBlock,
  TwoColumnLane,
  MarkdownHardBreak,
  MarkdownHeading,
  MarkdownParagraph,
  MarkdownTextAlign,
  MarkdownUnderline,
  RawHtml,
} from "../content/tiptap-extensions";
import { MarkdownInlineHtml } from "../content/markdown-inline-html";
import { ParallelLayoutNode } from "../content/parallel-layout-node";
import { SkillProgressLevel, SkillProgressLabel, SkillProgressNode } from "../content/skill-progress-node";
import { ResumeIconNode } from "../content/resume-icon-node";
import { ImageUploadNodeSchema } from "../content/image-upload-node";
import { MarkdownHighlight, MarkdownTextColor } from "../content/markdown-text-colors";
import { MarkdownTextFont } from "../content/markdown-text-font";
import { MarkdownTextSize } from "../content/markdown-text-size";
import { MarkdownListItem, MarkdownOrderedList } from "../content/markdown-ordered-list";
/** 提供协作编辑与云端 Markdown 投影共用的内容扩展。 */
export function contentExtensions() {
  return [
    // 仅替换 Markdown 转换逻辑，协作仍使用原有的 hardBreak 节点。
    StarterKit.configure({ underline: false, undoRedo: false, heading: false, paragraph: false, orderedList: false, listItem: false, hardBreak: false }),
    MarkdownHardBreak,
    MarkdownOrderedList,
    MarkdownListItem,
    MarkdownHeading,
    MarkdownParagraph,
    MarkdownTextAlign,
    MarkdownUnderline,
    LayoutBlock,
    FlowColumnBlock,
    TwoColumnLane,
    TwoColumnBlock,
    // 并排布局和单格正文共用协作及 Markdown 投影。
    ParallelLayoutNode,
    RawHtml,
    MarkdownInlineHtml,
    ResumeIconNode,
    SkillProgressNode,
    SkillProgressLabel,
    SkillProgressLevel,
    MarkdownImage.configure({ allowBase64: true }),
    ...resumeTableExtensions(),
    TextAlign.configure({ types: ["heading", "paragraph"] }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Superscript,
    Subscript,
    FindAndReplace.configure({ searchDebounceMs: 300 }),
    Selection,
    TrailingNode,
    ImageUploadNodeSchema,
    // 协作客户端、服务端与 Markdown 投影统一保留文字颜色和局部字体。
    MarkdownTextColor,
    MarkdownHighlight,
    MarkdownTextFont,
    MarkdownTextSize,
  ];
}
export const markdownManager = () =>
  new MarkdownManager({ extensions: contentExtensions() });
export const documentSchema = () => getSchema(contentExtensions());
