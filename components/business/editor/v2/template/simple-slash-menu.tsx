"use client";

import { useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { autoUpdate, flip, hide, offset, shift, size, useFloating } from "@floating-ui/react";
import { TextSelection } from "@tiptap/pm/state";
import { useEditorState, type Editor } from "@tiptap/react";
import { ChartNoAxesGantt, Columns2, Columns3, Heading1, Heading2, Heading3, ImagePlus, List, ListOrdered, ListTodo, MessageCircle, Minus, Pilcrow, Quote, Shapes, Sparkles, Table } from "lucide-react";
import { columnContentDepth } from "@/features/editor/content/column-content";
import type { VisualSurfaceProps } from "../../shared/rich-editor";
import { prepareWritingRequest, type InlineAIRequest } from "./simple-inline-ai-target";
import { canInsertImage, insertImage } from "./tiptap-ui/image-upload-button/use-image-upload";

/** 在当前正文容器的直接段落末尾识别斜杠，或接受加号创建的空段。 */
function readSlashQuery(editor: Editor, insertPosition: number | null) {
  const { selection } = editor.state;
  if (!(selection instanceof TextSelection) || !selection.empty || editor.view.composing) return null;
  const { $from } = selection;
  if ($from.parent.type.name !== "paragraph" || $from.parentOffset !== $from.parent.content.size) return null;
  // 「+」打开同一菜单，但不会把斜杠写入文档；双栏只接受直接正文子块。
  if ($from.pos === insertPosition && !$from.parent.content.size && $from.depth === columnContentDepth($from) + 1) {
    return { from: $from.pos, to: $from.pos, text: "" };
  }
  if ($from.depth !== columnContentDepth($from) + 1) return null;
  const text = $from.parent.textBetween(0, $from.parentOffset, undefined, "\ufffc");
  const slash = Math.max(text.lastIndexOf("/"), text.lastIndexOf("／"));
  const query = text.slice(slash + 1);
  if (slash < 0 || query.length > 24 || !/^[\p{L}\p{N} _-]*$/u.test(query)
    || editor.isActive("link") || editor.isActive("code")) return null;
  return { from: $from.start() + slash, to: $from.pos, text: query.trim().toLowerCase() };
}

/** 斜杠、块旁加号和空行按钮共用插入命令，显式打开时用独立搜索框过滤。 */
export function SimpleSlashMenu({ editor, surface, actions, onInsertIcon, paused, insertPosition, onDismissInsert, onOpenAI }: {
  editor: Editor;
  surface: HTMLElement;
  actions: VisualSurfaceProps["actions"];
  onInsertIcon?: () => void;
  paused: boolean;
  insertPosition: number | null;
  onDismissInsert: () => void;
  onOpenAI: (request: InlineAIRequest) => void;
}) {
  const [dismissedFrom, setDismissedFrom] = useState<number | null>(null);
  const [highlight, setHighlight] = useState({ text: "", index: 0 });
  const [search, setSearch] = useState("");
  const listId = useId();
  const searchInput = useRef<HTMLInputElement>(null);
  const [, refreshComposition] = useState(0);
  useEditorState({ editor, selector: ({ editor }) => ({ focused: editor.isFocused, query: readSlashQuery(editor, insertPosition) }) });
  const focused = editor.isFocused;
  const query = readSlashQuery(editor, insertPosition);
  const explicit = !!query && query.from === insertPosition && query.to === insertPosition;
  const inColumns = !!query && columnContentDepth(editor.state.selection.$from) > 0;
  const open = !!query && (explicit || (query.from !== dismissedFrom && focused)) && !paused;
  const filter = explicit ? search.trim().toLowerCase() : query?.text ?? "";
  /** 命令消费斜杠后，在当前段落打开共用 AI 面板。 */
  function openWriting(mode: "continue" | "ask") {
    const request = prepareWritingRequest(editor, mode);
    if (request) onOpenAI(request);
  }
  const groups = [
    // 就地续写只接受顶层段落；双栏插入菜单不提供无法在栏内执行的命令。
    { label: "AI", items: inColumns ? [] : [
      { label: "继续写作", keywords: "ai continue writing 续写", Icon: Sparkles, run: () => openWriting("continue") },
      { label: "问 AI", keywords: "ai ask 提问 问ai", Icon: MessageCircle, run: () => openWriting("ask") },
    ] },
    { label: "样式", items: [
      { label: "正文", keywords: "text paragraph", Icon: Pilcrow, run: () => editor.chain().focus().setParagraph().run() },
      { label: "一级标题", keywords: "h1 heading 标题1", Icon: Heading1, run: actions.heading1 },
      { label: "二级标题", keywords: "h2 heading 标题2", Icon: Heading2, run: actions.heading2 },
      { label: "三级标题", keywords: "h3 heading 标题3", Icon: Heading3, run: () => editor.chain().focus().setHeading({ level: 3 }).run() },
      { label: "无序列表", keywords: "bullet list 项目列表", Icon: List, run: actions.bulletList },
      { label: "有序列表", keywords: "ordered list", Icon: ListOrdered, run: actions.orderedList },
      { label: "待办列表", keywords: "todo task checklist", Icon: ListTodo, run: () => editor.chain().focus().toggleTaskList().run() },
      { label: "引用", keywords: "quote blockquote", Icon: Quote, run: actions.blockquote },
    ] },
    { label: "媒体", items: [
    { label: "插入图片", keywords: "image url", Icon: ImagePlus, run: actions.image },
    ...(open && canInsertImage(editor) ? [
      { label: "上传本地图片", keywords: "image upload", Icon: ImagePlus, run: () => insertImage(editor) },
    ] : []),
    ...(onInsertIcon ? [{ label: "插入图标", keywords: "icon", Icon: Shapes, run: onInsertIcon }] : []),
    ] },
    { label: "结构与布局", items: [
      { label: "技能进度条", keywords: "skill progress 熟练度", Icon: ChartNoAxesGantt, run: actions.skillProgress },
      { label: "插入表格", keywords: "table", Icon: Table, run: actions.table },
      { label: "并排布局", keywords: "parallel row grid 同一行", Icon: Columns3, run: actions.parallel },
      { label: "左右布局", keywords: "left right layout", Icon: Columns2, run: actions.layout },
      // 旧左右布局可以在栏内插入，但不嵌套新双栏。
      ...(!inColumns ? [
        { label: "双栏", keywords: "columns two column", Icon: Columns3, run: actions.columns },
      ] : []),
      { label: "分割线", keywords: "divider rule", Icon: Minus, run: actions.rule },
    ] },
  ];
  const choices = groups.flatMap(({ label, items }) => items.map((item) => ({ ...item, group: label })))
    .filter(({ label, keywords }) => `${label} ${keywords}`.includes(filter));
  const selected = highlight.text === filter ? Math.min(highlight.index, choices.length - 1) : 0;
  const boundary = surface.closest<HTMLElement>(".rich-scroll") ?? undefined;
  const { refs, floatingStyles, update, middlewareData, isPositioned } = useFloating({
    open,
    placement: "bottom-start",
    strategy: "fixed",
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(8),
      flip({ boundary, padding: { top: 48, bottom: 6 } }),
      shift({ boundary, padding: 6 }),
      size({ boundary, padding: { top: 48, bottom: 6, left: 6, right: 6 }, apply({ availableHeight, availableWidth, elements }) {
        elements.floating.style.maxHeight = `${Math.max(0, Math.min(352, availableHeight))}px`;
        elements.floating.style.maxWidth = `${Math.max(0, availableWidth)}px`;
      } }),
      hide({ boundary, padding: { top: 44 } }),
    ],
  });
  // 只有显式入口需要独立输入框；正文 `/` 命令靠键盘文本直接筛选。
  const showFilter = open && explicit;
  const { refs: filterRefs, floatingStyles: filterStyles, isPositioned: filterPositioned, update: updateFilter } = useFloating({
    open: showFilter, placement: "right", strategy: "fixed", whileElementsMounted: autoUpdate,
    middleware: [shift({ boundary, crossAxis: true, padding: 6 })],
  });
  const reference = useMemo(() => ({
    contextElement: editor.view.dom,
    getBoundingClientRect() {
      // 显式加号入口以空行位置为锚点，输入本身不写入文档。
      const position = insertPosition ?? editor.state.selection.from;
      const { left, top, bottom } = editor.view.coordsAtPos(position);
      return new DOMRect(left, top, 0, bottom - top);
    },
  }), [editor, insertPosition]);

  useLayoutEffect(() => {
    if (!open) return;
    refs.setPositionReference({
      contextElement: editor.view.dom,
      getBoundingClientRect() {
        const view = editor.view;
        const { left, top, bottom } = view.coordsAtPos(query?.from ?? view.state.selection.from);
        return new DOMRect(left, top, 0, bottom - top);
      },
    });
    return () => refs.setPositionReference(null);
  }, [editor, open, query?.from, refs]);

  useLayoutEffect(() => {
    if (!showFilter) return;
    filterRefs.setPositionReference(reference);
    return () => filterRefs.setPositionReference(null);
  }, [showFilter, filterRefs, reference]);

  useLayoutEffect(() => {
    if (open) void update();
    if (showFilter) void updateFilter();
  }, [open, query?.to, showFilter, update, updateFilter]);

  useEffect(() => {
    if (!query && !editor.view.composing) setDismissedFrom(null);
    if (insertPosition !== null && !explicit) onDismissInsert();
  }, [query, editor, explicit, insertPosition, onDismissInsert]);

  useEffect(() => {
    if (!explicit || !open) {
      setSearch("");
      return;
    }
    if (!isPositioned || !filterPositioned || middlewareData.hide?.referenceHidden) return;
    searchInput.current?.focus({ preventScroll: true });
    const document = editor.view.dom.ownerDocument;
    /** 点击面板以外或通过 Tab 离开时关闭，不把焦点强行拉回正文。 */
    function dismissOutside(event: Event) {
      if (event.target instanceof Node && !refs.floating.current?.contains(event.target)
        && !filterRefs.floating.current?.contains(event.target)) onDismissInsert();
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    document.addEventListener("focusin", dismissOutside);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside, true);
      document.removeEventListener("focusin", dismissOutside);
    };
  }, [editor, explicit, open, isPositioned, filterPositioned, middlewareData.hide?.referenceHidden, refs, filterRefs, onDismissInsert]);

  useLayoutEffect(() => {
    // 仅滚动命令列表，不触发正文面板或页面滚动。
    const list = refs.floating.current;
    const item = list?.querySelector<HTMLElement>("[aria-selected='true']");
    if (!list || !item) return;
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight;
  }, [open, selected, filter, isPositioned, refs]);

  /** 执行前重新确认原选区；取消或协作改写触发词时保留文档原文。 */
  function runChoice(choice: (typeof choices)[number]) {
    if (!query || !editor.isEditable || (!explicit && !editor.isFocused)) return;
    const current = readSlashQuery(editor, insertPosition);
    if (!current || current.from !== query.from || current.to !== query.to || current.text !== query.text) return;
    if (current.from !== current.to) editor.commands.deleteRange({ from: current.from, to: current.to });
    if (insertPosition !== null) onDismissInsert();
    if (explicit) editor.view.focus();
    choice.run();
  }

  /** 在 ProseMirror 默认键绑定前处理命令键，普通字符继续交给正文。 */
  function handleCommandKey(event: Pick<KeyboardEvent, "key" | "isComposing" | "keyCode" | "shiftKey" | "preventDefault" | "stopPropagation">) {
    if (!open || !query || middlewareData.hide?.referenceHidden || event.isComposing || event.keyCode === 229 || editor.view.composing) return;
    if (event.key === "Escape") {
      if (explicit) { onDismissInsert(); editor.view.focus(); }
      else setDismissedFrom(query.from);
    } else if (choices.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      const delta = event.key === "ArrowDown" ? 1 : -1;
      setHighlight({ text: filter, index: (selected + delta + choices.length) % choices.length });
    } else if (event.key === "Enter" && !event.shiftKey && choices[selected]) {
      runChoice(choices[selected]);
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }
  const onKeyDown = useEffectEvent(handleCommandKey);

  useEffect(() => {
    const dom = editor.view.dom;
    let compositionFrame = 0;
    /** 等待输入法最终文本同步到 ProseMirror，再按新选区刷新菜单。 */
    function refreshAfterComposition() {
      cancelAnimationFrame(compositionFrame);
      compositionFrame = requestAnimationFrame(() => refreshComposition((value) => value + 1));
    }
    /** 捕获阶段处理菜单按键，绕过正文的默认回车和方向键绑定。 */
    function handleKeyDown(event: KeyboardEvent) { onKeyDown(event); }
    dom.addEventListener("keydown", handleKeyDown, true);
    dom.addEventListener("compositionstart", refreshAfterComposition);
    dom.addEventListener("compositionend", refreshAfterComposition);
    return () => {
      cancelAnimationFrame(compositionFrame);
      dom.removeEventListener("keydown", handleKeyDown, true);
      dom.removeEventListener("compositionstart", refreshAfterComposition);
      dom.removeEventListener("compositionend", refreshAfterComposition);
    };
  }, [editor]);

  if (!open) return null;
  const visible = isPositioned && !middlewareData.hide?.referenceHidden;
  return (
    <>
    {showFilter && <div ref={filterRefs.setFloating} className="simple-slash-search"
      style={{ ...filterStyles, visibility: visible && filterPositioned ? "visible" : "hidden" }}>
      <span aria-hidden="true">/</span>
      <input ref={searchInput} role="combobox" aria-label="搜索插入命令" aria-controls={listId} aria-expanded="true" aria-autocomplete="list"
        aria-activedescendant={choices[selected] ? `${listId}-${selected}` : undefined} placeholder="筛选命令…" value={search}
        onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => handleCommandKey(event.nativeEvent)} />
    </div>}
    <div ref={refs.setFloating} className="simple-slash-menu tiptap-dropdown-menu-content simple-editor-context-menu"
      style={{ ...floatingStyles, visibility: visible ? "visible" : "hidden" }}>
      <div role="listbox" id={listId} aria-label="插入命令" aria-activedescendant={choices[selected] ? `${listId}-${selected}` : undefined}>
        {!explicit && !query?.text && <div className="simple-slash-query-hint">输入关键词筛选</div>}
        {[...new Set(choices.map(({ group }) => group))].map((group) => <div key={group} role="group" aria-label={group}>
          <div className="tiptap-dropdown-menu-label" aria-hidden="true">{group}</div>
          {choices.map((choice, index) => choice.group === group && (
          <button key={choice.label} id={`${listId}-${index}`} type="button" role="option" aria-selected={selected === index} tabIndex={-1}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => runChoice(choice)}>
            <choice.Icon aria-hidden="true" />{choice.label}
          </button>
          ))}
        </div>)}
      </div>
      {!choices.length && <div className="tiptap-dropdown-menu-label" role="status">没有匹配的命令</div>}
    </div>
    </>
  );
}
