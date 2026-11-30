"use client";

import { useContext, type ReactNode } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  ALargeSmall,
  Columns2,
  Columns3,
  Ellipsis,
  Eraser,
  ImagePlus,
  Minus,
  Plus,
  Shapes,
  ChartNoAxesGantt,
  Table,
  WrapText,
} from "lucide-react";
import { resumeTextSizes } from "@/features/resume/markdown/text-size";
import { markdownAlignments } from "@/features/resume/markdown/alignment";
import type { VisualSurfaceProps } from "../../shared/rich-editor";
import { ChevronDownIcon } from "./tiptap-icons/chevron-down-icon";
import { Button } from "./tiptap-ui-primitive/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "./tiptap-ui-primitive/dropdown-menu";
import { OverlayContainerContext } from "./hooks/use-overlay-container";
import { useBlockquote } from "./tiptap-ui/blockquote-button";
import { useCodeBlock } from "./tiptap-ui/code-block-button";
import { useMark } from "./tiptap-ui/mark-button";
import { useImageUpload } from "./tiptap-ui/image-upload-button/use-image-upload";
import { getLayoutTextAlignment, layoutSelectionKey, setLayoutTextAlignment } from "./simple-layout-rows";
import {
  canSetTextAlign,
  setTextAlign,
  textAlignIcons,
  textAlignLabels,
  type TextAlign,
} from "./tiptap-ui/text-align-button/use-text-align";

/** 渲染工具栏下拉入口，菜单挂载到浮层后仍使用编辑器的行内布局。 */
function ToolbarMenu({
  label,
  icon,
  disabled,
  active = false,
  keepLayoutSelection,
  children,
}: {
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  /** 菜单内的格式处于当前选区时，高亮工具栏入口。 */
  active?: boolean;
  /** 分栏格式菜单的触发器和浮层都属于分栏选择。 */
  keepLayoutSelection?: boolean;
  children: ReactNode;
}) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          data-active-state={active ? "on" : "off"}
          aria-label={label}
          data-keep-layout-selection={keepLayoutSelection || undefined}
          tooltip={label}
          disabled={disabled}
        >
          {icon}
          <ChevronDownIcon className="tiptap-button-dropdown-small" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="simple-editor-context-menu"
        data-keep-layout-selection={keepLayoutSelection || undefined}
      >{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

/** 各模式共用字号下拉，当前选区或输入位置决定显示值。 */
export function FontSizeMenu({ value, disabled, onChange }: {
  value?: number; disabled?: boolean; onChange: (value?: number) => void;
}) {
  const choices = value && !resumeTextSizes.some((size) => size === value)
    ? [...resumeTextSizes, value].sort((a, b) => a - b) : resumeTextSizes;
  return <ToolbarMenu label="字号" icon={value ? <span aria-hidden="true">{value}</span> : <ALargeSmall className="tiptap-button-icon" />} disabled={disabled} active={!!value}>
    <DropdownMenuRadioGroup value={value ? String(value) : "inherit"}
      onValueChange={(next) => onChange(next === "inherit" ? undefined : Number(next))}>
      <DropdownMenuRadioItem value="inherit">跟随正文</DropdownMenuRadioItem>
      {choices.map((size) => <DropdownMenuRadioItem key={size} value={String(size)}>{size} px</DropdownMenuRadioItem>)}
    </DropdownMenuRadioGroup>
  </ToolbarMenu>;
}

/** 把字号作为行内格式应用到可视化选区或后续输入。 */
export function VisualFontSizeMenu({ editor }: { editor: Editor | null }) {
  const size = useEditorState({ editor, selector: ({ editor }) => editor?.getAttributes("resumeTextSize").size as number | undefined });
  return <FontSizeMenu value={size ?? undefined} disabled={!editor?.isEditable || !editor.can().setMark("resumeTextSize")}
    onChange={(value) => {
      const command = editor?.chain().focus();
      if (value === undefined) command?.unsetMark("resumeTextSize").run();
      else command?.setMark("resumeTextSize", { size: value }).run();
    }} />;
}

/** 读取可对齐的正文节点。混合选区只显示入口，不高亮某个选项。 */
function getSelectionAlignment(editor: Editor | null) {
  if (!editor) return { available: false, current: undefined };
  const { doc, selection } = editor.state;
  const selected = new Set<TextAlign | undefined>();
  for (const { $from, $to } of selection.ranges) {
    if ($from.pos === $to.pos) {
      if ($from.parent.type.name === "heading" || $from.parent.type.name === "paragraph") {
        selected.add($from.parent.attrs.textAlign ?? undefined);
      }
      continue;
    }
    doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
      if (pos === $to.pos) return false;
      if (node.type.name === "heading" || node.type.name === "paragraph")
        selected.add(node.attrs.textAlign ?? undefined);
    });
  }
  return {
    available: selected.size > 0,
    current: selected.size === 1 ? selected.values().next().value : undefined,
  };
}

/** 对齐优先作用于高亮分栏，普通正文仍使用 Tiptap 的光标或文字选区。 */
export function AlignmentMenu({ editor }: { editor: Editor | null }) {
  const alignment = useEditorState({
    editor,
    selector: ({ editor }) => {
      const layout = editor && layoutSelectionKey.getState(editor.state);
      if (editor && layout) return getLayoutTextAlignment(editor, layout);
      const selection = getSelectionAlignment(editor);
      return { canAlign: selection.available && canSetTextAlign(editor, "left"), current: selection.current };
    },
  });
  /** 在选择菜单项时重新读取范围，避免用过期的区间改写原稿。 */
  function align(value: TextAlign) {
    const layout = editor && layoutSelectionKey.getState(editor.state);
    if (editor && layout) setLayoutTextAlignment(editor, layout, value);
    else setTextAlign(editor, value);
  }
  return (
    <TextAlignmentMenu
      selected={alignment?.current}
      disabled={!alignment?.canAlign}
      keepLayoutSelection
      onAlign={align}
    />
  );
}

/** 复用四种对齐选项及图标，入口与菜单项同步显示当前对齐方式。 */
export function TextAlignmentMenu({ selected, disabled, keepLayoutSelection, onAlign }: {
  selected?: TextAlign;
  disabled?: boolean;
  keepLayoutSelection?: boolean;
  onAlign: (value: TextAlign) => void;
}) {
  const Icon = textAlignIcons[selected ?? "left"];
  return (
    <ToolbarChoiceMenu
      label="对齐方式"
      icon={<Icon className="tiptap-button-icon" />}
      disabled={disabled}
      keepLayoutSelection={keepLayoutSelection}
      choices={markdownAlignments.map((align) => ({
        label: textAlignLabels[align],
        Icon: textAlignIcons[align],
        active: selected === align,
        run: () => onAlign(align),
      }))}
    />
  );
}

/** 菜单中的格式选项，由当前模式提供其图标、选中状态和命令。 */
export type ToolbarChoice = {
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  active?: boolean;
  disabled?: boolean;
  /** 在该操作之前与前一组操作分隔。 */
  separatorBefore?: boolean;
  run: () => void;
};

/** 复用标题菜单的选中表现，工具栏图标由当前格式决定。 */
export function ToolbarChoiceMenu({ label, icon, disabled, choices, keepLayoutSelection }: {
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  choices: readonly ToolbarChoice[];
  keepLayoutSelection?: boolean;
}) {
  return (
    <ToolbarMenu label={label} icon={icon} disabled={disabled} active={choices.some((choice) => choice.active)} keepLayoutSelection={keepLayoutSelection}>
      <DropdownMenuGroup>{choices.map((choice) => <FormatItem key={choice.label} choice={choice} />)}</DropdownMenuGroup>
    </ToolbarMenu>
  );
}

/** 用与标题菜单相同的选中背景显示格式。 */
function FormatItem({ choice }: { choice: ToolbarChoice }) {
  const { label, Icon, active, disabled, run } = choice;
  return (
    <DropdownMenuItem data-active-state={active ? "on" : "off"} disabled={disabled} onSelect={run}>
      <Icon />
      {label}
    </DropdownMenuItem>
  );
}

/** 两种编辑模式共用的更多格式菜单。 */
export function MoreFormattingMenu({ choices, disabled }: { choices: readonly ToolbarChoice[]; disabled?: boolean }) {
  return (
    <ToolbarMenu label="更多格式" icon={<Ellipsis className="tiptap-button-icon" />} disabled={disabled || choices.every((item) => item.disabled)} active={choices.some((item) => item.active)}>
      {choices.map((choice, index) => (
        <DropdownMenuGroup key={choice.label}>
          {(index === 2 || choice.separatorBefore) && <DropdownMenuSeparator />}
          <FormatItem choice={choice} />
        </DropdownMenuGroup>
      ))}
    </ToolbarMenu>
  );
}

/** 判断选区是否包含可清除的行内标记，不把块类型当作格式。 */
function canClearFormatting(editor: Editor | null) {
  if (!editor?.isEditable || editor.state.selection.empty) return false;
  const { doc, selection } = editor.state;
  const preserved = editor.extensionManager.nonClearableMarks;
  return selection.ranges.some(({ $from, $to }) => {
    let found = false;
    doc.nodesBetween($from.pos, $to.pos, (node) => {
      found ||= node.isInline && node.marks.some((mark) => !preserved.includes(mark.type.name));
      return !found;
    });
    return found;
  });
}

/** 将低频格式收进菜单，清除格式仅移除选区内可清除的行内标记。 */
export function VisualMoreFormattingMenu({ editor }: { editor: Editor | null }) {
  const strike = useMark({ editor, type: "strike" });
  const inlineCode = useMark({ editor, type: "code" });
  const quote = useBlockquote({ editor });
  const codeBlock = useCodeBlock({ editor });
  const canClear = useEditorState({ editor, selector: ({ editor }) => canClearFormatting(editor) });
  const choices = [
    { ...strike, run: strike.handleMark },
    { ...inlineCode, run: inlineCode.handleMark },
    { ...quote, run: quote.handleToggle },
    { ...codeBlock, run: codeBlock.handleToggle },
  ].map(({ label, Icon, isActive, canToggle, run }) => ({ label, Icon, run, active: isActive, disabled: !canToggle }));
  return <MoreFormattingMenu choices={[
    ...choices,
    {
      label: "清除格式",
      Icon: Eraser,
      separatorBefore: true,
      disabled: !canClear,
      run: () => {
        if (!editor || !canClearFormatting(editor)) return;
        editor.commands.unsetAllMarks();
        editor.view.focus();
      },
    },
  ]} />;
}

/** 插入菜单共用的表格尺寸，行数包含表头。 */
const tableSizes = [[2, 2], [3, 2], [3, 3], [4, 4]] as const;

/** 展示共享表格子菜单。尺寸插入和表格编辑由当前模式绑定。 */
function TableMenu({ onInsertTable, tableActions }: {
  onInsertTable: (rows: number, cols: number) => void;
  tableActions?: ReactNode;
}) {
  const container = useContext(OverlayContainerContext);
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger textValue="表格">
        <Table aria-hidden="true" />表格
        <ChevronDownIcon className="editor-menu-sub-chevron" />
      </DropdownMenuSubTrigger>
      <DropdownMenuPortal container={container}>
        <DropdownMenuSubContent sideOffset={4}>
          {tableActions ?? <>
            <DropdownMenuLabel>插入带表头的表格</DropdownMenuLabel>
            {tableSizes.map(([rows, cols]) => (
              <DropdownMenuItem key={`${rows}-${cols}`} onSelect={() => onInsertTable(rows, cols)}>
                {rows} 行 × {cols} 列
              </DropdownMenuItem>
            ))}
          </>}
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
  );
}

/** 为可视化编辑器绑定官方 TableKit 命令和图片上传节点。 */
export function VisualInsertMenu({ editor, actions, onInsertIcon }: Pick<VisualSurfaceProps, "editor" | "actions"> & { onInsertIcon?: () => void }) {
  const { canInsert, handleImage } = useImageUpload({ editor });
  const inTable = useEditorState({ editor, selector: ({ editor }) => !!editor?.isActive("table") });
  const commands = [
    ["addRowAfter", "下方添加行"],
    ["addColumnAfter", "右侧添加列"],
    ["deleteRow", "删除行"],
    ["deleteColumn", "删除列"],
    ["deleteTable", "删除表格"],
  ] as const;

  return (
    <InsertMenu actions={actions} onImage={actions.image} onUploadImage={canInsert ? handleImage : undefined}
      onInsertIcon={onInsertIcon} onSkillProgress={actions.skillProgress} disabled={!editor?.isEditable}
      onInsertTable={(rows, cols) => editor?.chain().focus().insertTable({ rows, cols, withHeaderRow: true }).run()}
      tableActions={inTable ? commands.map(([command, label]) => (
        <DropdownMenuItem key={command} onSelect={() => editor?.chain().focus()[command]().run()} disabled={!editor?.can()[command]()}>
          {label}
        </DropdownMenuItem>
      )) : undefined}
    />
  );
}

/** 两种模式共用插入菜单，图片、技能进度条、表格和布局由当前模式绑定。 */
export function InsertMenu({ actions, onImage, onUploadImage, onInsertTable, onInsertIcon, onSkillProgress, tableActions, disabled }: {
  actions: Pick<VisualSurfaceProps["actions"], "layout" | "rule" | "break"> & Partial<Pick<VisualSurfaceProps["actions"], "columns" | "parallel">>;
  onImage?: () => void;
  /** 具备本地上传能力时显示单独的文件入口。 */
  onUploadImage?: () => void;
  onInsertTable: (rows: number, cols: number) => void;
  onInsertIcon?: () => void;
  onSkillProgress: () => void;
  tableActions?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <ToolbarMenu
      label="插入"
      icon={<Plus className="tiptap-button-icon" />}
      disabled={disabled}
    >
      <DropdownMenuItem onSelect={onImage} disabled={!onImage}>
        <ImagePlus aria-hidden="true" />
        插入图片
      </DropdownMenuItem>
      {onUploadImage && (
        <DropdownMenuItem onSelect={onUploadImage}>
          <ImagePlus aria-hidden="true" />
          上传本地图片
        </DropdownMenuItem>
      )}
      {onInsertIcon && (
        <DropdownMenuItem onSelect={onInsertIcon}>
          <Shapes aria-hidden="true" />
          插入图标
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onSelect={onSkillProgress}>
        <ChartNoAxesGantt aria-hidden="true" />
        技能进度条
      </DropdownMenuItem>
      <TableMenu onInsertTable={onInsertTable} tableActions={tableActions} />
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={actions.layout}>
        <Columns2 aria-hidden="true" />
        左右布局
      </DropdownMenuItem>
      {/* 双栏只保留一个入口，由编辑命令根据选区决定如何排版。 */}
      {actions.columns && (
        <DropdownMenuItem onSelect={actions.columns}>
          <Columns3 aria-hidden="true" />
          双栏
        </DropdownMenuItem>
      )}
      {/* 并排布局支持连续选区，也可在光标处插入空布局。 */}
      {actions.parallel && <DropdownMenuItem onSelect={actions.parallel}>
        <Columns3 aria-hidden="true" />并排布局
      </DropdownMenuItem>}
      <DropdownMenuItem onSelect={actions.rule}>
        <Minus aria-hidden="true" />
        分割线
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={actions.break}>
        <WrapText aria-hidden="true" />
        换行
      </DropdownMenuItem>
    </ToolbarMenu>
  );
}
