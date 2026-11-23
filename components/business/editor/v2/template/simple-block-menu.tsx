"use client";

import "./simple-editor.scss";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import {
  Button as HeroButton,
  ColorArea,
  ColorField,
  ColorPicker,
  ColorSlider,
  ColorSwatch,
  ColorSwatchPicker,
  parseColor,
  type Color,
} from "@heroui/react";
import { autoUpdate, hide, offset, size, useFloating } from "@floating-ui/react";
import { DOMSerializer, Fragment, Slice, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { NodeSelection, Selection, TextSelection } from "@tiptap/pm/state";
import type { Editor } from "@tiptap/react";
import {
  ArrowDown, ArrowUp, ChevronRight, ClipboardCopy, Copy, Download, Eraser, GripVertical, SquareCode,
  Link, List, ListChecks, ListOrdered, PaintBucket, Pilcrow, Plus, Quote, Repeat2, Shuffle, Trash2,
} from "lucide-react";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { downloadResumeImage, getDownloadSource } from "./simple-image-download";
import { resumeHeaderMarker } from "@/features/resume/markdown/section-column";
import { resumeMarkdownLimit } from "@/features/resume/markdown/image";
import { normalizeResumeTextColor, resumeTextColors, type ResumeTextColorKind } from "@/features/resume/markdown/text-colors";
import { OverlayContainerContext } from "./hooks/use-overlay-container";
import { Button } from "./tiptap-ui-primitive/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuPortal,
  DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuSub, DropdownMenuSubContent,
  DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "./tiptap-ui-primitive/dropdown-menu";

/** 正文块的位置和直接父节点，对应顶层正文或局部栏内的一项。 */
type Block = { index: number; from: number; dom: HTMLElement; node: ProseMirrorNode; parent: ProseMirrorNode };

/** 拖放可命中块的边缘，也可将内容追加到一栏。 */
type BlockDrop = { dom: HTMLElement; after: boolean; into?: boolean };

/** 色板条目为文字颜色或高亮颜色，空值表示清除该类行内颜色。 */
type BlockColorChoice = { kind: ResumeTextColorKind; value: string | null; label: string };

const colorSections = [
  { kind: "text", label: "文字颜色", defaultLabel: "默认文字颜色" },
  { kind: "background", label: "高亮", defaultLabel: "清除高亮" },
] as const;

const blockColorMarkNames = { text: "resumeTextColor", background: "highlight" } as const;

/** 汇总块内可着色文字的当前颜色，混合颜色时不高亮任何一个预设。 */
function readBlockColorState(editor: Editor, node: ProseMirrorNode, kind: ResumeTextColorKind) {
  const type = editor.schema.marks[blockColorMarkNames[kind]];
  const colors = new Set<string | null>();
  let defaultHighlight = false;
  if (!type) return { enabled: false, active: undefined };
  node.descendants((child, _pos, parent) => {
    if (!child.isText || !child.text?.trim() || !parent?.type.allowsMarkType(type)) return;
    const mark = type.isInSet(child.marks);
    const color = normalizeResumeTextColor(mark?.attrs.color);
    colors.add(color);
    if (kind === "background" && mark && !color) defaultHighlight = true;
  });
  return { enabled: colors.size > 0, active: colors.size === 1 && !defaultHighlight ? colors.values().next().value : undefined };
}

/** 从文档位置读取顶层块或一栏的直接子项，列表和表格仍整体移动。 */
function blockAt(editor: Editor, from: number): Block | null {
  const { view, state: { doc } } = editor;
  const position = doc.resolve(from);
  const { parent, nodeAfter } = position;
  const element = view.nodeDOM(from);
  if (!nodeAfter || !(element instanceof HTMLElement) || element.hidden) return null;
  return { from, index: position.index(), dom: element, node: nodeAfter, parent };
}

/** 用当前 DOM 找回块的位置，栏内最多检查一层，列表和表格始终视为整块。 */
function findBlock(editor: Editor, element: HTMLElement | null): Block | null {
  const { view, state: { doc } } = editor;
  if (!element || element.hidden) return null;
  const lane = element.parentElement?.matches("[data-layout]") ? element.parentElement : null;
  const root = lane ?? element;
  if (root.parentElement !== view.dom) return null;
  for (let index = 0, from = 0; index < doc.childCount; index++) {
    const node = doc.child(index);
    if (view.nodeDOM(from) === root) {
      if (!lane) return { index, from, dom: element, node, parent: doc };
      for (let childIndex = 0, position = from + 1; childIndex < node.childCount; childIndex++) {
        const child = node.child(childIndex);
        if (view.nodeDOM(position) === element) {
          return { index: childIndex, from: position, dom: element, node: child, parent: node };
        }
        position += child.nodeSize;
      }
      return null;
    }
    from += node.nodeSize;
  }
  return null;
}

/** 光标或单块选区作为触屏和键盘的操作目标。 */
function getSelectedBlock(editor: Editor): Block | null {
  const { selection } = editor.state;
  const { $from } = selection;
  const depth = $from.depth >= 2 && $from.node(1).type.name === "layoutBlock" ? 2 : 1;
  // 节点选区的起点已经在块边缘，栏内选中的列表和图片无需再退到栏框。
  const from = selection instanceof NodeSelection && $from.parent.type.name === "layoutBlock"
    ? $from.pos
    : $from.depth ? $from.before(depth) : $from.pos;
  const block = blockAt(editor, from);
  return block && selection.to <= block.from + block.node.nodeSize ? block : null;
}

/** 转换菜单展示编辑器支持的常用块，标题级别和工具栏保持一致。 */
const blockTypes = [
  { id: "paragraph", label: "正文", Icon: Pilcrow },
  ...[1, 2, 3, 4].map((level) => ({ id: "heading", label: `${level} 级标题`, level })),
  { id: "bulletList", label: "无序列表", Icon: List },
  { id: "orderedList", label: "有序列表", Icon: ListOrdered },
  { id: "taskList", label: "任务列表", Icon: ListChecks },
  { id: "blockquote", label: "引用", Icon: Quote },
  { id: "codeBlock", label: "代码块", Icon: SquareCode },
] as const;

/** 根据实际块类型显示标题，包括不参与转换的图片、表格等内容。 */
function blockLabel(node: ProseMirrorNode) {
  if (node.type.name === "heading") return `${node.attrs.level} 级标题`;
  const labels: Record<string, string> = {
    image: "图片", table: "表格", horizontalRule: "分割线",
    layoutBlock: "布局块", rawHtml: "HTML 块",
  };
  return blockTypes.find(({ id }) => id === node.type.name)?.label ?? labels[node.type.name] ?? "内容块";
}

/** 转换文本块和简单列表；转为代码时只接受纯文本，不拆平复杂结构或静默丢弃格式。 */
function convertBlock(editor: Editor, block: Block, option: (typeof blockTypes)[number]) {
  const { node, index } = block;
  const level = "level" in option ? option.level : undefined;
  if (node.type.name === option.id && (!level || node.attrs.level === level)) return null;
  const { nodes } = editor.schema;
  const target = nodes[option.id];
  if (!target) return null;
  /** 列表项包装类型由目标节点决定。 */
  const isList = (name: string) => name === "bulletList" || name === "orderedList" || name === "taskList";
  /** 只有共享普通行内内容的节点才可保留标记转换。 */
  const isProse = (item: ProseMirrorNode) => item.type === nodes.paragraph || item.type === nodes.heading;
  let content = [node];
  if (isList(node.type.name)) {
    if (node.children.some((item) => item.childCount !== 1 || !isProse(item.firstChild!))) return null;
    content = node.children.map((item) => item.firstChild!);
  } else if (node.type === nodes.blockquote && node.children.every(isProse)) {
    content = [...node.children];
  } else if (node.type === nodes.codeBlock) {
    // 非代码块按 Markdown 段落序列化，不能无损保留代码缩进；保留原块而不是强行转换。
    if (node.textContent.includes("\n") || node.textContent.trim() !== node.textContent) return null;
  } else if (!isProse(node)) return null;

  const paragraphs = content.map((item) => nodes.paragraph.createChecked({ textAlign: item.attrs.textAlign ?? null }, item.content));
  let result: ProseMirrorNode[];
  if (option.id === "codeBlock") {
    // 代码块不能承载行内节点或标记；不把图片、链接等内容悄悄降级成文字。
    if (content.some((item) => item.attrs.textAlign || item.children.some((child) => !child.isText || child.marks.length))) return null;
    const text = content.map((item) => item.textContent).join("\n");
    result = [target.createChecked(null, text ? editor.schema.text(text) : null)];
  } else if (isList(option.id)) {
    const itemType = option.id === "taskList" ? nodes.taskItem : nodes.listItem;
    result = [target.createChecked(null, paragraphs.map((paragraph) => itemType.createChecked(null, paragraph)))];
  } else if (option.id === "blockquote") {
    result = [target.createChecked(null, paragraphs)];
  } else {
    result = content.map((item) => target.createChecked({ level, textAlign: item.attrs.textAlign ?? null }, item.content));
  }
  const replacement = Fragment.fromArray(result);
  return block.parent.canReplace(index, index + 1, replacement) ? replacement : null;
}

/** 上传占位不是已保存的正文，不能在上传途中复制或调整它所在的块。 */
function hasPendingUpload(node: ProseMirrorNode) {
  let hasUpload = node.type.name === "imageUpload";
  node.descendants((child) => {
    hasUpload ||= child.type.name === "imageUpload";
    return !hasUpload;
  });
  return hasUpload;
}

/** 提交一项块操作，再把光标恢复到操作后的块附近；不先聚焦以免创建失效事务。 */
function changeBlock(editor: Editor, block: Block, action: "duplicate" | "delete" | "up" | "down", notice: (message: string) => void) {
  const { tr } = editor.state;
  const { from, node, index, parent } = block;
  const to = from + node.nodeSize;
  let destination = from;
  if (action === "duplicate") {
    if (!parent.canReplaceWith(index + 1, index + 1, node.type, node.marks)) return;
    tr.insert(to, node);
    destination = to;
  } else if (action === "delete") {
    // 删除最后一块时仍保留一个可输入的顶层段落。
    if (parent.childCount === 1) tr.replaceWith(from, to, editor.schema.nodes.paragraph.create());
    else tr.delete(from, to);
  } else {
    const up = action === "up";
    const adjacent = parent.maybeChild(index + (up ? -1 : 1));
    if (!adjacent || hasPendingUpload(adjacent)) return;
    const start = up ? index - 1 : index;
    const replacement = Fragment.fromArray(up ? [node, adjacent] : [adjacent, node]);
    if (!parent.canReplace(start, start + 2, replacement)) return;
    tr.replaceWith(up ? from - adjacent.nodeSize : from, up ? to : to + adjacent.nodeSize, replacement);
    destination = from + (up ? -adjacent.nodeSize : adjacent.nodeSize);
  }
  if (!tr.docChanged) return;
  // 复制含本地图片的块也需要遵守原稿上限，避免生成无法保存的文档。
  if (action === "duplicate" && (editor.markdown?.serialize(tr.doc.toJSON()).length ?? 0) > resumeMarkdownLimit) {
    notice("创建副本后会超过简历内容上限");
    return;
  }
  tr.setSelection(Selection.near(tr.doc.resolve(Math.min(destination, tr.doc.content.size)))).scrollIntoView();
  editor.view.dispatch(tr);
  editor.view.focus();
}

/** 在一次事务内换栏或排序，保留空栏、原有格式和一级标题的页眉锚点。 */
function moveToEdge(editor: Editor, source: Block, target: BlockDrop) {
  const live = findBlock(editor, source.dom);
  const anchor = findBlock(editor, target.dom);
  if (!editor.isEditable || !live || live.node !== source.node || !anchor || live.dom === anchor.dom) return;
  const { doc, tr } = editor.state;
  const end = live.from + live.node.nodeSize;
  const insert = target.into
    ? anchor.from + anchor.node.nodeSize - 1
    : anchor.from + (target.after ? anchor.node.nodeSize : 0);
  const $target = doc.resolve(insert);
  if (insert >= live.from && insert <= end ||
      !$target.parent.canReplaceWith($target.index(), $target.index(), live.node.type, live.node.marks) ||
      (live.node.type.name === "layoutBlock" && $target.depth > 0)) return;

  let restoredHeader: { from: number; size: number } | undefined;
  const isTitle = live.node.type.name === "heading" && live.node.attrs.level === 1;
  if (isTitle && live.parent !== doc && $target.depth === 0) {
    // 用原来所属的页眉边界恢复通栏标题，避免增加一组正文分段。
    doc.forEach((node, from) => {
      if (from >= live.from) return;
      if (node.type.name === "rawHtml" && String(node.attrs.raw).trim() === resumeHeaderMarker) {
        restoredHeader = { from, size: node.nodeSize };
      } else if (node.type.name === "heading" && node.attrs.level <= 2) restoredHeader = undefined;
    });
  }
  if (isTitle && live.parent === doc && $target.depth > 0) {
    tr.replaceWith(live.from, end, editor.schema.nodes.rawHtml.create({ raw: resumeHeaderMarker }));
  } else if (live.parent.childCount === 1) {
    tr.replaceWith(live.from, end, editor.schema.nodes.paragraph.create());
  } else {
    tr.delete(live.from, end);
  }

  const position = tr.mapping.map(restoredHeader?.from ?? insert);
  const $position = tr.doc.resolve(position);
  const placeholder = $position.parent.type.name === "layoutBlock" && $position.parent.childCount === 1
    ? $position.parent.firstChild : null;
  let placed = position;
  if (restoredHeader) tr.replaceWith(position, position + restoredHeader.size, live.node);
  else if (placeholder?.type.name === "paragraph" && !placeholder.content.size) {
    placed = $position.start();
    tr.replaceWith(placed, placed + placeholder.nodeSize, live.node);
  } else tr.insert(position, live.node);
  tr.setSelection(NodeSelection.isSelectable(live.node)
    ? NodeSelection.create(tr.doc, placed)
    : Selection.near(tr.doc.resolve(placed)));
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
}

/** 收集块中可清除的标记，保留扩展声明不能清除的标记。 */
function clearableMarks(editor: Editor, node: ProseMirrorNode) {
  const preserved = editor.extensionManager.nonClearableMarks;
  const types = new Set<ProseMirrorNode["marks"][number]["type"]>();
  node.descendants((child) => {
    for (const { type } of child.marks) if (!preserved.includes(type.name)) types.add(type);
  });
  return types;
}

/** 在当前块左侧浮动显示操作入口，桌面支持悬停，手机从光标所在块点按。 */
export function SimpleBlockMenu({ editor, surface, paused, onInsert }: {
  editor: Editor;
  surface: HTMLElement;
  paused: boolean;
  /** V2 的插入菜单入口，V1 沿用自己的工具栏。 */
  onInsert?: (position: number) => void;
}) {
  const [hovered, setHovered] = useState<HTMLElement | null>(null);
  const [locked, setLocked] = useState<Block | null>(null);
  const [recentColors, setRecentColors] = useState<BlockColorChoice[]>([]);
  // 保存触发取色的块和锚点；关闭 Radix 菜单后，取色浮层不跟随鼠标换块。
  const [customPicker, setCustomPicker] = useState<{ kind: ResumeTextColorKind; target: Block } | null>(null);
  const colorAnchor = useRef<HTMLButtonElement>(null);
  const openingColorPopover = useRef(false);
  // 保留 HeroUI 的颜色对象，避免每次拖动后转成 HEX 丢失灰色或黑色的色相。
  const [customPickerColor, setCustomPickerColor] = useState(() => parseColor("#3366cc"));
  const cancelGesture = useRef<(() => void) | null>(null);
  const notice = useNotice();
  const dom = editor.view.dom;
  const boundary = surface.closest<HTMLElement>(".rich-scroll") ?? undefined;
  const block = paused ? null : locked
    ?? (customPicker && findBlock(editor, customPicker.target.dom))
    ?? findBlock(editor, hovered) ?? getSelectedBlock(editor);
  const current = locked ? findBlock(editor, locked.dom) : block;
  const valid = !!current && (!locked || current.node === locked.node);
  const available = valid && !hasPendingUpload(current.node);
  const currentDom = current?.dom;
  const { refs, floatingStyles, isPositioned, middlewareData } = useFloating({
    // 块手柄以目标块顶部定位，只有目标比按钮行矮时才上移到垂直居中。
    placement: "left-start",
    strategy: "fixed",
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(({ rects }) => ({
        crossAxis: Math.min(0, (rects.reference.height - rects.floating.height) / 2),
      })),
      hide({ boundary, padding: { top: 44 } }),
      size({ apply({ elements, rects }) {
        // 选中提示沿用手柄的定位参考，滚动时和正文块一起移动。
        elements.floating.style.setProperty("--simple-block-width", `${rects.reference.width}px`);
        elements.floating.style.setProperty("--simple-block-height", `${rects.reference.height}px`);
      } }),
    ],
  });

  useLayoutEffect(() => {
    refs.setReference(currentDom ?? null);
    return () => refs.setReference(null);
  }, [currentDom, refs]);

  useEffect(() => {
    if (paused) return;
    /** 找到指针下可操作的块，经过左侧入口时保留目标。 */
    function onPointerOver(event: PointerEvent) {
      if (event.pointerType !== "mouse" || !(event.target instanceof Element)) return;
      let target = event.target;
      if (!dom.contains(target) || target === dom) return;
      while (target.parentElement && target.parentElement !== dom &&
          !(target.parentElement.matches("[data-layout]"))) target = target.parentElement;
      if (target instanceof HTMLElement) setHovered(target);
    }
    /** 光标移出面板后恢复为当前选区所处的块。 */
    function clearHover() { setHovered(null); }
    dom.addEventListener("pointerover", onPointerOver);
    surface.addEventListener("pointerleave", clearHover);
    return () => {
      dom.removeEventListener("pointerover", onPointerOver);
      surface.removeEventListener("pointerleave", clearHover);
    };
  }, [dom, editor, paused, surface]);

  useEffect(() => {
    if (paused || (locked && !valid)) setLocked(null);
    if (paused) {
      setHovered(null);
      setCustomPicker(null);
    }
  }, [locked, paused, valid]);

  useEffect(() => () => cancelGesture.current?.(), [editor, paused]);

  /** 短按打开菜单，拖动跨过阈值后显示跟手拖影与落点阴影。键盘仍由菜单原语处理。 */
  function startGesture(event: ReactPointerEvent<HTMLButtonElement>, source: Block) {
    if (!event.isPrimary || event.button !== 0 || event.ctrlKey) return;
    event.preventDefault();
    cancelGesture.current?.();
    const handle = event.currentTarget;
    const pointer = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    let x = startX;
    let y = startY;
    let dragging = false;
    let frame = 0;
    let target: BlockDrop | null = null;
    // 裁切面板外的拖影，避免它撑大正文并反复触发边缘滚动。
    const layer = document.createElement("div");
    layer.className = "simple-block-drag-layer";
    layer.inert = true;
    layer.setAttribute("aria-hidden", "true");
    const line = document.createElement("div");
    line.className = "simple-block-drop-line";

    const preview = document.createElement("div");
    preview.className = "simple-block-drag-preview";
    const toolbar = surface.querySelector(".editor-toolbar");
    let blocks: HTMLElement[] = [];
    let measuredDoc: ProseMirrorNode | null = null;

    /** 仅在文档变更时重建顶层节点索引，跳过协作光标等装饰元素。 */
    function refreshBlocks() {
      if (measuredDoc === editor.state.doc) return;
      measuredDoc = editor.state.doc;
      blocks = [];
      measuredDoc.forEach((_node, pos) => {
        const element = editor.view.nodeDOM(pos);
        if (element instanceof HTMLElement && !element.hidden) blocks.push(element);
      });
    }

    /** 按当前可见坐标二分查找块边缘，滚动中也保持拖影和落点对齐。 */
    function locate() {
      const panel = (boundary ?? surface).getBoundingClientRect();
      const origin = surface.getBoundingClientRect();
      const top = Math.max(panel.top, toolbar?.getBoundingClientRect().bottom ?? panel.top);
      preview.style.transform = `translate3d(${x - origin.left + 12}px, ${y - origin.top + 8}px, 0)`;
      target = null;
      line.removeAttribute("data-editor-layout-drop");
      line.style.height = "";
      if (x < panel.left || x > panel.right || y < top || y > panel.bottom) {
        line.hidden = true;
        return 0;
      }
      const scroll = y < top + 24 ? -8 : y > panel.bottom - 24 ? 8 : 0;
      const element = document.elementFromPoint(x, y);
      const lane = element?.closest<HTMLElement>("[data-layout]");
      if (lane && editor.view.dom.contains(lane) && source.node.type.name !== "layoutBlock") {
        let child = element;
        while (child && child !== lane && child.parentElement !== lane) child = child.parentElement;
        const block = child instanceof HTMLElement && child !== lane ? findBlock(editor, child) : null;
        if (block && block.dom !== source.dom) {
          const rect = block.dom.getBoundingClientRect();
          showLine(block.dom, y >= (rect.top + rect.bottom) / 2, origin);
        } else if (!block) {
          target = { dom: lane, after: false, into: true };
          const rect = lane.getBoundingClientRect();
          // 用编辑器外的覆盖层高亮，避免 ProseMirror 把临时属性当作正文变化。
          line.dataset.editorLayoutDrop = lane.dataset.layout;
          line.style.transform = `translate3d(${rect.left - origin.left}px, ${rect.top - origin.top}px, 0)`;
          line.style.width = `${rect.width}px`;
          line.style.height = `${rect.height}px`;
          line.hidden = false;
        } else line.hidden = true;
        return scroll;
      }
      refreshBlocks();
      let left = 0;
      let right = blocks.length - 1;
      while (left < right) {
        const mid = (left + right) >>> 1;
        if (blocks[mid].getBoundingClientRect().bottom < y) left = mid + 1;
        else right = mid;
      }
      const candidate = blocks[left];
      if (candidate) {
        const rect = candidate.getBoundingClientRect();
        const after = y >= (rect.top + rect.bottom) / 2;
        // 紧邻原位置的两条边都不会移动块，因此也不显示落点阴影。
        if (candidate !== source.dom && blocks[left + (after ? 1 : -1)] !== source.dom) {
          showLine(candidate, after, origin);
        }
      }
      line.hidden = !target;
      return scroll;
    }

    /** 将插入线对准当前块的上缘或下缘。 */
    function showLine(element: HTMLElement, after: boolean, origin: DOMRect) {
      const rect = element.getBoundingClientRect();
      target = { dom: element, after };
      line.style.transform = `translate3d(${rect.left - origin.left}px, ${(after ? rect.bottom : rect.top) - origin.top - 4}px, 0)`;
      line.style.width = `${rect.width}px`;
      line.hidden = false;
    }

    /** 指针或滚动事件共用下一帧，只有持续贴边且仍能滚动时才主动续帧。 */
    function schedule() {
      if (!frame && dragging) frame = requestAnimationFrame(tick);
    }
    /** 每帧最多读取一次落点，指针静止时停止测量正文。 */
    function tick() {
      frame = 0;
      const delta = locate();
      if (boundary && delta) {
        const previous = boundary.scrollTop;
        boundary.scrollTop += delta;
        if (boundary.scrollTop !== previous) schedule();
      }
    }
    /** 指针捕获让触屏与鼠标离开手柄后仍能完成或取消同一次拖动。 */
    function move(e: PointerEvent) {
      if (e.pointerId !== pointer) return;
      x = e.clientX;
      y = e.clientY;
      if (!dragging) {
        if (Math.hypot(x - startX, y - startY) < 5) return;
        dragging = true;
        // 只序列化正文，避免把图片调整手柄、协作光标等实时控件复制进拖影。
        preview.append(DOMSerializer.fromSchema(editor.schema).serializeNode(source.node));
        preview.style.width = `${source.dom.getBoundingClientRect().width}px`;
        line.hidden = true;
        layer.append(line, preview);
        surface.append(layer);
        document.addEventListener("scroll", schedule, true);
      }
      schedule();
    }
    /** 取消和卸载时清除浮层、指针捕获及外部监听。 */
    function cleanup() {
      cancelAnimationFrame(frame);
      layer.remove();
      document.removeEventListener("scroll", schedule, true);
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", finish);
      handle.removeEventListener("pointercancel", cleanup);
      handle.removeEventListener("lostpointercapture", cleanup);
      document.removeEventListener("keydown", escape);
      if (handle.hasPointerCapture(pointer)) handle.releasePointerCapture(pointer);
      cancelGesture.current = null;
    }
    /** Esc 可撤销仍未提交的手柄手势。 */
    function escape(e: KeyboardEvent) { if (e.key === "Escape") cleanup(); }
    /** 放开指针时提交一次移动，轻点则打开已锁定块的菜单。 */
    function finish(e: PointerEvent) {
      if (e.pointerId !== pointer) return;
      x = e.clientX;
      y = e.clientY;
      if (dragging) locate();
      cleanup();
      if (editor.isDestroyed || !editor.isEditable) return;
      if (dragging) {
        if (target) moveToEdge(editor, source, target);
      } else if (findBlock(editor, source.dom)?.node === source.node) setLocked(locked ? null : source);
    }
    handle.setPointerCapture(pointer);
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", finish);
    handle.addEventListener("pointercancel", cleanup);
    handle.addEventListener("lostpointercapture", cleanup);
    document.addEventListener("keydown", escape);
    cancelGesture.current = cleanup;
  }

  /** 重新确认锁定的目标块，协作更新后不使用缓存位置。 */
  function liveBlock(target = locked) {
    if (!target || !editor.isEditable || editor.isDestroyed || paused) return null;
    const live = findBlock(editor, target.dom);
    return live?.node === target.node && !hasPendingUpload(live.node) ? live : null;
  }

  /** 将富文本和纯文本同时放入剪贴板，旧浏览器使用纯文本。 */
  async function copy(live: Block) {
    const { dom: html, text } = editor.view.serializeForClipboard(new Slice(Fragment.from(live.node), 0, 0));
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({
          "text/html": new Blob([html.innerHTML], { type: "text/html" }),
          "text/plain": new Blob([text], { type: "text/plain" }),
        })]);
      } else {
        await navigator.clipboard.writeText(text);
      }
      notice("已复制此块");
    } catch {
      notice("无法复制此块");
    }
  }

  /** 提交菜单中的块操作。 */
  function run(action: "copy" | Parameters<typeof changeBlock>[2]) {
    const live = liveBlock();
    if (!live) return;
    if (action === "copy") void copy(live);
    else changeBlock(editor, live, action, notice);
  }

  /** 仅在菜单持有焦点时使用快捷键，避免接管正文和浏览器操作。 */
  function handleMenuKey(event: ReactKeyboardEvent) {
    if (event.defaultPrevented || event.repeat || event.altKey || event.nativeEvent.isComposing) return;
    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    const action = mod && event.shiftKey && key === "c" ? "copy"
      : mod && !event.shiftKey && key === "d" ? "duplicate"
      : !event.shiftKey && (key === "delete" || (mod && key === "backspace")) ? "delete"
      : null;
    if (!action) return;
    event.preventDefault();
    run(action);
    setLocked(null);
  }

  /** 清除目标块内的行内格式，不改变块类型、对齐、列表或表格结构。 */
  function resetBlockFormatting() {
    const live = liveBlock();
    if (!live) return;
    const { tr } = editor.state;
    for (const mark of clearableMarks(editor, live.node)) {
      tr.removeMark(live.from, live.from + live.node.nodeSize, mark);
    }
    if (tr.docChanged) editor.view.dispatch(tr);
    editor.view.focus();
  }

  /** 从当前有效块下载图片，和选图工具栏共用地址校验与错误提示。 */
  function downloadImage() {
    const live = liveBlock();
    const source = live && getDownloadSource(live.node);
    if (source) return downloadResumeImage(source, surface.ownerDocument, notice);
  }

  /** 对整块的可标记文字设置单一颜色，只替换本次操作对应的标记。 */
  function applyBlockColor(choice: BlockColorChoice, target = locked) {
    const live = liveBlock(target);
    const type = editor.schema.marks[blockColorMarkNames[choice.kind]];
    if (!live || !type) return false;
    const { tr, doc } = editor.state;
    const end = live.from + live.node.nodeSize;
    if (choice.value) {
      const mark = type.create({ color: choice.value });
      // 文本块一次着色，行内格式之间的空格也使用同一个颜色。
      doc.nodesBetween(live.from, end, (node, position) => {
        if (!node.isTextblock || !node.type.allowsMarkType(type) || !node.textContent.trim()) return;
        tr.addMark(position + 1, position + node.nodeSize - 1, mark);
      });
      setRecentColors((recent) => [choice, ...recent.filter((item) => item.kind !== choice.kind || item.value !== choice.value)].slice(0, 3));
    } else {
      tr.removeMark(live.from, end, type);
    }
    if (tr.docChanged) editor.view.dispatch(tr);
    if (!customPicker) editor.view.focus();
    return true;
  }

  /** 在验证过的块位置提交转换，并将光标带回正文。 */
  function turnInto(option: (typeof blockTypes)[number]) {
    const live = liveBlock();
    const replacement = live && convertBlock(editor, live, option);
    if (!live || !replacement) return;
    const tr = editor.state.tr.replaceWith(live.from, live.from + live.node.nodeSize, replacement);
    tr.setSelection(Selection.near(tr.doc.resolve(live.from))).scrollIntoView();
    editor.view.dispatch(tr);
    editor.view.focus();
  }

  /** 空段落直接打开插入菜单，否则先在当前块之后新建一个空段落。 */
  function insertAfter(source: Block) {
    const live = findBlock(editor, source.dom);
    if (!onInsert || !editor.isEditable || !live || live.node !== source.node) return;
    const { tr } = editor.state;
    const paragraph = editor.schema.nodes.paragraph;
    let position = live.from + 1;
    if (live.node.type !== paragraph || live.node.content.size) {
      if (!live.parent.canReplaceWith(live.index + 1, live.index + 1, paragraph)) return;
      position = live.from + live.node.nodeSize + 1;
      tr.insert(position - 1, paragraph.create());
    }
    tr.setSelection(TextSelection.create(tr.doc, position)).scrollIntoView();
    editor.view.dispatch(tr);
    editor.view.focus();
    onInsert(position);
  }

  /** 取消取色时只关闭浮层，不提交编辑事务。 */
  function closeColorPicker() {
    setCustomPicker(null);
  }

  /** 复用当前色板的颜色类别，随机取色也只改草稿。 */
  function shuffleColor() {
    const hue = Math.floor(Math.random() * 360);
    const saturation = 50 + Math.floor(Math.random() * 50);
    const lightness = 40 + Math.floor(Math.random() * 30);
    setCustomPickerColor(parseColor(`hsl(${hue}, ${saturation}%, ${lightness}%)`));
  }

  /** 提交时重新校验原始块，避免协作期间把颜色应用到其他内容。 */
  function confirmCustomColor(kind: ResumeTextColorKind, target: Block, color: Color) {
    const value = color.toString("hex").toLowerCase();
    if (!applyBlockColor({
      kind, value, label: `自定义${kind === "text" ? "文字" : "高亮"} ${value}`,
    }, target)) notice("内容块已变化，请重新打开颜色菜单");
    closeColorPicker();
  }

  if (!block || !available) return null;
  const previous = current.parent.maybeChild(current.index - 1);
  const next = current.parent.maybeChild(current.index + 1);
  const colors = {
    text: readBlockColorState(editor, current.node, "text"),
    background: readBlockColorState(editor, current.node, "background"),
  };
  const canReset = !!locked && clearableMarks(editor, current.node).size > 0;
  const downloadSource = getDownloadSource(current.node);
  const options = locked ? blockTypes.map((option) => ({ option, enabled: !!convertBlock(editor, current, option) })) : [];
  const shortcutMod = /Mac|iPhone|iPad/.test(surface.ownerDocument.defaultView?.navigator.platform ?? "") ? "⌘" : "Ctrl+";

  /** 渲染带预览的菜单项，沿用其他编辑器菜单的整行选中样式。 */
  function renderColorChoice(choice: BlockColorChoice) {
    const { kind, label, value } = choice;
    return (
      <DropdownMenuItem key={`${kind}:${value}`} disabled={!colors[kind].enabled}
        data-active-state={colors[kind].active === value ? "on" : "off"} onSelect={() => applyBlockColor(choice)}>
        <span aria-hidden="true" className="simple-block-color-swatch" data-kind={kind}
          style={kind === "text" ? { color: value ?? undefined } : { backgroundColor: value ?? undefined }}>
          {kind === "text" ? "A" : null}
        </span>
        {label}
      </DropdownMenuItem>
    );
  }

  return (
    <OverlayContainerContext.Provider value={surface}>
      <DropdownMenu modal={false} open={!!locked} onOpenChange={(open) => setLocked(open ? current : null)}>
        <div ref={refs.setFloating} className="simple-block-handle"
          data-hovered={hovered === current.dom || undefined} data-color-picker-open={!!customPicker || undefined}
          data-block-type={current.node.type.name}
          style={{ ...floatingStyles, visibility: isPositioned && !middlewareData.hide?.referenceHidden ? "visible" : "hidden" }}>
          {locked && <span aria-hidden="true" className="simple-block-selection" />}
          {onInsert && (
            <Button type="button" variant="ghost" aria-label="在此插入内容" title="在此插入内容"
              onPointerDown={(event) => event.preventDefault()} onClick={() => insertAfter(current)}>
              <Plus className="tiptap-button-icon" />
            </Button>
          )}
          <DropdownMenuTrigger asChild>
            <Button ref={colorAnchor} type="button" variant="ghost" aria-label="块操作" title="点击打开块操作，拖动可调整顺序或换栏"
              onPointerDown={(event) => startGesture(event, current)}>
              <GripVertical className="tiptap-button-icon" />
            </Button>
          </DropdownMenuTrigger>
        </div>
        <DropdownMenuContent className="simple-editor-context-menu simple-block-actions" side="right" onKeyDown={handleMenuKey}
          onCloseAutoFocus={(event) => {
            // 交给 HeroUI 浮层处理焦点，避免 Radix 把焦点拉回手柄。
            if (openingColorPopover.current) {
              openingColorPopover.current = false;
              event.preventDefault();
            }
          }}
          collisionBoundary={boundary} collisionPadding={{ top: 48, left: 6, right: 6, bottom: 6 }}>
          <DropdownMenuLabel>{blockLabel(current.node)}</DropdownMenuLabel>
          {/* 「颜色」包含两类行内样式，高亮是其中一组。 */}
          <DropdownMenuSub>
            <DropdownMenuSubTrigger disabled={!colors.text.enabled && !colors.background.enabled}>
              <PaintBucket aria-hidden="true" />颜色<ChevronRight className="simple-block-chevron" aria-hidden="true" />
            </DropdownMenuSubTrigger>
            <DropdownMenuPortal container={surface}>
              <DropdownMenuSubContent className="simple-editor-context-menu simple-block-actions simple-block-colors" sideOffset={6}
                collisionBoundary={boundary} collisionPadding={{ top: 48, left: 6, right: 6, bottom: 6 }}>
                {recentColors.length > 0 && <>
                  <DropdownMenuLabel>最近使用</DropdownMenuLabel>
                  {recentColors.map(renderColorChoice)}
                  <DropdownMenuSeparator />
                </>}
                {colorSections.map(({ kind, label, defaultLabel }, index) => (
                  <DropdownMenuGroup key={kind}>
                    {index > 0 && <DropdownMenuSeparator />}
                    <DropdownMenuLabel>{label}</DropdownMenuLabel>
                    {renderColorChoice({ kind, value: null, label: defaultLabel })}
                    <DropdownMenuItem disabled={!colors[kind].enabled} onSelect={() => {
                      // 先离开 Radix 菜单，避免它拦截取色器输入框和滑块的键盘事件。
                      const target = liveBlock();
                      if (!target) return;
                      openingColorPopover.current = true;
                      setCustomPickerColor(parseColor(colors[kind].active ?? (kind === "text" ? "#3366cc" : "#dcfce7")));
                      setCustomPicker({ kind, target });
                    }}>
                      <PaintBucket aria-hidden="true" />{kind === "text" ? "自定义文字颜色" : "自定义高亮颜色"}
                    </DropdownMenuItem>
                    {resumeTextColors.map((color) => renderColorChoice({
                      kind, value: color[kind], label: `${color.label}${kind === "text" ? "文字" : "高亮"}`,
                    }))}
                  </DropdownMenuGroup>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger disabled={!options.some(({ enabled }) => enabled)}>
              <Repeat2 aria-hidden="true" />转换为<ChevronRight className="simple-block-chevron" aria-hidden="true" />
            </DropdownMenuSubTrigger>
            <DropdownMenuPortal container={surface}>
              <DropdownMenuSubContent className="simple-editor-context-menu simple-block-actions" sideOffset={6} collisionBoundary={boundary}>
                {options.map(({ option, enabled }) => (
                  <DropdownMenuItem key={option.label} disabled={!enabled} onSelect={() => turnInto(option)}>
                    {"Icon" in option ? <option.Icon aria-hidden="true" /> : <span className="simple-block-heading-icon" aria-hidden="true">H{option.level}</span>}
                    {option.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => run("duplicate")}><Copy aria-hidden="true" />创建副本<DropdownMenuShortcut>{shortcutMod}D</DropdownMenuShortcut></DropdownMenuItem>
          <DropdownMenuItem onSelect={() => run("copy")}><ClipboardCopy aria-hidden="true" />复制到剪贴板<DropdownMenuShortcut>{shortcutMod}Shift+C</DropdownMenuShortcut></DropdownMenuItem>
          {/* 编辑器正文没有持久块 ID，不生成刷新后会失效的链接。 */}
          <DropdownMenuItem disabled><Link aria-hidden="true" />复制锚点链接</DropdownMenuItem>
          <DropdownMenuSeparator />
          {canReset && <DropdownMenuItem onSelect={resetBlockFormatting}><Eraser aria-hidden="true" />重置格式</DropdownMenuItem>}
          {current.node.type.name === "image" && <DropdownMenuItem disabled={!current.node.attrs.width} onSelect={() => {
            // 在块菜单恢复自然宽度，让图片浮条专注于对齐、说明与文件操作。
            const block = liveBlock();
            if (block?.node.type.name === "image") editor.view.dispatch(editor.state.tr.setNodeMarkup(block.from, undefined, { ...block.node.attrs, width: null, height: null }));
          }}><Repeat2 aria-hidden="true" />恢复图片原尺寸</DropdownMenuItem>}
          {downloadSource && <DropdownMenuItem onSelect={() => void downloadImage()}><Download aria-hidden="true" />下载图片</DropdownMenuItem>}
          <DropdownMenuItem disabled={!previous || hasPendingUpload(previous)} onSelect={() => run("up")}><ArrowUp aria-hidden="true" />上移</DropdownMenuItem>
          <DropdownMenuItem disabled={!next || hasPendingUpload(next)} onSelect={() => run("down")}><ArrowDown aria-hidden="true" />下移</DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={() => run("delete")}><Trash2 aria-hidden="true" />删除此块<DropdownMenuShortcut>Del</DropdownMenuShortcut></DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {/* 取色控件在普通 HeroUI Popover 内，不放进 Radix 菜单或模态弹窗。 */}
      {customPicker && (
        <ColorPicker value={customPickerColor} onChange={setCustomPickerColor}>
          <ColorPicker.Popover
            isOpen
            isNonModal
            onOpenChange={(open) => { if (!open) closeColorPicker(); }}
            triggerRef={colorAnchor}
            placement="bottom start"
            aria-label={customPicker.kind === "text" ? "自定义文字颜色" : "自定义高亮颜色"}
            className="studio-theme-popover simple-block-color-picker z-[110]"
          >
            <ColorSwatchPicker aria-label="颜色预设" className="studio-theme-presets" size="xs" variant="square">
              {resumeTextColors.map((preset) => (
                <ColorSwatchPicker.Item key={preset.key} color={preset[customPicker.kind]} aria-label={preset.label}>
                  <ColorSwatchPicker.Swatch />
                </ColorSwatchPicker.Item>
              ))}
            </ColorSwatchPicker>
            <ColorArea aria-label="颜色区域" className="studio-theme-area"
              colorSpace="hsb" xChannel="saturation" yChannel="brightness">
              <ColorArea.Thumb />
            </ColorArea>
            <div className="studio-theme-controls">
              <ColorSlider aria-label="色相" colorSpace="hsb" channel="hue" className="studio-theme-slider">
                <ColorSlider.Track><ColorSlider.Thumb /></ColorSlider.Track>
              </ColorSlider>
              <HeroButton isIconOnly aria-label="随机取色" size="sm" variant="tertiary" onPress={shuffleColor}>
                <Shuffle size={16} />
              </HeroButton>
            </div>
            <ColorField aria-label="十六进制色值" className="studio-theme-field">
              <ColorField.Group variant="secondary">
                <ColorField.Prefix><ColorSwatch size="xs" /></ColorField.Prefix>
                <ColorField.Input />
              </ColorField.Group>
            </ColorField>
            <div className="flex justify-end gap-2">
              <HeroButton size="sm" variant="secondary" onPress={closeColorPicker}>取消</HeroButton>
              <HeroButton size="sm" variant="primary" onPress={() => confirmCustomColor(customPicker.kind, customPicker.target, customPickerColor)}>
                应用颜色
              </HeroButton>
            </div>
          </ColorPicker.Popover>
        </ColorPicker>
      )}
    </OverlayContainerContext.Provider>
  );
}
