"use client";
import { EditorContent, EditorContext } from "@tiptap/react";
import {
  RichEditor,
  type RichEditorProps,
  type VisualSurfaceProps,
} from "../../shared/rich-editor";
import { Button } from "./tiptap-ui-primitive/button";
import "./simple-editor.scss";
import {
  Columns2,
  Highlighter,
  ImagePlus,
  Link,
  Minus,
  Table,
  WrapText,
} from "lucide-react";
import {
  Toolbar,
  ToolbarGroup,
  ToolbarSeparator,
} from "./tiptap-ui-primitive/toolbar";
import { HeadingDropdownMenu } from "./tiptap-ui/heading-dropdown-menu";
import { ListDropdownMenu } from "./tiptap-ui/list-dropdown-menu";
import { BlockquoteButton } from "./tiptap-ui/blockquote-button";
import { CodeBlockButton } from "./tiptap-ui/code-block-button";
import { MarkButton } from "./tiptap-ui/mark-button";
import { UndoRedoButton } from "./tiptap-ui/undo-redo-button";
/** 官方 Simple Editor 模板的正文及工具栏，文档实例由简历编辑器提供。 */
function SimpleSurface({ editor, actions, tools, end }: VisualSurfaceProps) {
  // 这些简历操作沿用原有序列化逻辑，切换 Markdown 时可完整保留。
  const extra = [
    ["highlight", "高亮", Highlighter],
    ["link", "链接", Link],
    ["image", "图片", ImagePlus],
    ["table", "表格", Table],
    ["layout", "双栏", Columns2],
    ["rule", "分割线", Minus],
    ["break", "换行", WrapText],
  ] as const;
  return (
    <div className="simple-editor-wrapper" data-tiptap-template="simple">
      <EditorContext.Provider value={{ editor }}>
        <div className="simple-mode-tools">
          {tools}
          {end}
        </div>
        <Toolbar aria-label="可视化格式工具栏">
          <ToolbarGroup>
            <UndoRedoButton action="undo" aria-label="撤销" tooltip="撤销" />
            <UndoRedoButton action="redo" aria-label="重做" tooltip="重做" />
          </ToolbarGroup>

          <ToolbarSeparator />

          <ToolbarGroup>
            <HeadingDropdownMenu
              aria-label="标题"
              tooltip="标题"
              modal={false}
              levels={[1, 2, 3, 4]}
            />
            <ListDropdownMenu
              aria-label="列表"
              tooltip="列表"
              modal={false}
              types={["bulletList", "orderedList"]}
            />
            <BlockquoteButton aria-label="引用" tooltip="引用" />
            <CodeBlockButton aria-label="代码块" tooltip="代码块" />
          </ToolbarGroup>

          <ToolbarSeparator />

          <ToolbarGroup>
            <MarkButton type="bold" aria-label="加粗" tooltip="加粗" />
            <MarkButton type="italic" aria-label="斜体" tooltip="斜体" />
            <MarkButton type="strike" aria-label="删除线" tooltip="删除线" />
            <MarkButton type="code" aria-label="行内代码" tooltip="行内代码" />
            <MarkButton type="underline" aria-label="下划线" tooltip="下划线" />
          </ToolbarGroup>
          <ToolbarSeparator />
          <ToolbarGroup>
            {extra.map(([key, label, Icon]) => (
              <Button
                key={key}
                type="button"
                aria-label={label}
                tooltip={label}
                onMouseDown={(event) => event.preventDefault()}
                disabled={!editor?.isEditable}
                onClick={actions[key]}
              >
                <Icon aria-hidden="true" className="tiptap-button-icon" />
              </Button>
            ))}
          </ToolbarGroup>
        </Toolbar>
        <EditorContent
          editor={editor}
          role="presentation"
          className="simple-editor-content"
        />
      </EditorContext.Provider>
    </div>
  );
}
/** 将 V2 的本地或云端文档接入官方模板。 */
export function SimpleEditor(props: RichEditorProps) {
  return (
    <RichEditor {...props} toolbarVariant="simple" Surface={SimpleSurface} />
  );
}
