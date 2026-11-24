"use client";
import {
  useEditor,
  useEditorState,
  type Editor,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { wrapSelectionInLayout } from "@/features/editor/content/layout-selection";
import { Markdown } from "@tiptap/markdown";
import { MarkdownImage } from "@/features/editor/content/markdown-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { resumeTableExtensions } from "@/features/editor/content/markdown-table";
import TextAlign from "@tiptap/extension-text-align";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import FindAndReplace from "@tiptap/extension-find-and-replace";
import { Selection, TrailingNode } from "@tiptap/extensions";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import type * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { useEffect, useState, type ReactNode, type ComponentType } from "react";
import {
  LayoutBlock,
  isResumeOutlineNode,
  MarkdownHardBreak,
  MarkdownHeading,
  MarkdownParagraph,
  MarkdownTextAlign,
  MarkdownUnderline,
  RawHtml,
} from "@/features/editor/content/tiptap-extensions";
import { ResumeIconNode } from "@/components/business/resume/resume-icon-node";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { isResumeImageDataUrl, normalizeResumeImageUrl, resumeMarkdownLimit } from "@/features/resume/markdown/image";
import { Dialog } from "@/components/ui/overlay/dialog";
import { Button, TextField, Label, Input, FieldError } from "@heroui/react";
import { syncMarkdown } from "@/features/editor/content/markdown-sync";
import { MarkdownHighlight, MarkdownTextColor } from "@/features/editor/content/markdown-text-colors";
import { MarkdownTextFont } from "@/features/editor/content/markdown-text-font";
import { MarkdownListItem, MarkdownOrderedList } from "@/features/editor/content/markdown-ordered-list";
import { SimpleLayoutRows } from "../v2/template/simple-layout-rows";
import { ImageUploadNode } from "../v2/template/tiptap-node/image-upload-node";

/** 读取本地位图。大图压缩成适合存入 Markdown 的图片，尽量保留透明背景。 */
async function readInlineImage(file: File, _progress?: unknown, signal?: AbortSignal) {
  const source = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("图片读取失败"));
    reader.onerror = () => reject(new Error("图片读取失败"));
    reader.readAsDataURL(file);
  });
  signal?.throwIfAborted();
  if (!isResumeImageDataUrl(source)) throw new Error("请选择 PNG、JPEG、WebP 或其他位图格式");
  if (source.length <= 90_000) return source;

  const bitmap = await createImageBitmap(file);
  try {
    signal?.throwIfAborted();
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("当前浏览器无法压缩图片，请使用图片地址");
    for (const maxSide of [960, 640, 400, 240]) {
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const compressed = canvas.toDataURL("image/webp", 0.78);
      if (compressed.length <= 90_000 && isResumeImageDataUrl(compressed)) return compressed;
    }
    throw new Error("图片压缩后仍然过大，请使用图片地址");
  } finally {
    bitmap.close();
  }
}

/** 可视化模板共用现有编辑实例和简历工具操作。 */
export type VisualSurfaceProps = {
  editor: Editor | null;
  /** 可视化面板可见时启用面板快捷键。 */
  active: boolean;
  actions: Record<
    "heading1" | "heading2" | "bulletList" | "orderedList" | "blockquote" |
    "rule" | "break" | "table" | "image" | "layout",
    () => void
  >;
  end?: ReactNode;
};
/** 用于初始化正文的 Markdown 和可选协作会话，以及工作区回调。 */
export type RichEditorProps = {
  markdown: string;
  onChange: (value: string) => void;
  onReady?: (editor: Editor | null) => void;
  onActiveSectionChange?: (index: number) => void;
  toolbarEnd?: ReactNode;
  collaboration?: {
    doc: Y.Doc;
    provider?: HocuspocusProvider;
    user: { name: string; color: string };
  };
  editable?: boolean;
  active?: boolean;
  onSourceSync?: (value: string) => void;
  Surface: ComponentType<VisualSurfaceProps>;
};

/** 挂载可视化编辑器并接入本地 Markdown 或云端协作原稿。 */
export function RichEditor({
  markdown,
  onChange,
  onReady,
  onActiveSectionChange,
  toolbarEnd,
  collaboration,
  editable = true,
  active = true,
  onSourceSync,
  Surface,
}: RichEditorProps) {
  const notice = useNotice();
  const [insert, setInsert] = useState(false);
  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState("");
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        // 原生拖放由插件计算落点，指示线沿用块手柄的主题样式。
        dropcursor: { color: false, width: 2, class: "simple-native-drop" },
        underline: false,
        heading: false,
        paragraph: false,
        hardBreak: false,
        orderedList: false,
        listItem: false,
        ...(collaboration ? { undoRedo: false } : {}),
      }),
      Markdown,
      // 与云端使用相同的硬换行语法，Shift+Enter 仍调用 Tiptap 原有命令。
      MarkdownHardBreak,
      MarkdownOrderedList,
      MarkdownListItem,
      MarkdownParagraph,
      MarkdownHeading,
      MarkdownTextAlign,
      MarkdownUnderline,
      LayoutBlock,
      // 可视化分栏共用一行，原稿仍保留独立的 Markdown 围栏。
      SimpleLayoutRows,
      RawHtml,
      ResumeIconNode,
      // 图片节点提供触屏缩放把手，尺寸写入共用原稿。
      MarkdownImage.configure({
        allowBase64: true,
        resize: {
          enabled: true,
          directions: ["bottom-left", "bottom-right"],
          minWidth: 32,
        },
      }),
      // 官方 Simple Editor 工具栏和正文使用同一份文档 schema。
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Superscript,
      Subscript,
      FindAndReplace.configure({ searchDebounceMs: 300 }),
      Selection,
      TrailingNode,
      ImageUploadNode.configure({
        accept: "image/*",
        maxSize: 1024 * 1024,
        upload: readInlineImage,
        onError: (error) => notice(error.message),
      }),
      ...resumeTableExtensions(true),
      // 配色和局部字体随 Markdown 保存，与协作和预览使用相同格式。
      MarkdownTextColor,
      MarkdownHighlight,
      MarkdownTextFont,
      ...(collaboration
        ? [
            Collaboration.configure({
              document: collaboration.doc,
              field: "default",
            }),
            ...(collaboration.provider
              ? [
                  CollaborationCaret.configure({
                    provider: collaboration.provider,
                    user: collaboration.user,
                  }),
                ]
              : []),
          ]
        : []),
    ],
    ...(collaboration
      ? {}
      : { content: markdown, contentType: "markdown" as const }),
    immediatelyRender: false,
    editable,
    editorProps: {
      // 查找命令的滚动由搜索面板处理，避免 ProseMirror 另外滚回原正文选区。
      handleScrollToSelection: (view) => {
        const panel = view.dom.closest(".rich-scroll")?.querySelector(".simple-editor-search-panel[data-open='true']");
        return !!panel?.contains(document.activeElement);
      },
      attributes: {
        class: "rich-content simple-editor",
        "aria-label": "可视化简历编辑区",
        autocomplete: "off",
        autocorrect: "off",
        autocapitalize: "off",
      },
    },
    onUpdate: ({ editor, transaction }) => {
      if (!transaction.docChanged) return;
      if (!collaboration && active) onChange(editor.getMarkdown());
      else if (!active && !transaction.getMeta("markdownSource"))
        onSourceSync?.(editor.getMarkdown());
    },
    // 同时识别布局中的页眉锚点，保持编辑器和 Markdown 目录索引一致。
    onSelectionUpdate: ({ editor }) => {
      let index = -1;
      editor.state.doc.forEach((node, position) => {
        if (
          position <= editor.state.selection.from &&
          isResumeOutlineNode(node)
        )
          index++;
      });
      onActiveSectionChange?.(Math.max(0, index));
    },
  });
  useEditorState({ editor, selector: (ctx) => ctx.editor?.state });
  useEffect(() => {
    if (
      editor &&
      !collaboration &&
      editor.getMarkdown() !== markdown &&
      (!active || !editor.isFocused)
    )
      syncMarkdown(editor, markdown, false);
  }, [markdown, editor, collaboration, active]);
  useEffect(() => {
    editor?.setEditable(editable, false);
  }, [editor, editable]);
  useEffect(() => {
    onReady?.(editor);
    return () => onReady?.(null);
  }, [editor, onReady]);
  // 模板的块菜单和插入菜单共用这些正文操作。
  const actions: VisualSurfaceProps["actions"] = {
    heading1: () => {
      editor?.chain().focus().toggleHeading({ level: 1 }).run();
    },
    heading2: () => {
      editor?.chain().focus().toggleHeading({ level: 2 }).run();
    },
    bulletList: () => {
      editor?.chain().focus().toggleBulletList().run();
    },
    orderedList: () => {
      editor?.chain().focus().toggleOrderedList().run();
    },
    blockquote: () => {
      editor?.chain().focus().toggleBlockquote().run();
    },
    rule: () => {
      editor?.chain().focus().setHorizontalRule().run();
    },
    break: () => {
      editor?.chain().focus().setHardBreak().run();
    },
    table: () => {
      editor
        ?.chain()
        .focus()
        .insertTable({ rows: 3, cols: 2, withHeaderRow: true })
        .run();
    },
    image: () => {
      setUrl("");
      setUrlError("");
      setInsert(true);
    },
    /** 有选区时按正文行分配左右栏，空选区沿用普通双栏插入。 */
    layout: () => {
      if (!editor?.isEditable) return;
      if (!editor.state.selection.empty) {
        const applied = editor.commands.command(({ tr }) => wrapSelectionInLayout(tr));
        if (applied) editor.commands.focus();
        else notice("无法将当前选区转换为双栏，请选中可独立成栏的内容");
        return;
      }
      editor
        .chain()
        .focus()
        .insertContent(
          "\n::: left\n左侧内容\n:::\n::: right\n右侧内容\n:::\n",
          { contentType: "markdown" },
        )
        .run();
    },
  };
  return (
    <>
      <Surface editor={editor} active={active} actions={actions} end={toolbarEnd} />
      <Dialog
        open={!!insert}
        onClose={() => setInsert(false)}
        title="插入图片"
        description="填写图片的 HTTP 或 HTTPS 地址。"
      >
        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (!editor?.isEditable) return;
            try {
              const src = normalizeResumeImageUrl(url);
              if (editor.getMarkdown().length + src.length + 20 > resumeMarkdownLimit) {
                setUrlError("插入图片后会超过简历内容上限");
                return;
              }
              // 与源码模式一致，在完整块之后插图并保留选中的文字。
              const { $to, to } = editor.state.selection;
              const inserted = editor.chain().focus().insertContentAt($to.depth ? $to.after(1) : to, {
                type: "image",
                attrs: { src, alt: "简历图片" },
              }).run();
              if (!inserted) {
                setUrlError("当前选区无法插入图片");
                return;
              }
              setInsert(false);
            } catch {
              setUrlError("请输入有效且安全的链接地址");
            }
          }}
        >
          <TextField
            value={url}
            onChange={(value) => {
              setUrl(value);
              setUrlError("");
            }}
            isInvalid={!!urlError}
          >
            <Label>图片地址</Label>
            <Input autoFocus placeholder="https://…" />
            <FieldError>{urlError}</FieldError>
          </TextField>
          <Button type="submit" className="primary-btn">
            插入
          </Button>
        </form>
      </Dialog>
    </>
  );
}
