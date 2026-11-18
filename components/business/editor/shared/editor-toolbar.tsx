"use client";

import type { ReactNode } from "react";
import { Button, Tooltip } from "@heroui/react";
import {
  Undo2,
  Redo2,
  Heading1,
  Heading2,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Highlighter,
  List,
  ListOrdered,
  Quote,
  Code,
  Minus,
  WrapText,
  Link,
  Table,
  ImagePlus,
  Columns2,
} from "lucide-react";

const groups = [
  [
    ["undo", "撤销", Undo2],
    ["redo", "重做", Redo2],
  ],
  [
    ["heading1", "标题 1", Heading1],
    ["heading2", "标题 2", Heading2],
  ],
  [
    ["bold", "加粗", Bold],
    ["italic", "斜体", Italic],
    ["underline", "下划线", Underline],
    ["strike", "删除线", Strikethrough],
    ["highlight", "高亮", Highlighter],
  ],
  [
    ["bulletList", "无序列表", List],
    ["orderedList", "有序列表", ListOrdered],
    ["blockquote", "引用", Quote],
    ["code", "行内代码", Code],
  ],
  [
    ["rule", "分割线", Minus],
    ["break", "换行", WrapText],
    ["link", "插入链接", Link],
    ["table", "插入表格", Table],
    ["image", "插入图片", ImagePlus],
    ["layout", "插入左右布局", Columns2],
  ],
] as const;

export type EditorTool = (typeof groups)[number][number][0];
export type EditorToolActions = Record<EditorTool, () => void>;

export function EditorToolbar({
  mode,
  variant = "default",
  actions,
  active = {},
  disabled = {},
  editable = true,
  leading,
  tools,
  end,
}: {
  mode: "source" | "rich";
  variant?: "default" | "simple";
  actions: EditorToolActions;
  active?: Partial<Record<EditorTool, boolean>>;
  disabled?: Partial<Record<EditorTool, boolean>>;
  editable?: boolean;
  leading?: ReactNode;
  tools?: ReactNode;
  end?: ReactNode;
}) {
  return (
    <div
      className={`editor-toolbar ${mode}-toolbar editor-toolbar-${variant}`}
      role="toolbar"
    >
      <div className={`editor-toolbar-tools ${mode}-toolbar-tools`}>
        {leading}
        {groups.map((group, index) => (
          <div className="editor-toolbar-group" key={index}>
            {group.map(([id, label, Icon]) => (
              <Tooltip key={id} delay={500} closeDelay={80}>
                <Button
                  variant="ghost"
                  size="sm"
                  isIconOnly
                  className={`studio-tool-button${active[id] ? " active" : ""}`}
                  aria-label={label}
                  aria-pressed={active[id]}
                  isDisabled={!editable || !!disabled[id]}
                  onPress={actions[id]}
                >
                  <Icon size={15} />
                </Button>
                <Tooltip.Content className="studio-tooltip">
                  {label}
                </Tooltip.Content>
              </Tooltip>
            ))}
          </div>
        ))}
        {tools}
      </div>
      {end}
    </div>
  );
}
