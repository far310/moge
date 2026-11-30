"use client";

import { closeHistory } from "@tiptap/pm/history";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import { useEditorState, type Editor } from "@tiptap/react";
import { parseColor, type Color } from "@heroui/react";
import { Bold, CaseLower, CaseUpper, ChevronDown, ChevronRight, Code2, Copy, Ellipsis, Eraser, Heading1, Heading2, Heading3, Heading4, Italic, List, ListOrdered, ListTodo, PaintBucket, Pilcrow, Sparkles, Strikethrough, Type, Underline } from "lucide-react";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { resumeTextFonts } from "@/features/resume/markdown/text-fonts";
import { resumeTextColors } from "@/features/resume/markdown/text-colors";
import { CustomColorPanel } from "@/components/business/editor/shared/appearance/custom-color-controls";
import { OverlayContainerContext } from "./hooks/use-overlay-container";
import { ContextToolPosition } from "./simple-context-tools";
import { readTextSelection, type InlineAIRequest, type SelectionAction } from "./simple-inline-ai-target";
import { SimpleImproveItems } from "./simple-improve-menu";
import { Button } from "./tiptap-ui-primitive/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuPortal, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "./tiptap-ui-primitive/dropdown-menu";
import { ColorHighlightPopover } from "./tiptap-ui/color-highlight-popover";
import { LinkPopover } from "./tiptap-ui/link-popover";
import { VisualFontSizeMenu } from "./simple-toolbar-menus";
import { MarkButton } from "./tiptap-ui/mark-button";

/** 块类型入口复用编辑器现有的标题和列表命令。 */
const blockFormats = [
  { key: "paragraph", label: "正文", Icon: Pilcrow, run: (editor: Editor) => editor.chain().focus().clearNodes().run() },
  ...([1, 2, 3, 4] as const).map((level) => ({ key: `h${level}`, label: `${level} 级标题`, Icon: [Heading1, Heading2, Heading3, Heading4][level - 1], run: (editor: Editor) => editor.chain().focus().setHeading({ level }).run() })),
  { key: "bulletList", label: "无序列表", Icon: List, run: (editor: Editor) => editor.chain().focus().toggleBulletList().run() },
  { key: "orderedList", label: "有序列表", Icon: ListOrdered, run: (editor: Editor) => editor.chain().focus().toggleOrderedList().run() },
  { key: "taskList", label: "待办列表", Icon: ListTodo, run: (editor: Editor) => editor.chain().focus().toggleTaskList().run() },
];

/** 两处选区菜单共用大小写命令的文案、图标和转换规则。 */
const caseActions = [
  { label: "全部转小写", Icon: CaseLower, convert: (text: string) => text.toLowerCase() },
  { label: "全部转大写", Icon: CaseUpper, convert: (text: string) => text.toUpperCase() },
];

/** 转换当前文字选区，保留原有标记、非文本节点和选区方向；无变化时不写入。 */
function changeSelectionCase(editor: Editor, convert: (text: string) => string) {
  const { selection, doc, schema, tr } = editor.state;
  if (!editor.isEditable || !(selection instanceof TextSelection) || selection.empty) return;
  const { from, to } = selection;
  let delta = 0;
  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText || !node.text) return;
    const start = Math.max(from, pos);
    const end = Math.min(to, pos + node.nodeSize);
    const original = node.text.slice(start - pos, end - pos);
    const changed = convert(original);
    if (changed === original) return;
    // 遍历原稿时，用累计长度差定位事务中的文本；例如 ß 大写后会变成 SS。
    tr.replaceWith(start + delta, end + delta, schema.text(changed, node.marks));
    delta += changed.length - original.length;
  });
  if (!tr.docChanged) return;
  const backwards = selection.anchor > selection.head;
  tr.setSelection(TextSelection.create(tr.doc, backwards ? to + delta : from, backwards ? from : to + delta));
  // 单次撤销只回退这次转换，不合并到之前的输入或格式操作。
  editor.view.dispatch(closeHistory(tr));
}

/** 为文字选区提供原有工具；框选单元格或整块时只提供适用于其范围的 AI 菜单。 */
function readFormatRange(editor: Editor) {
  const { selection, doc } = editor.state;
  if (!selection.empty && !(selection instanceof TextSelection)) {
    const target = readTextSelection(editor);
    if (!target) return null;
    const anchor = selection instanceof CellSelection ? selection.$headCell.pos : target.from;
    return { from: target.from, to: target.to, block: "paragraph", skillLabel: false, ai: true, aiOnly: true, anchor };
  }
  if (!(selection instanceof TextSelection) || selection.empty || !doc.textBetween(selection.from, selection.to, "\n").trim()) return null;
  const fonts = new Set<string>();
  doc.nodesBetween(selection.from, selection.to, (node) => {
    if (node.isText) fonts.add(node.marks.find(({ type }) => type.name === "resumeTextFont")?.attrs.font ?? "inherit");
  });
  const level = editor.getAttributes("heading").level;
  const block = ["taskList", "orderedList", "bulletList"].find((type) => editor.isActive(type))
    ?? (level && editor.isActive("heading", { level }) ? `h${level}` : "paragraph");
  return { from: selection.from, to: selection.to, block, skillLabel: ["skillProgressLabel", "skillProgressLevel"].includes(selection.$from.parent.type.name), font: fonts.size === 1 ? fonts.values().next().value : undefined, ai: !!readTextSelection(editor), aiOnly: false, anchor: undefined };
}

/** 在当前文字选区内找到图标原子节点的位置。 */
function selectedIconPositions(editor: Editor, from: number, to: number) {
  const positions: number[] = [];
  editor.state.doc.nodesBetween(from, to, (node, position) => {
    if (node.type.name === "resumeIcon") positions.push(position);
  });
  return positions;
}

/** 保留右键触发时的选区和原稿，菜单里的命令不得作用到随后变化的正文。 */
type SelectionContext = { x: number; y: number; doc: ProseMirrorNode; selection: TextSelection };

/** 找到指针命中的选区行，让菜单位于该行下方而不是盖住选中文字。 */
function selectedLineAt(editor: Editor, selection: TextSelection, x: number, y: number) {
  const { view } = editor;
  const from = view.domAtPos(selection.from);
  const to = view.domAtPos(selection.to);
  const range = view.dom.ownerDocument.createRange();
  range.setStart(from.node, from.offset);
  range.setEnd(to.node, to.offset);
  return Array.from(range.getClientRects()).find((rect) => rect.width > 0
    && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom);
}

/** 各种选词方式继续用原生选区，只有在选中文字上右键才替换浏览器菜单。 */
export function SimpleSelectionToolbar({ editor, surface, paused, onOpenAI }: {
  editor: Editor; surface: HTMLElement; paused: boolean; onOpenAI: (request: InlineAIRequest) => void;
}) {
  const range = useEditorState({ editor, selector: ({ editor }) => readFormatRange(editor) });
  const notice = useNotice();
  const shell = useRef<HTMLDivElement>(null);
  const skipContextFocus = useRef(false);
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [context, setContext] = useState<SelectionContext | null>(null);
  const [iconCustomOpen, setIconCustomOpen] = useState(false);
  const [iconCustomColor, setIconCustomColor] = useState<Color>(() => parseColor("#5969d8"));
  const from = range?.from;
  const to = range?.to;
  const anchor = range?.anchor;
  const iconPositions = !range?.aiOnly && from !== undefined && to !== undefined ? selectedIconPositions(editor, from, to) : [];
  const reference = useMemo(() => from === undefined || to === undefined ? null : {
    contextElement: editor.view.dom,
    getBoundingClientRect() {
      // 表格框选没有原生 DOM 文字范围，菜单跟随最后框选的单元格。
      const anchorNode = anchor === undefined ? null : editor.view.nodeDOM(anchor);
      if (anchorNode instanceof Element) return anchorNode.getBoundingClientRect();
      // 以原生选区的整体边界定位，避免长选区时工具条偏在首字一侧。
      const nativeSelection = editor.view.dom.ownerDocument.getSelection();
      if (nativeSelection?.rangeCount && !nativeSelection.isCollapsed
        && editor.view.dom.contains(nativeSelection.anchorNode)
        && editor.view.dom.contains(nativeSelection.focusNode)) {
        const rect = nativeSelection.getRangeAt(0).getBoundingClientRect();
        if (rect.width || rect.height) return new DOMRect(rect.left + rect.width / 2, rect.top, 1, rect.height);
      }
      // 键盘选区尚未同步到 DOM 时，回退到 ProseMirror 的起始位置。
      const { left, top, bottom } = editor.view.coordsAtPos(Math.min(from, editor.state.doc.content.size));
      return new DOMRect(left, top, 1, bottom - top);
    },
  }, [editor, from, to, anchor]);

  /** 指针和 Shift+F10 共用菜单；无正文选区和触屏长按保留系统原生行为。 */
  const openContext = useEffectEvent((event: MouseEvent | KeyboardEvent) => {
    const { selection, doc } = editor.state;
    if (paused || !editor.isEditable || !(selection instanceof TextSelection) || selection.empty
      || !doc.textBetween(selection.from, selection.to, "\n").trim()) return;
    let x: number;
    let y: number;
    if (event instanceof KeyboardEvent) {
      const caret = editor.view.coordsAtPos(selection.head);
      x = caret.left;
      y = caret.bottom;
    } else {
      if (event instanceof PointerEvent && event.pointerType === "touch") return;
      const line = selectedLineAt(editor, selection, event.clientX, event.clientY);
      if (!line) return;
      x = event.clientX;
      y = line.bottom;
    }
    event.preventDefault();
    skipContextFocus.current = false;
    setSelecting(false);
    setDismissed(true);
    setContext({ x, y, doc, selection });
  });

  useEffect(() => {
    const dom = editor.view.dom;
    const document = dom.ownerDocument;
    /** 按住拖选期间隐藏浮条，外部点击只关闭浮条，不清除正文选区。 */
    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node) || shell.current?.contains(target)) return;
      const inEditor = dom.contains(target);
      setDismissed(!inEditor);
      setSelecting(inEditor && event.pointerType === "mouse" && event.button === 0 && !event.ctrlKey);
    }
    /** 原生选词和拖选完成后，直接使用当前事务中的选区。 */
    function onPointerEnd() { setSelecting(false); }
    /** 键盘回到正文时允许出现浮条，编辑器和浮层之外的焦点则关闭。 */
    function onFocus(event: FocusEvent) {
      const target = event.target;
      if (!(target instanceof Node) || shell.current?.contains(target)) return;
      setDismissed(!dom.contains(target));
    }
    /** Esc 只关闭选区工具，不破坏当前选区；键盘重新扩选后可再次打开。 */
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setDismissed(true);
      else if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) openContext(event);
      else if (event.shiftKey && (event.key.startsWith("Arrow") || event.key === "Home" || event.key === "End")) setDismissed(false);
    }
    /** 在右键菜单事件前保留已有文字选区，普通点击不拦截。 */
    function preserveSelection(event: MouseEvent) {
      if (event.button !== 2 && !(event.button === 0 && event.ctrlKey && /Mac/.test(navigator.platform))) return;
      const selection = editor.state.selection;
      if (selection instanceof TextSelection && !selection.empty && selectedLineAt(editor, selection, event.clientX, event.clientY)) event.preventDefault();
    }
    /** 等编辑器同步 DOM 选区后接管合法的正文右键。 */
    function onContextMenu(event: MouseEvent) { openContext(event); }
    /** 编辑面板滚动后关闭固定在点击坐标的菜单。 */
    function onScroll() { setContext(null); }
    const scrollPanel = surface.closest(".rich-scroll");
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("pointerup", onPointerEnd, true);
    document.addEventListener("pointercancel", onPointerEnd, true);
    document.addEventListener("focusin", onFocus);
    dom.addEventListener("keydown", onKeyDown);
    dom.addEventListener("mousedown", preserveSelection, true);
    dom.addEventListener("contextmenu", onContextMenu);
    scrollPanel?.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("pointerup", onPointerEnd, true);
      document.removeEventListener("pointercancel", onPointerEnd, true);
      document.removeEventListener("focusin", onFocus);
      dom.removeEventListener("keydown", onKeyDown);
      dom.removeEventListener("mousedown", preserveSelection, true);
      dom.removeEventListener("contextmenu", onContextMenu);
      scrollPanel?.removeEventListener("scroll", onScroll);
    };
  }, [editor, surface]);

  /** 搜索、切换模式或外部更新导致选区失效时关闭原菜单。 */
  useEffect(() => {
    if (paused || (context && (context.doc !== editor.state.doc || !context.selection.eq(editor.state.selection)))) setContext(null);
  }, [editor, context, paused, range]);

  /** 操作执行时再次检查选区；协作期间不能按弹出瞬间的旧位置写入。 */
  function setFont(font: string) {
    if (!readFormatRange(editor)) return;
    const command = editor.chain().focus();
    if (font === "inherit") command.unsetMark("resumeTextFont").run();
    else if (resumeTextFonts.some(({ id }) => id === font)) command.setMark("resumeTextFont", { font }).run();
  }

  /** 仅修改选区中的图标节点属性，不触碰相邻正文的文字颜色。 */
  function setSelectedIconColor(color: string | null) {
    if (from === undefined || to === undefined || !readFormatRange(editor)) return;
    const tr = editor.state.tr;
    for (const position of selectedIconPositions(editor, from, to)) {
      const node = tr.doc.nodeAt(position);
      if (node?.type.name === "resumeIcon") tr.setNodeAttribute(position, "color", color);
    }
    if (tr.docChanged) editor.view.dispatch(tr);
  }

  /** 捕获原选区后打开共用面板，由面板统一发送和审核建议。 */
  function startAI(action: SelectionAction) {
    const selection = readTextSelection(editor);
    if (selection) onOpenAI({ ...selection, mode: "selection", action });
  }

  /** 右键操作执行前再次核对原稿与首尾位置；选区变化不误改其他文字。 */
  function runContext(action: () => void) {
    if (context && editor.isEditable && editor.state.doc === context.doc && context.selection.eq(editor.state.selection)) action();
  }

  /** 复制右键时选中的纯文本，不改变内容与块结构。 */
  function copySelection() {
    runContext(() => {
      if (!context) return;
      const text = context.doc.textBetween(context.selection.from, context.selection.to, "\n");
      if (!navigator.clipboard) notice("无法访问剪贴板，可使用系统复制快捷键。");
      else void navigator.clipboard.writeText(text).catch(() => notice("无法访问剪贴板，可使用系统复制快捷键。"));
    });
  }

  const currentBlock = blockFormats.find(({ key }) => key === range?.block) ?? blockFormats[0];
  return <div className="simple-selection-shell" ref={shell}>
    <div ref={setOverlay} />
    <OverlayContainerContext.Provider value={overlay}>
      {!paused && !context && !selecting && !dismissed && range && reference && (
        <ContextToolPosition surface={surface} reference={reference} placement="top">
          <div className="simple-selection-toolbar" role="toolbar" aria-label="选区操作工具栏" onMouseDown={(event) => {
            // 仅按钮阻止鼠标抢走选区，菜单项和链接输入仍可正常获得焦点。
            if (event.target instanceof Element && event.currentTarget.contains(event.target) && event.target.closest("button")) event.preventDefault();
          }}>
            {/* 润色和其他改写操作共用 AI 改进菜单。 */}
            {range.ai && <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" className="simple-selection-improve" aria-label="改进选中文字" tooltip="改进文字"><Sparkles className="tiptap-button-icon" /><span>AI 改进</span><ChevronDown className="tiptap-button-dropdown-small" /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent aria-label="改进选中文字" className="simple-selection-dropdown simple-editor-context-menu simple-improve-menu">
                <SimpleImproveItems onSelect={startAI} />
              </DropdownMenuContent>
            </DropdownMenu>}
            {!range.aiOnly && <>
            {/* 技能名称和正文共用行内格式，名称所在块不参与标题或列表转换。 */}
            {!range.skillLabel && <div className="simple-selection-group">
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="ghost" aria-label="选区块类型" tooltip="块类型"><currentBlock.Icon className="tiptap-button-icon" /><span>{currentBlock.label}</span><ChevronDown className="tiptap-button-dropdown-small" /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="simple-selection-dropdown simple-editor-context-menu">
                  {blockFormats.map(({ key, label, Icon, run }) => <DropdownMenuItem key={key} data-active-state={key === range.block ? "on" : "off"} onSelect={() => { if (key !== range.block && readFormatRange(editor)) run(editor); }}><Icon />{label}</DropdownMenuItem>)}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>}
            <div className="simple-selection-group">
              <MarkButton type="bold" tabIndex={0} />
              <MarkButton type="italic" tabIndex={0} />
              <MarkButton type="underline" tabIndex={0} />
              <MarkButton type="strike" tabIndex={0} className="simple-selection-extra" />
              <MarkButton type="code" tabIndex={0} className="simple-selection-extra" />
            </div>
            <div className="simple-selection-group">
              <LinkPopover autoOpenOnLinkActive={false} />
              <ColorHighlightPopover />
              {iconPositions.length > 0 && <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild><Button type="button" variant="ghost" aria-label="图标颜色" tooltip="图标颜色"><PaintBucket className="tiptap-button-icon" /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="simple-selection-dropdown simple-editor-context-menu">
                  <DropdownMenuLabel>图标颜色</DropdownMenuLabel>
                  {!iconCustomOpen ? <>
                    <DropdownMenuItem onSelect={() => setSelectedIconColor(null)}>跟随正文</DropdownMenuItem>
                    {resumeTextColors.map((color) => <DropdownMenuItem key={color.key} onSelect={() => setSelectedIconColor(color.text)}><span className="simple-block-color-swatch" style={{ color: color.text }}>A</span>{color.label}</DropdownMenuItem>)}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={(event) => { event.preventDefault(); setIconCustomColor(parseColor("#5969d8")); setIconCustomOpen(true); }}>自定义颜色</DropdownMenuItem>
                  </> : <>
                    <DropdownMenuItem onSelect={(event) => { event.preventDefault(); setIconCustomOpen(false); }}>返回颜色</DropdownMenuItem>
                    <CustomColorPanel color={iconCustomColor} onChange={setIconCustomColor} onApply={(color) => { setSelectedIconColor(color); setIconCustomOpen(false); }} />
                  </>}
                </DropdownMenuContent>
              </DropdownMenu>}
              <VisualFontSizeMenu editor={editor} />
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="ghost" aria-label="局部字体" tooltip="局部字体" data-active-state={range.font && range.font !== "inherit" ? "on" : "off"}><Type className="tiptap-button-icon" /><ChevronDown className="tiptap-button-dropdown-small" /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="simple-selection-dropdown simple-editor-context-menu">
                  <DropdownMenuLabel>局部字体</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={range.font ?? ""} onValueChange={setFont}>
                    <DropdownMenuRadioItem value="inherit">跟随正文</DropdownMenuRadioItem>
                    {resumeTextFonts.map(({ id, label, family }) => <DropdownMenuRadioItem key={id} value={id} style={{ fontFamily: family }}>{label}</DropdownMenuRadioItem>)}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" aria-label="更多选区操作" tooltip="更多选区操作"><Ellipsis className="tiptap-button-icon" /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="simple-selection-dropdown simple-editor-context-menu">
                <DropdownMenuItem data-active-state={editor.isActive("strike") ? "on" : "off"} onSelect={() => editor.chain().focus().toggleStrike().run()}><Strikethrough />删除线</DropdownMenuItem>
                <DropdownMenuItem data-active-state={editor.isActive("code") ? "on" : "off"} onSelect={() => editor.chain().focus().toggleCode().run()}><Code2 />行内代码</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => { if (readFormatRange(editor)) editor.chain().focus().unsetAllMarks().run(); }}><Eraser />清除格式</DropdownMenuItem>
                <DropdownMenuSeparator />
                {caseActions.map(({ label, Icon, convert }) => <DropdownMenuItem key={label} onSelect={() => changeSelectionCase(editor, convert)}><Icon />{label}</DropdownMenuItem>)}
              </DropdownMenuContent>
            </DropdownMenu></>}
          </div>
        </ContextToolPosition>
      )}
      {context && !paused && <DropdownMenu open onOpenChange={(open) => { if (!open) setContext(null); }} modal={false}>
        {/* 菜单原语提供方向键、Esc 和碰撞翻转；隐藏锚点只负责定位。 */}
        <DropdownMenuTrigger aria-hidden="true" tabIndex={-1} className="simple-selection-context-anchor" style={{ left: context.x, top: context.y }} />
        <DropdownMenuContent aria-label="选中文字右键菜单" className="simple-selection-context simple-editor-context-menu" sideOffset={3}
          onInteractOutside={() => { skipContextFocus.current = true; }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (!skipContextFocus.current && !editor.isDestroyed) editor.view.focus();
          }}>
          <DropdownMenuItem onSelect={copySelection}><Copy />复制文字</DropdownMenuItem>
          <DropdownMenuSeparator />
          {([{ type: "bold", label: "加粗", Icon: Bold }, { type: "italic", label: "斜体", Icon: Italic }, { type: "underline", label: "下划线", Icon: Underline }] as const)
            .map(({ type, label, Icon }) => <DropdownMenuCheckboxItem key={type} checked={editor.isActive(type)} disabled={!editor.can().toggleMark(type)}
              onSelect={() => runContext(() => editor.commands.toggleMark(type))}><Icon />{label}</DropdownMenuCheckboxItem>)}
          <DropdownMenuItem onSelect={() => runContext(() => editor.commands.unsetAllMarks())}><Eraser />清除格式</DropdownMenuItem>
          <DropdownMenuSeparator />
          {caseActions.map(({ label, Icon, convert }) => <DropdownMenuItem key={label} onSelect={() => runContext(() => changeSelectionCase(editor, convert))}><Icon />{label}</DropdownMenuItem>)}
          {range?.ai && <>
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger><Sparkles />改进文字<ChevronRight className="simple-improve-chevron" /></DropdownMenuSubTrigger>
              <DropdownMenuPortal container={overlay ?? undefined}>
                <DropdownMenuSubContent className="simple-selection-dropdown simple-editor-context-menu simple-improve-menu">
                  <SimpleImproveItems onSelect={(action) => runContext(() => { skipContextFocus.current = true; startAI(action); })} />
                </DropdownMenuSubContent>
              </DropdownMenuPortal>
            </DropdownMenuSub>
          </>}
        </DropdownMenuContent>
      </DropdownMenu>}
    </OverlayContainerContext.Provider>
  </div>;
}
