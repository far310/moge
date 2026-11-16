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
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Heading1,
  Heading2,
  List,
  ListOrdered,
  Quote,
  Code,
  Minus,
  Link,
  Table,
  ImagePlus,
  Undo2,
  Redo2,
  Highlighter,
  WrapText,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import {
  LayoutBlock,
  MarkdownUnderline,
  RawHtml,
} from "@/lib/tiptap-extensions";
import { ResumeIconNode } from "./resume-icon-node";
import { Dialog } from "./dialog";
import {
  Button,
  Tooltip,
  TextField,
  Label,
  Input,
  FieldError,
} from "@heroui/react";
export function RichEditor({
  markdown,
  onChange,
  onReady,
  onActiveSectionChange,
  toolbarEnd,
  toolbarTools,
}: {
  markdown: string;
  onChange: (value: string) => void;
  onReady?: (editor: Editor | null) => void;
  onActiveSectionChange?: (index: number) => void;
  toolbarEnd?: ReactNode;
  toolbarTools?: ReactNode;
}) {
  const [insert, setInsert] = useState<"link" | "image" | null>(null);
  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState("");
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ underline: false }),
      Markdown,
      MarkdownUnderline,
      LayoutBlock,
      RawHtml,
      ResumeIconNode,
      Image.configure({ allowBase64: true }),
      TableKit.configure({ table: { resizable: true } }),
      Highlight,
    ],
    content: markdown,
    contentType: "markdown",
    immediatelyRender: false,
    editorProps: {
      attributes: { class: "rich-content", "aria-label": "可视化简历编辑区" },
    },
    onUpdate: ({ editor }) => onChange(editor.getMarkdown()),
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
    if (editor && editor.getMarkdown() !== markdown && !editor.isFocused)
      editor.commands.setContent(markdown, {
        contentType: "markdown",
        emitUpdate: false,
      });
  }, [markdown, editor]);
  useEffect(() => {
    onReady?.(editor);
    return () => onReady?.(null);
  }, [editor, onReady]);
  const tools: [typeof Bold, string, () => void, string?][] = editor
    ? [
        [Undo2, "撤销", () => editor.chain().focus().undo().run()],
        [Redo2, "重做", () => editor.chain().focus().redo().run()],
        [
          Heading1,
          "标题 1",
          () => editor.chain().focus().toggleHeading({ level: 1 }).run(),
          "heading",
        ],
        [
          Heading2,
          "标题 2",
          () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
        ],
        [Bold, "加粗", () => editor.chain().focus().toggleBold().run(), "bold"],
        [
          Italic,
          "斜体",
          () => editor.chain().focus().toggleItalic().run(),
          "italic",
        ],
        [
          Underline,
          "下划线",
          () => editor.chain().focus().toggleUnderline().run(),
          "underline",
        ],
        [
          Strikethrough,
          "删除线",
          () => editor.chain().focus().toggleStrike().run(),
          "strike",
        ],
        [
          Highlighter,
          "高亮",
          () => editor.chain().focus().toggleHighlight().run(),
          "highlight",
        ],
        [
          List,
          "无序列表",
          () => editor.chain().focus().toggleBulletList().run(),
          "bulletList",
        ],
        [
          ListOrdered,
          "有序列表",
          () => editor.chain().focus().toggleOrderedList().run(),
          "orderedList",
        ],
        [
          Quote,
          "引用",
          () => editor.chain().focus().toggleBlockquote().run(),
          "blockquote",
        ],
        [
          Code,
          "行内代码",
          () => editor.chain().focus().toggleCode().run(),
          "code",
        ],
        [
          Minus,
          "分割线",
          () => editor.chain().focus().setHorizontalRule().run(),
        ],
        [WrapText, "换行", () => editor.chain().focus().setHardBreak().run()],
        [
          Link,
          "插入链接",
          () => {
            setUrl(editor.getAttributes("link").href || "");
            setUrlError("");
            setInsert("link");
          },
        ],
        [
          Table,
          "插入表格",
          () =>
            editor
              .chain()
              .focus()
              .insertTable({ rows: 3, cols: 2, withHeaderRow: true })
              .run(),
        ],
        [
          ImagePlus,
          "插入图片",
          () => {
            setUrl("");
            setUrlError("");
            setInsert("image");
          },
        ],
      ]
    : [];
  return (
    <>
      <div className="rich-toolbar">
        <div className="rich-toolbar-tools">
          {tools.map(([Icon, label, action, active]) => (
            <Tooltip key={label} delay={500} closeDelay={80}>
              <Button
                variant="ghost"
                size="sm"
                isIconOnly
                aria-label={label}
                aria-pressed={active ? editor?.isActive(active) : undefined}
                className={active && editor?.isActive(active) ? "active" : ""}
                onPress={action}
                isDisabled={
                  label === "撤销"
                    ? !editor?.can().undo()
                    : label === "重做"
                      ? !editor?.can().redo()
                      : false
                }
              >
                <Icon size={15} />
              </Button>
              <Tooltip.Content className="studio-tooltip">
                {label}
              </Tooltip.Content>
            </Tooltip>
          ))}
          {toolbarTools}
        </div>
        {toolbarEnd}
      </div>
      <EditorContent editor={editor} />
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
}
