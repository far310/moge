"use client";

import type { ResolvedPos } from "@tiptap/pm/model";
import { useEditorState, type Editor } from "@tiptap/react";
import { ChevronDown, ListOrdered } from "lucide-react";
import { resumeNumbering } from "@/features/resume/markdown/list-numbering";
import { Button } from "./tiptap-ui-primitive/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "./tiptap-ui-primitive/dropdown-menu";

/** 找到光标所在的最内层有序列表，不顺带修改外层列表。 */
function listAt(position: ResolvedPos) {
  for (let depth = position.depth; depth > 0; depth--) {
    const node = position.node(depth);
    if (node.type.name === "orderedList") return { node, position: position.before(depth) };
  }
  return null;
}

/** 仅当整段选区属于同一有序列表时允许改变该列表的编号。 */
function currentList(editor: Editor) {
  const { $from, $to } = editor.state.selection;
  const list = listAt($from);
  return list && listAt($to)?.position === list.position ? list : null;
}

/** 列表内就地切换编号样式，保留列表项、嵌套结构及原来的起始值。 */
export function SimpleNumberingMenu({ editor }: { editor: Editor | null }) {
  const type = useEditorState({ editor, selector: ({ editor }) => {
    const list = editor?.isEditable && currentList(editor);
    return list ? String(list.node.attrs.type ?? "1") : null;
  } });
  if (!editor || !type) return null;

  /** 菜单打开期间如有协作变化，按实时选区确定目标后才提交。 */
  function setNumbering(value: string) {
    if (!editor?.isEditable || !resumeNumbering.some((option) => option.value === value)) return;
    const list = currentList(editor);
    if (!list) return;
    const { state, view } = editor;
    view.dispatch(state.tr.setNodeAttribute(list.position, "type", value === "1" ? null : value));
    view.focus();
  }

  return <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild>
      <Button type="button" variant="ghost" aria-label="编号样式" tooltip="编号样式">
        <ListOrdered className="tiptap-button-icon" /><span>{type}.</span><ChevronDown className="tiptap-button-dropdown-small" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent>
      <DropdownMenuLabel>编号样式</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={type} onValueChange={setNumbering}>
        {resumeNumbering.map(({ value, label }) => <DropdownMenuRadioItem key={value} value={value}>{label}</DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>;
}
