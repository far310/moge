"use client";
import {
  useEditor,
  EditorContent,
  useEditorState,
  type Editor,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { Image } from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import Highlight from "@tiptap/extension-highlight";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import type * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { EditorToolbar, type EditorToolActions } from "./editor-toolbar";
import { useEffect, useState, type ReactNode, type ComponentType } from "react";
import {
  LayoutBlock,
  MarkdownUnderline,
  RawHtml,
} from "@/features/editor/content/tiptap-extensions";
import { ResumeIconNode } from "@/components/business/resume/resume-icon-node";
import { Dialog } from "@/components/ui/overlay/dialog";
import { Button, TextField, Label, Input, FieldError } from "@heroui/react";
import { syncMarkdown } from "@/features/editor/content/markdown-sync";

/** 可视化模板共用现有编辑实例和简历工具操作。 */
export type VisualSurfaceProps = {
  editor: Editor | null;
  actions: EditorToolActions;
  tools?: ReactNode;
  end?: ReactNode;
};
export type RichEditorProps = {
  markdown: string;
  onChange: (value: string) => void;
  onReady?: (editor: Editor | null) => void;
  onActiveSectionChange?: (index: number) => void;
  toolbarEnd?: ReactNode;
  toolbarTools?: ReactNode;
  collaboration?: {
    doc: Y.Doc;
    provider?: HocuspocusProvider;
    user: { name: string; color: string };
  };
  editable?: boolean;
  active?: boolean;
  onSourceSync?: (value: string) => void;
  Surface?: ComponentType<VisualSurfaceProps>;
  toolbarVariant?: "default" | "simple";
};

export function RichEditor({
  markdown,
  onChange,
  onReady,
  onActiveSectionChange,
  toolbarEnd,
  toolbarTools,
  collaboration,
  editable = true,
  active = true,
  onSourceSync,
  Surface,
  toolbarVariant = "default",
}: RichEditorProps) {
  const [insert, setInsert] = useState<"link" | "image" | null>(null);
  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState("");
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        underline: false,
        ...(collaboration ? { undoRedo: false } : {}),
      }),
      Markdown,
      MarkdownUnderline,
      LayoutBlock,
      RawHtml,
      ResumeIconNode,
      Image.configure({ allowBase64: true }),
      TableKit.configure({ table: { resizable: true } }),
      Highlight,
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
      attributes: {
        class: `rich-content${toolbarVariant === "simple" ? " simple-editor" : ""}`,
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
    onSelectionUpdate: ({ editor }) => {
      let index = -1;
      editor.state.doc.forEach((node, position) => {
        if (
          position <= editor.state.selection.from &&
          node.type.name === "heading" &&
          node.attrs.level <= 2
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
  const actions: EditorToolActions = {
    undo: () => {
      editor?.chain().focus().undo().run();
    },
    redo: () => {
      editor?.chain().focus().redo().run();
    },
    heading1: () => {
      editor?.chain().focus().toggleHeading({ level: 1 }).run();
    },
    heading2: () => {
      editor?.chain().focus().toggleHeading({ level: 2 }).run();
    },
    bold: () => {
      editor?.chain().focus().toggleBold().run();
    },
    italic: () => {
      editor?.chain().focus().toggleItalic().run();
    },
    underline: () => {
      editor?.chain().focus().toggleUnderline().run();
    },
    strike: () => {
      editor?.chain().focus().toggleStrike().run();
    },
    highlight: () => {
      editor?.chain().focus().toggleHighlight().run();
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
    code: () => {
      editor?.chain().focus().toggleCode().run();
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
    link: () => {
      setUrl(editor?.getAttributes("link").href || "");
      setUrlError("");
      setInsert("link");
    },
    image: () => {
      setUrl("");
      setUrlError("");
      setInsert("image");
    },
    layout: () => {
      editor
        ?.chain()
        .focus()
        .insertContent(
          "\n::: left\n左侧内容\n:::\n::: right\n右侧内容\n:::\n",
          { contentType: "markdown" },
        )
        .run();
    },
  };
  const content = (
    <>
      {Surface ? (
        <Surface
          editor={editor}
          actions={actions}
          tools={toolbarTools}
          end={toolbarEnd}
        />
      ) : (
        <>
          <EditorToolbar
            mode="rich"
            variant={toolbarVariant}
            actions={actions}
            editable={editable && !!editor}
            active={
              editor
                ? {
                    heading1: editor.isActive("heading", { level: 1 }),
                    heading2: editor.isActive("heading", { level: 2 }),
                    ...Object.fromEntries(
                      [
                        "bold",
                        "italic",
                        "underline",
                        "strike",
                        "highlight",
                        "bulletList",
                        "orderedList",
                        "blockquote",
                        "code",
                      ].map((mark) => [mark, editor.isActive(mark)]),
                    ),
                  }
                : {}
            }
            disabled={{
              undo: !editor?.can().undo(),
              redo: !editor?.can().redo(),
            }}
            tools={toolbarTools}
            end={toolbarEnd}
          />
          <div>
            <EditorContent editor={editor} />
          </div>
        </>
      )}
      {editor?.isActive("table") && (
        <div className="table-actions">
          <Button
            size="sm"
            variant="ghost"
            onPress={() => editor.chain().focus().addRowAfter().run()}
          >
            添加行
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onPress={() => editor.chain().focus().addColumnAfter().run()}
          >
            添加列
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onPress={() => editor.chain().focus().deleteRow().run()}
          >
            删除行
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onPress={() => editor.chain().focus().deleteColumn().run()}
          >
            删除列
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onPress={() => editor.chain().focus().deleteTable().run()}
          >
            删除表格
          </Button>
        </div>
      )}
      <Dialog
        open={!!insert}
        onClose={() => setInsert(null)}
        title={insert === "link" ? "插入链接" : "插入图片"}
        description={
          insert === "image"
            ? "使用 HTTPS 图片地址；证件照可在右侧上传本地图片。"
            : undefined
        }
      >
        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (!editor) return;
            try {
              const parsed = new URL(url);
              if (
                !["http:", "https:", "mailto:", "tel:"].includes(
                  parsed.protocol,
                )
              )
                throw Error();
              if (
                insert === "image" &&
                !["https:", "http:"].includes(parsed.protocol)
              )
                throw Error();
              if (insert === "link")
                editor.chain().focus().setLink({ href: url }).run();
              else
                editor
                  .chain()
                  .focus()
                  .setImage({ src: url, alt: "简历图片" })
                  .run();
              setInsert(null);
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
            <Label>链接地址</Label>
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

  return content;
}
