"use client";

import { TextSelection } from "@tiptap/pm/state";
import { useEditorState, type Editor } from "@tiptap/react";
import { useMemo } from "react";
import { ContextToolPosition } from "./simple-context-tools";
import { Button } from "./tiptap-ui-primitive/button";

/** 只在顶层空段落显示入口，避开链接、列表、单元格和输入法组合状态。 */
function emptyParagraphPosition(editor: Editor) {
  const { selection } = editor.state;
  return !editor.view.composing && selection instanceof TextSelection && selection.empty
    && selection.$from.depth === 1 && selection.$from.parent.type.name === "paragraph" && !selection.$from.parent.content.size
    ? selection.from : null;
}

/** 空行内独立的斜杠入口，点击只打开命令面板，不在原稿插入占位内容。 */
export function SimpleSlashTrigger({ editor, surface, onOpen }: { editor: Editor; surface: HTMLElement; onOpen: (position: number) => void }) {
  const position = useEditorState({ editor, selector: ({ editor }) => emptyParagraphPosition(editor) });
  const reference = useMemo(() => position == null ? null : {
    contextElement: editor.view.dom,
    getBoundingClientRect() {
      const { left, top, bottom } = editor.view.coordsAtPos(Math.min(position, editor.state.doc.content.size));
      return new DOMRect(left + 4, top, 0, bottom - top);
    },
  }, [editor, position]);
  if (!reference || position == null) return null;

  return <ContextToolPosition surface={surface} reference={reference} placement="right">
    <Button type="button" variant="ghost" className="simple-slash-trigger" aria-haspopup="listbox" aria-label="打开斜杠命令"
      onMouseDown={(event) => event.preventDefault()} onClick={() => {
        if (emptyParagraphPosition(editor) === position) onOpen(position);
      }}>
      <span>开始写作，或输入 <kbd>/</kbd> 使用命令…</span>
    </Button>
  </ContextToolPosition>;
}
