"use client";

import "./simple-editor.scss";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, useEffectEvent } from "react";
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
import { NodeSelection, Selection, TextSelection, type Transaction } from "@tiptap/pm/state";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  ArrowDown, ArrowUp, ChevronRight, ClipboardCopy, Columns2, Columns3, Copy, Download, Eraser, GripVertical, SquareCode,
  Link, List, ListChecks, ListOrdered, PaintBucket, Pilcrow, Plus, Quote, Repeat2, Ruler, Shuffle, SlidersHorizontal, Trash2,
} from "lucide-react";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { downloadResumeImage, getDownloadSource } from "./simple-image-download";
import { skillProgressFromNode, updateSkillProgressAttribute } from "@/features/editor/content/skill-progress-node";
import type { SkillProgress } from "@/features/resume/markdown/skill-progress";
import { ContextToolPosition } from "./simple-context-tools";
import { SimpleSkillSettings, type SkillSettingsSection } from "./simple-skill-settings";
import { columnContentDepth } from "@/features/editor/content/column-content";
import { applyParallelLayout, isParallelItem, parallelDepth } from "@/features/editor/content/parallel-layout-node";
import { parallelColumns, parallelGaps, parallelLayoutSettings } from "@/features/resume/markdown/parallel-layout";
import { assignSelectionToColumns, wrapSelectionInLayout } from "@/features/editor/content/layout-selection";
import { resumeHeaderMarker } from "@/features/resume/markdown/section-column";
import { resumeMarkdownLimit } from "@/features/resume/markdown/image";
import { normalizeResumeTextColor, resumeTextColors, type ResumeTextColorKind } from "@/features/resume/markdown/text-colors";
import { OverlayContainerContext } from "./hooks/use-overlay-container";
import { Button } from "./tiptap-ui-primitive/button";
import { layoutSelectionKey, moveLayoutSelection, readLayoutRows, type LayoutSelection } from "./simple-layout-rows";
import { chapterSelectionKey, createChapterSelectionPlugin, findChapterAt, moveChapter, readChapterRanges } from "./simple-chapter-selection";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuPortal, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuSub, DropdownMenuSubContent,
  DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "./tiptap-ui-primitive/dropdown-menu";

/** 正文块的位置和直接父节点，对应顶层正文或局部栏内的一项。 */
type Block = { index: number; from: number; dom: HTMLElement; node: ProseMirrorNode; parent: ProseMirrorNode };

/** 拖放可命中块的边缘，也可将内容追加到一栏。 */
type BlockDrop = { dom: HTMLElement; after: boolean; into?: boolean; parallel?: boolean };

/** 色板条目为文字颜色或高亮颜色，空值表示清除该类行内颜色。 */
type BlockColorChoice = { kind: ResumeTextColorKind; value: string | null; label: string };
/** 六点菜单的自定义取色也覆盖图标节点属性。 */
type CustomColorKind = ResumeTextColorKind | "icon";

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

/** 双栏内容容器与旧布局栏都允许给直接正文子块显示工具。 */
const columnContentSelector = '[data-columns-flow="true"], [data-column]';
const blockParentSelector = `${columnContentSelector}, [data-layout], [data-parallel]`;

/** 找出该容器下的直接子块，列表和表格内部不会额外产生手柄。 */
function directBlockElement(element: Element, container: HTMLElement): HTMLElement | null {
  let child = element;
  while (child !== container && child.parentElement && child.parentElement !== container) child = child.parentElement;
  return child instanceof HTMLElement && child.parentElement === container ? child : null;
}

/** 从 DOM 核对正文节点；只有解析栏框落点时才把独立栏视作目标节点。 */
function findBlock(editor: Editor, element: HTMLElement | null, includeLane = false): Block | null {
  const { view, state: { doc } } = editor;
  if (!element || element.hidden || (!includeLane && element.matches("[data-column]"))) return null;
  const path = [element];
  for (let parent = element.parentElement; parent !== view.dom; parent = parent.parentElement) {
    // 宽度适配的内层网格不是文档节点，文档位置由外层并排组提供。
    if (parent?.matches("[data-parallel]")) continue;
    if (!parent?.matches(`${blockParentSelector}, [data-parallel-container], [data-columns="true"]`)) return null;
    path.push(parent);
  }
  let block: Block | null = null;
  for (const target of path.reverse()) {
    const parent: ProseMirrorNode = block?.node ?? doc;
    let from: number = block ? block.from + 1 : 0;
    block = null;
    for (let index = 0; index < parent.childCount; index++) {
      const node = parent.child(index);
      if (view.nodeDOM(from) === target) {
        block = { index, from, dom: target, node, parent };
        break;
      }
      from += node.nodeSize;
    }
    if (!block) return null;
  }
  return block;
}

/** 光标或单块选区作为触屏和键盘的目标；双栏内使用最近的直接正文块。 */
function getSelectedBlock(editor: Editor): Block | null {
  const { selection } = editor.state;
  const { $from } = selection;
  const columnDepth = columnContentDepth($from);
  // 旧布局嵌在双栏中时，触屏光标仍定位到旧布局的正文块。
  const insideLayout = $from.depth > columnDepth && $from.node(columnDepth + 1).type.name === "layoutBlock";
  const parentDepth = parallelDepth($from) || columnDepth + Number(insideLayout);
  // 节点选区已经在块的边缘；列表或表格中的光标仍定位到整个块。
  const from = $from.depth > parentDepth ? $from.before(parentDepth + 1) : $from.pos;
  const block = blockAt(editor, from);
  return block && !block.dom.matches("[data-column]") && selection.to <= block.from + block.node.nodeSize ? block : null;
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
    image: "图片", table: "表格", horizontalRule: "分割线", skillProgress: "技能进度条",
    parallelBlock: "并排布局", layoutBlock: "布局块", twoColumnBlock: "双栏", flowColumnBlock: "双栏", rawHtml: "HTML 块",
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
    // 删除容器的最后一块时仍保留一个可输入的段落。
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

/** 判断普通拖放能否将节点放入已有栏容器，避免写入不支持嵌套的围栏。 */
function canDropInsideLane(node: ProseMirrorNode) {
  return !["layoutBlock", "flowColumnBlock", "twoColumnBlock", "twoColumnLane"].includes(node.type.name);
}

/** 移出最后一格时一并移除组框，外层栏位只在必要时保留空段落。 */
function removeParallelItem(tr: Transaction, block: Block) {
  const $from = tr.doc.resolve(block.from);
  const groupFrom = $from.before();
  const groupEnd = $from.after();
  const outer = tr.doc.resolve(groupFrom).parent;
  if (outer.childCount === 1) tr.replaceWith(groupFrom, groupEnd, tr.doc.type.schema.nodes.paragraph.create());
  else tr.delete(groupFrom, groupEnd);
}

/** 从六点拖到左边或右边，同组重排，跨组插入，两个独立块则形成新组。 */
function moveToParallel(editor: Editor, live: Block, anchor: Block, after: boolean, notice: (message: string) => void) {
  const { tr } = editor.state;
  if (!isParallelItem(live.node) || !isParallelItem(anchor.node)) return;
  const { parallelBlock, paragraph } = editor.schema.nodes;
  const inGroup = anchor.parent.type === parallelBlock;
  if (!inGroup && !anchor.parent.canReplaceWith(anchor.index, anchor.index + 1, parallelBlock)) return;

  const end = live.from + live.node.nodeSize;
  if (live.parent.type === parallelBlock && live.parent.childCount === 1) removeParallelItem(tr, live);
  else if (live.parent.childCount === 1) tr.replaceWith(live.from, end, paragraph.create());
  else tr.delete(live.from, end);

  const from = tr.mapping.map(anchor.from, 1);
  const to = from + anchor.node.nodeSize;
  let placed = from;
  if (!inGroup) {
    const pair = after ? [anchor.node, live.node] : [live.node, anchor.node];
    tr.replaceWith(from, to, parallelBlock.create(null, pair));
    placed = from + 1 + (after ? anchor.node.nodeSize : 0);
  } else if (anchor.node.type === paragraph && !anchor.node.content.size) {
    // 拖到空格边缘直接填满该格，不额外留下一个空位。
    tr.replaceWith(from, to, live.node);
  } else {
    placed = after ? to : from;
    tr.insert(placed, live.node);
  }
  if ((editor.markdown?.serialize(tr.doc.toJSON()).length ?? 0) > resumeMarkdownLimit) {
    notice("并排后会超过简历内容上限");
    return;
  }
  tr.setSelection(NodeSelection.isSelectable(live.node)
    ? NodeSelection.create(tr.doc, placed)
    : Selection.near(tr.doc.resolve(placed + 1)));
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
}

/** 在一次事务内换栏或排序，保留空栏、原有格式和一级标题的页眉锚点。 */
function moveToEdge(editor: Editor, source: Block, target: BlockDrop, notice: (message: string) => void) {
  const live = findBlock(editor, source.dom);
  const anchor = findBlock(editor, target.dom, target.into);
  if (!editor.isEditable || !live || live.node !== source.node || !anchor || live.dom === anchor.dom) return;
  if (target.parallel) {
    moveToParallel(editor, live, anchor, target.after, notice);
    return;
  }
  const { doc, tr } = editor.state;
  const end = live.from + live.node.nodeSize;
  const insert = target.into
    ? anchor.from + anchor.node.nodeSize - 1
    : anchor.from + (target.after ? anchor.node.nodeSize : 0);
  const $target = doc.resolve(insert);
  if (insert >= live.from && insert <= end ||
      !$target.parent.canReplaceWith($target.index(), $target.index(), live.node.type, live.node.marks) ||
      ($target.depth > 0 && !canDropInsideLane(live.node))) return;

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
  } else if (live.parent.type.name === "parallelBlock" && live.parent.childCount === 1) {
    removeParallelItem(tr, live);
  } else if (live.parent.childCount === 1) {
    tr.replaceWith(live.from, end, editor.schema.nodes.paragraph.create());
  } else {
    tr.delete(live.from, end);
  }

  const position = tr.mapping.map(restoredHeader?.from ?? insert);
  const $position = tr.doc.resolve(position);
  // 跨到另一空栏时替换占位段落，不在正文旁额外留下空行。
  const placeholder = ["layoutBlock", "twoColumnLane", "flowColumnBlock"].includes($position.parent.type.name) && $position.parent.childCount === 1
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
  /** 打开与斜杠命令共用的块插入菜单。 */
  onInsert?: (position: number) => void;
}) {
  const [hovered, setHovered] = useState<HTMLElement | null>(null);
  const [hoveredLayout, setHoveredLayout] = useState<HTMLElement | null>(null);
  const [locked, setLocked] = useState<Block | null>(null);
  // 设置浮层与块菜单共用入口，同时跟随仍在正文中的原技能条。
  const [skillTarget, setSkillTarget] = useState<{
    dom: HTMLElement; section: SkillSettingsSection; anchor?: HTMLButtonElement;
  } | null>(null);
  const [recentColors, setRecentColors] = useState<BlockColorChoice[]>([]);
  // 保存触发取色的块和锚点；关闭 Radix 菜单后，取色浮层不跟随鼠标换块。
  const [customPicker, setCustomPicker] = useState<{ kind: CustomColorKind; target: Block } | null>(null);
  const colorAnchor = useRef<HTMLButtonElement>(null);
  const openingColorPopover = useRef(false);
  // 保留 HeroUI 的颜色对象，避免每次拖动后转成 HEX 丢失灰色或黑色的色相。
  const [customPickerColor, setCustomPickerColor] = useState(() => parseColor("#3366cc"));
  const cancelGesture = useRef<(() => void) | null>(null);
  // 指针释放负责开菜单，记录上次轻点以识别鼠标双击和触屏连续点按。
  const lastPress = useRef<{ dom: HTMLElement; time: number } | null>(null);
  const notice = useNotice();
  const dom = editor.view.dom;
  const boundary = surface.closest<HTMLElement>(".rich-scroll") ?? undefined;
  const selection = useEditorState({ editor, selector: ({ editor }) => editor.state.selection });
  const selectionBlock = getSelectedBlock(editor);
  const skillSelected = selectionBlock?.node.type.name === "skillProgress" ? selectionBlock : null;
  const trackSelected = skillSelected && selection instanceof NodeSelection;
  const documentNode = editor.state.doc;
  const chapters = useMemo(() => readChapterRanges(documentNode), [documentNode]);
  const selectedLayout = layoutSelectionKey.getState(editor.state);
  const selectedChapter = chapterSelectionKey.getState(editor.state);
  const block = paused ? null : locked
    ?? findBlock(editor, skillTarget?.dom ?? null)
    ?? (customPicker && findBlock(editor, customPicker.target.dom))
    ?? (selectedChapter && blockAt(editor, selectedChapter.handle))
    ?? findBlock(editor, hovered) ?? selectionBlock;
  const layoutHoverBlock = hoveredLayout && findBlock(editor, hoveredLayout);
  const hoveringLayoutFrame = hovered === hoveredLayout || !!hovered?.closest(".simple-layout-grip");
  const current = locked ? findBlock(editor, locked.dom)
    : hoveringLayoutFrame && layoutHoverBlock ? layoutAnchor(layoutHoverBlock) : block;
  const valid = !!current && (!locked || current.node === locked.node);
  const available = valid && !hasPendingUpload(current.node);
  const currentIsLayout = current?.node.type.name === "layoutBlock";
  const currentDom = current?.dom;
  const currentType = current?.node.type.name;
  const currentChapter = current && findChapterAt(chapters, current.from);
  const { refs, floatingStyles, isPositioned, middlewareData } = useFloating({
    // 一般块从顶部定位，短参考区域（含技能条中心线）与按钮行垂直居中。
    placement: "left-start",
    strategy: "fixed",
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(({ rects }) => ({
        crossAxis: Math.min(0, (rects.reference.height - rects.floating.height) / 2),
      })),
      hide({ boundary, padding: { top: 44 } }),
      size({ apply({ elements, rects }) {
        // 技能条手柄沿轨道移动，选中提示仍应从整个技能块顶部开始。
        const reference = elements.reference;
        const track = "contextElement" in reference ? reference.contextElement : undefined;
        const skillBlock = track?.matches(".skill-progress-slider-track") ? track.closest(".node-skillProgress") : null;
        const skillRect = skillBlock?.getBoundingClientRect();
        if (skillRect) {
          const top = skillRect.top - reference.getBoundingClientRect().top + rects.floating.height / 2;
          elements.floating.style.setProperty("--simple-block-selection-top", `${top}px`);
        } else elements.floating.style.removeProperty("--simple-block-selection-top");
        elements.floating.style.setProperty("--simple-block-width", `${rects.reference.width}px`);
        elements.floating.style.setProperty("--simple-block-height", `${skillRect?.height ?? rects.reference.height}px`);
      } }),
    ],
  });

  useLayoutEffect(() => {
    const flowsAcrossColumns = current?.parent.type.name === "flowColumnBlock";
    const track = currentType === "skillProgress" ? currentDom?.querySelector<HTMLElement>(".skill-progress-slider-track") : null;
    if (currentDom && track) {
      // 横向沿用块左缘，纵向对齐实际绘制的条形。监听轨道可跟随名称上下移动。
      refs.setPositionReference({
        contextElement: track,
        getBoundingClientRect: () => {
          const blockRect = currentDom.getBoundingClientRect();
          const rail = (track.querySelector(".resume-skill-progress-fill") ?? track).getBoundingClientRect();
          return new DOMRect(blockRect.left, rail.top + rail.height / 2, blockRect.width, 0);
        },
      });
    } else if (currentDom && flowsAcrossColumns) {
      // 流排段落可能被拆成多个可见片段，手柄锚定在正文起始片段而非跨栏包围框。
      refs.setPositionReference({
        contextElement: currentDom,
        getBoundingClientRect: () => currentDom.getClientRects()[0] ?? currentDom.getBoundingClientRect(),
      });
    } else refs.setReference(currentDom ?? null);
    return () => { refs.setPositionReference(null); refs.setReference(null); };
  }, [currentDom, currentType, current?.parent.type.name, refs]);

  useEffect(() => {
    if (paused) return;
    /** 找到指针下可操作的块，经过左侧入口时保留目标。 */
    function onPointerOver(event: PointerEvent) {
      if (event.pointerType !== "mouse" || !(event.target instanceof Element)) return;
      let target = event.target;
      if (!dom.contains(target) || target === dom) return;
      while (target.parentElement && target.parentElement !== dom &&
          !target.parentElement.matches(blockParentSelector)) target = target.parentElement;
      if (target instanceof HTMLElement) {
        setHoveredLayout(target.closest<HTMLElement>("[data-layout]"));
        setHovered(target);
      }
    }
    /** 光标移出面板后恢复为当前选区所处的块。 */
    function clearHover() {
      setHovered(null);
      setHoveredLayout(null);
    }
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
      setHoveredLayout(null);
      setCustomPicker(null);
      setSkillTarget(null);
    }
  }, [locked, paused, valid]);

  useEffect(() => () => cancelGesture.current?.(), [editor, paused]);

  useLayoutEffect(() => {
    editor.registerPlugin(createChapterSelectionPlugin());
    return () => { editor.unregisterPlugin(chapterSelectionKey); };
  }, [editor]);

  useEffect(() => {
    if (!selectedChapter && !selectedLayout) return;
    /** 点击把手以外的位置、按 Esc 或暂停编辑工具时，清除整章或分栏选择。 */
    function clearChapter() {
      editor.view.dispatch(editor.state.tr.setMeta(chapterSelectionKey, null).setMeta(layoutSelectionKey, null));
    }
    /** 块菜单属于手柄；分栏对齐菜单也保留选择，直到用户改点正文或其他工具。 */
    function clearOutside(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element) || refs.floating.current?.contains(target) ||
          dom.contains(target) && target.closest(".simple-layout-grip")) return;
      if (selectedLayout && surface.contains(target) && target.closest("[data-keep-layout-selection]")) return;
      const menu = target.closest(".simple-block-actions");
      if (!menu || !surface.contains(menu)) clearChapter();
    }
    /** 用 Esc 取消当前高亮，也允许手势原有的取消监听运行。 */
    function clearOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") clearChapter();
    }
    if (paused) {
      clearChapter();
      return;
    }
    const owner = surface.ownerDocument;
    owner.addEventListener("pointerdown", clearOutside, true);
    owner.addEventListener("keydown", clearOnEscape);
    return () => {
      owner.removeEventListener("pointerdown", clearOutside, true);
      owner.removeEventListener("keydown", clearOnEscape);
    };
  }, [dom, editor, paused, refs, selectedChapter, selectedLayout, surface]);

  /** 选中当前块所在二级章节，保留原手柄位置供下一次拖动。 */
  function selectChapter(source: Block) {
    const { doc, tr } = editor.state;
    if (doc !== documentNode) return false;
    const range = findChapterAt(chapters, source.from);
    if (!range || hasPendingUpload(doc.copy(doc.slice(range.from, range.to).content))) return false;
    setLocked(null);
    tr.setSelection(TextSelection.create(doc, range.from + 1));
    editor.view.dispatch(tr.setMeta(chapterSelectionKey, { range, handle: source.from }));
    return true;
  }

  /** 从当前栏找到可拖动范围；双击只扩展到相邻的左栏和右栏。 */
  function layoutRange(source: Block, both: boolean): LayoutSelection {
    const row = both && readLayoutRows(editor.state.doc).find(({ from, right }) => right !== undefined && (from === source.from || right === source.from));
    return row ? { from: row.from, to: row.to }
      : { from: source.from, to: source.from + source.node.nodeSize };
  }

  /** 将右栏的 hover 锚点归一到左栏，使整组入口始终位于布局最外侧。 */
  function layoutAnchor(source: Block) {
    const row = readLayoutRows(editor.state.doc).find(({ from, right }) => right === source.from);
    return row?.right === source.from ? blockAt(editor, row.from) ?? source : source;
  }

  /** 选择一栏或整行；只有外侧手柄点按才锁定锚点并打开块菜单。 */
  function selectLayout(source: Block, both: boolean, openMenu = false) {
    setLocked(openMenu ? source : null);
    editor.view.dispatch(editor.state.tr.setMeta(chapterSelectionKey, null).setMeta(layoutSelectionKey, layoutRange(source, both)));
  }

  /** 取消整组左右布局时只移除栏容器，按左栏、右栏顺序保留所有正文节点。 */
  function cancelSelectedLayout() {
    const live = liveBlock();
    const { doc, tr } = editor.state;
    if (live?.node.type.name !== "layoutBlock" || live.parent !== doc) return;
    const { from, to } = layoutRange(live, true);
    const lanes = doc.slice(from, to).content;
    const content = Fragment.fromArray(lanes.content.flatMap((lane) => lane.children));
    // 不替换仍在上传的节点，也不依赖 ProseMirror 自动修补无法展开的内容。
    if (hasPendingUpload(doc.copy(lanes)) || !doc.canReplace(live.index, doc.resolve(to).index(), content)) return;
    tr.replaceWith(from, to, content);
    tr.setSelection(Selection.near(tr.doc.resolve(from)))
      .setMeta(chapterSelectionKey, null)
      .setMeta(layoutSelectionKey, null)
      .scrollIntoView();
    setLocked(null);
    editor.view.dispatch(tr);
    editor.view.focus();
  }

  /** 从外侧菜单把当前文字选区转换为左右布局，沿用工具栏的分栏规则。 */
  function convertSelectionToLayout() {
    if (!editor.isEditable || editor.state.selection.empty) return;
    const applied = editor.commands.command(({ tr }) => wrapSelectionInLayout(tr));
    if (!applied) notice("无法将当前选区转换为左右布局，请选中同一栏内可独立成块的内容");
    else editor.view.focus();
    setLocked(null);
  }

  /** 将当前文字选区分配到左右栏，和工具栏共用章节分界规则。 */
  function convertSelectionToColumns() {
    if (!editor.isEditable || editor.state.selection.empty) return;
    const applied = editor.commands.command(({ tr }) => assignSelectionToColumns(tr));
    if (applied) editor.view.focus();
    else notice("当前选区无法分栏，请在已有布局之外选中完整正文");
    setLocked(null);
  }

  /** 文档装饰内的分栏手柄与浮动块手柄共用拖动手势。 */
  const onLayoutPointer = useEffectEvent((event: PointerEvent) => {
    const handle = event.target instanceof Element && event.target.closest<HTMLButtonElement>(".simple-layout-grip");
    if (!handle || !dom.contains(handle)) return;
    const source = findBlock(editor, handle.closest<HTMLElement>("[data-layout]"));
    if (source) startGesture(event, handle, source, true);
  });

  /** 键盘点按栏内六点手柄时选中对应栏，整组入口走普通块菜单。 */
  const onLayoutClick = useEffectEvent((event: MouseEvent) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest(".simple-layout-grip");
    const lane = button?.closest<HTMLElement>("[data-layout]");
    const source = lane && findBlock(editor, lane);
    if (source && event.detail === 0) selectLayout(source, false);
  });

  useEffect(() => {
    if (paused) return;
    dom.addEventListener("pointerdown", onLayoutPointer);
    dom.addEventListener("click", onLayoutClick);
    return () => {
      dom.removeEventListener("pointerdown", onLayoutPointer);
      dom.removeEventListener("click", onLayoutClick);
    };
  }, [dom, paused]);

  /** 轻点操作选择，拖动跨过阈值后显示对应拖影和落点。 */
  function startGesture(event: PointerEvent, handle: HTMLButtonElement, source: Block, fromLayout = false, layoutBoth = false) {
    if (!event.isPrimary || event.button !== 0 || event.ctrlKey) return;
    event.preventDefault();
    cancelGesture.current?.();
    const pointer = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    let x = startX;
    let y = startY;
    let dragging = false;
    let frame = 0;
    let target: BlockDrop | null = null;
    let chapterInsert: number | null = null;
    const originalDoc = editor.state.doc;
    const sourceColumn = source.dom.parentElement?.closest<HTMLElement>(columnContentSelector);
    const chapter = fromLayout ? undefined : selectedChapter?.range;
    const activeLayout = layoutSelectionKey.getState(editor.state);
    const layout = fromLayout ? (layoutBoth ? layoutRange(source, true)
      : activeLayout && source.from >= activeLayout.from && source.from < activeLayout.to
        ? activeLayout : layoutRange(source, false)) : null;
    if (layout && hasPendingUpload(originalDoc.copy(originalDoc.slice(layout.from, layout.to).content))) return;
    let layoutInsert: number | null = null;
    const chapterTargets = chapter ? chapters.filter((range) => range.parentStart === chapter.parentStart && range.group === chapter.group) : [];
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
    const rows = new Map<number, { first: HTMLElement; last: HTMLElement; from: number; to: number }[]>();
    let measuredDoc: ProseMirrorNode | null = null;

    /** 仅在文档变更时重建目标容器的视觉行索引，跳过协作光标等装饰。 */
    function refreshBlocks() {
      if (measuredDoc === editor.state.doc) return;
      measuredDoc = editor.state.doc;
      rows.clear();
      for (const { from, to, right, parentStart } of readLayoutRows(measuredDoc)) {
        const first = editor.view.nodeDOM(from);
        const last = right === undefined ? first : editor.view.nodeDOM(right);
        if (!(first instanceof HTMLElement) || !(last instanceof HTMLElement) || first.hidden) continue;
        const siblings = rows.get(parentStart);
        const row = { first, last, from, to };
        if (siblings) siblings.push(row);
        else rows.set(parentStart, [row]);
      }
    }

    /** 按当前可见坐标二分查找块边缘，滚动中也保持拖影和落点对齐。 */
    function locate() {
      const panel = (boundary ?? surface).getBoundingClientRect();
      const origin = surface.getBoundingClientRect();
      const top = Math.max(panel.top, toolbar?.getBoundingClientRect().bottom ?? panel.top);
      // 整章拖到粘性工具栏附近时，将拖影留在可读正文一侧。
      const previewTop = chapter ? Math.max(y + 8, top + 4) : y + 8;
      preview.style.transform = `translate3d(${x - origin.left + 12}px, ${previewTop - origin.top}px, 0)`;
      target = null;
      chapterInsert = null;
      layoutInsert = null;
      line.removeAttribute("data-editor-layout-drop");
      line.removeAttribute("data-parallel-drop");
      line.style.height = "";
      if (x < panel.left || x > panel.right || y < top || y > panel.bottom) {
        line.hidden = true;
        return 0;
      }
      const scroll = y < top + 24 ? -8 : y > panel.bottom - 24 ? 8 : 0;
      const element = document.elementFromPoint(x, y);
      if (chapter) {
        // 整章只落在同组章节的边缘，跨过分栏正文时不会拆开其中的块。
        line.hidden = true;
        if (editor.state.doc !== originalDoc) return scroll;
        if (chapter.parentStart === 0) {
          // 顶层章节允许落入独立双栏；空栏以唯一占位段落作为替换目标。
          const lane = element?.closest<HTMLElement>("[data-column]");
          const laneBlock = lane && dom.contains(lane) ? findBlock(editor, lane, true) : null;
          if (laneBlock?.node.type.name === "twoColumnLane") {
            const child = element && lane ? directBlockElement(element, lane) : null;
            const block = child && findBlock(editor, child);
            const empty = laneBlock.node.childCount === 1 && laneBlock.node.firstChild?.type.name === "paragraph"
              && !laneBlock.node.firstChild.content.size;
            if (empty && (!block || block.parent === laneBlock.node)) {
              showLaneDrop(lane!, origin);
              chapterInsert = laneBlock.from + 1;
              return scroll;
            }
            const range = block && findChapterAt(chapters, block.from);
            if (block && range && range.parentStart === laneBlock.from + 1 && range !== chapter) {
              const rects = Array.from(block.dom.getClientRects());
              const rect = rects.find((item) => x >= item.left && x <= item.right && y >= item.top && y <= item.bottom)
                ?? block.dom.getBoundingClientRect();
              const after = block.from !== range.from || y >= (rect.top + rect.bottom) / 2;
              const edge = editor.view.nodeDOM(after ? range.last : range.from);
              if (edge instanceof HTMLElement) {
                const edges = Array.from(edge.getClientRects());
                showLine(edge, after, origin, edge, after ? edges.at(-1) : edges[0], top);
                chapterInsert = after ? range.to : range.from;
              }
            }
            return scroll;
          }
        }
        if (chapter.parentStart !== 0) {
          // 流排各列的纵坐标会重叠，用指针下的实际块判断所属章和插入边缘。
          const column = editor.view.nodeDOM(chapter.parentStart - 1);
          if (!(column instanceof HTMLElement) || !element || !column.contains(element)) return scroll;
          const block = findBlock(editor, directBlockElement(element, column));
          const range = block && findChapterAt(chapterTargets, block.from);
          if (!block || !range || range === chapter) return scroll;
          const rect = Array.from(block.dom.getClientRects()).find((rect) => x >= rect.left && x <= rect.right
            && y >= rect.top && y <= rect.bottom) ?? block.dom.getBoundingClientRect();
          const after = block.from !== range.from || y >= (rect.top + rect.bottom) / 2;
          const edge = editor.view.nodeDOM(after ? range.last : range.from);
          if (edge instanceof HTMLElement) {
            const rects = Array.from(edge.getClientRects());
            showLine(edge, after, origin, edge, after ? rects.at(-1) : rects[0], top);
            chapterInsert = after ? range.to : range.from;
          }
          return scroll;
        }
        for (const [index, range] of chapterTargets.entries()) {
          const first = editor.view.nodeDOM(range.from);
          const last = editor.view.nodeDOM(range.last);
          if (!(first instanceof HTMLElement) || !(last instanceof HTMLElement)) continue;
          const chapterTop = first.getBoundingClientRect().top;
          const chapterBottom = last.getBoundingClientRect().bottom;
          // 只接受这一组正文及相邻留白内的落点，不吸附到另一组的内容。
          if (index === 0 && y < chapterTop - 8) break;
          if (y > chapterBottom && (index < chapterTargets.length - 1 || y > chapterBottom + 8)) continue;
          const after = y >= (chapterTop + chapterBottom) / 2;
          const insert = after ? range.to : range.from;
          if (insert < chapter.from || insert > chapter.to) {
            showLine(after ? last : first, after, origin, undefined, undefined, top);
            chapterInsert = insert;
          }
          break;
        }
        return scroll;
      }
      if (!layout && isParallelItem(source.node) && findParallelDrop(element, origin)) return scroll;

      const lane = element?.closest<HTMLElement>("[data-layout]");
      if (!layout && lane && editor.view.dom.contains(lane) && canDropInsideLane(source.node)
          && lane.parentElement?.closest(columnContentSelector) === sourceColumn) {
        const block = element ? findBlock(editor, directBlockElement(element, lane)) : null;
        if (block && block.dom !== source.dom) {
          const rect = block.dom.getBoundingClientRect();
          showLine(block.dom, y >= (rect.top + rect.bottom) / 2, origin);
        } else if (!block) showLaneDrop(lane, origin);
        else line.hidden = true;
        return scroll;
      }
      const column = element?.closest<HTMLElement>(columnContentSelector);
      if (!layout && element && column && dom.contains(column) && canDropInsideLane(source.node)) {
        // 按指针下的实际栏位选目标。离开栏框后继续使用外层正文的落点规则。
        const child = directBlockElement(element, column);
        const block = findBlock(editor, child);
        line.hidden = true;
        if (!block || (block.parent.childCount === 1 && block.node.type.name === "paragraph" && !block.node.content.size)) {
          showLaneDrop(column, origin);
        } else if (block.dom !== source.dom && !block.dom.contains(source.dom)) {
          const rects = Array.from(block.dom.getClientRects());
          const fragment = rects.find((rect) => rect.left <= x && x <= rect.right && rect.top <= y && y <= rect.bottom);
          const rect = fragment ?? block.dom.getBoundingClientRect();
          const after = y >= (rect.top + rect.bottom) / 2;
          // 相邻的旧左右布局共用一行，插入点走整组边缘。
          const paired = block.dom.classList.contains(after ? "simple-layout-left" : "simple-layout-right");
          const peer = paired ? (after ? block.dom.nextElementSibling : block.dom.previousElementSibling) : null;
          const edge = peer instanceof HTMLElement ? peer : block.dom;
          const edgeRects = edge === block.dom ? rects : Array.from(edge.getClientRects());
          showLine(edge, after, origin, edge, after ? edgeRects.at(-1) : edgeRects[0]);
        }
        return scroll;
      }
      if (layout && element && column && dom.contains(column)) {
        // 整组选用指针所在的栏位和视觉行，已有左右布局只在整组边缘落点。
        line.hidden = true;
        const laneBlock = findBlock(editor, column, true);
        if (!laneBlock) return scroll;
        const child = findBlock(editor, directBlockElement(element, column));
        if (!child || (child.parent.childCount === 1 && child.node.type.name === "paragraph" && !child.node.content.size)) {
          const insert = laneBlock.from + laneBlock.node.nodeSize - 1;
          if (insert < layout.from || insert > layout.to) {
            showLaneDrop(column, origin);
            layoutInsert = insert;
          }
          return scroll;
        }
        refreshBlocks();
        const row = rows.get(laneBlock.from + 1)?.find(({ from, to }) => child.from >= from && child.from < to);
        if (!row) return scroll;
        const fragments = Array.from(child.dom.getClientRects());
        const hit = fragments.find((rect) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom);
        const rect = hit ?? child.dom.getBoundingClientRect();
        const after = row.first === row.last ? y >= (rect.top + rect.bottom) / 2 : child.dom === row.last;
        const insert = after ? row.to : row.from;
        if (insert < layout.from || insert > layout.to) {
          const edge = after ? row.last : row.first;
          const edges = Array.from(edge.getClientRects());
          showLine(edge, after, origin, edge, after ? edges.at(-1) : edges[0]);
          layoutInsert = insert;
        }
        return scroll;
      }
      refreshBlocks();
      const blocks = rows.get(0) ?? [];
      let left = 0;
      let right = blocks.length - 1;
      while (left < right) {
        const mid = (left + right) >>> 1;
        if (blocks[mid].last.getBoundingClientRect().bottom < y) left = mid + 1;
        else right = mid;
      }
      const candidate = blocks[left];
      if (candidate) {
        const first = candidate.first.getBoundingClientRect();
        const last = candidate.last.getBoundingClientRect();
        const after = y >= (first.top + Math.max(first.bottom, last.bottom)) / 2;
        const insert = after ? candidate.to : candidate.from;
        const edge = after ? candidate.last : candidate.first;
        const peer = after ? candidate.first : candidate.last;
        // 垂直排序只能落在视觉行的边缘，不在另一对左右栏中间插入。
        const range = layout ?? { from: source.from, to: source.from + source.node.nodeSize };
        if ((!layout || editor.state.doc === originalDoc) && (insert < range.from || insert > range.to)) {
          showLine(edge, after, origin, peer);
          if (layout) layoutInsert = insert;
        }
      }
      line.hidden = !target;
      return scroll;
    }

    /** 在块的左右边缘及格间留白显示竖线。块中间继续用于上下排序。 */
    function findParallelDrop(element: Element | null, origin: DOMRect) {
      if (!element || !dom.contains(element)) return false;
      const parent = element.closest<HTMLElement>(blockParentSelector) ?? dom;
      const child = directBlockElement(element, parent);
      const candidates = child ? [child] : Array.from(parent.children).filter((item): item is HTMLElement =>
        item instanceof HTMLElement && !item.hidden);
      let closest: { block: Block; after: boolean; rect: DOMRect; distance: number; vacant: boolean } | undefined;
      for (const candidate of candidates) {
        if (candidate === source.dom) continue;
        const rect = candidate.getBoundingClientRect();
        if (y < rect.top + 2 || y > rect.bottom - 2) continue;
        const after = x > rect.left + rect.width / 2;
        // 空单元格整块都是放置区；有内容的块继续在两侧吸附。
        const vacant = candidate.hasAttribute("data-parallel-empty") && x >= rect.left && x <= rect.right;
        const distance = vacant ? 0 : Math.abs(x - (after ? rect.right : rect.left));
        const zone = Math.min(28, rect.width * 0.25);
        if (distance > zone || (closest && distance >= closest.distance)) continue;
        const block = findBlock(editor, candidate);
        if (!block || !isParallelItem(block.node) ||
          (block.parent.type.name !== "parallelBlock" && !block.parent.canReplaceWith(block.index, block.index + 1, editor.schema.nodes.parallelBlock))) continue;
        closest = { block, after, rect, distance, vacant };
      }
      if (!closest) return false;
      const { block, after, rect, vacant } = closest;
      target = { dom: block.dom, after, parallel: true };
      line.dataset.parallelDrop = vacant ? "cell" : after ? "right" : "left";
      const edge = (vacant ? rect.left : after ? rect.right + 3 : rect.left - 6) - origin.left;
      line.style.transform = `translate3d(${edge}px, ${rect.top - origin.top}px, 0)`;
      line.style.width = vacant ? `${rect.width}px` : "3px";
      line.style.height = `${rect.height}px`;
      line.hidden = false;
      return true;
    }

    /** 命中栏框留白时显示整栏落点，在栏尾插入或替换唯一的空段落。 */
    function showLaneDrop(lane: HTMLElement, origin: DOMRect) {
      target = { dom: lane, after: false, into: true };
      const rect = lane.getBoundingClientRect();
      // 左右布局和独立双栏都在落点标出实际命中的一侧。
      line.dataset.editorLayoutDrop = lane.dataset.layout ?? lane.dataset.column ?? "";
      line.style.transform = `translate3d(${rect.left - origin.left}px, ${rect.top - origin.top}px, 0)`;
      line.style.width = `${rect.width}px`;
      line.style.height = `${rect.height}px`;
      line.hidden = false;
    }

    /** 将插入线对准块或流排片段的边缘，整章落点线不得伸进粘性工具栏。 */
    function showLine(element: HTMLElement, after: boolean, origin: DOMRect, peer = element, fragment?: DOMRect, visibleTop = -Infinity) {
      const rect = fragment ?? element.getBoundingClientRect();
      const other = peer === element ? rect : peer.getBoundingClientRect();
      const left = Math.min(rect.left, other.left);
      const edge = after ? Math.max(rect.bottom, other.bottom) : Math.min(rect.top, other.top);
      target = { dom: element, after };
      line.style.transform = `translate3d(${left - origin.left}px, ${Math.max(edge - 4, visibleTop) - origin.top}px, 0)`;
      line.style.width = `${Math.max(rect.right, other.right) - left}px`;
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
      // 协作更新可能使整行或整章的原坐标失效，先取消，再读取拖影尺寸。
      if ((layout || chapter) && editor.state.doc !== originalDoc) {
        cleanup();
        return;
      }
      x = e.clientX;
      y = e.clientY;
      if (!dragging) {
        if (Math.hypot(x - startX, y - startY) < 5) return;
        dragging = true;
        // 外侧手柄开始拖动时关闭菜单，避免浮层挡住放置目标。
        if (layoutBoth) setLocked(null);
        // 只序列化正文，避免把图片调整手柄、协作光标等实时控件复制进拖影。
        lastPress.current = null;
        const serializer = DOMSerializer.fromSchema(editor.schema);
        const range = chapter ?? layout;
        if (range) preview.append(serializer.serializeFragment(originalDoc.slice(range.from, range.to).content));
        else preview.append(serializer.serializeNode(source.node));
        let width = source.dom.getBoundingClientRect().width;
        if (layout) {
          const leftLane = blockAt(editor, layout.from);
          const rightLane = leftLane && blockAt(editor, layout.from + leftLane.node.nodeSize);
          // 双栏内的拖影按上下排列取单栏宽度，顶层则按两个相邻栏框的总宽度。
          if (leftLane && rightLane && rightLane.from < layout.to) {
            const left = leftLane.dom.getBoundingClientRect();
            const right = rightLane.dom.getBoundingClientRect();
            if (sourceColumn) width = Math.max(left.width, right.width);
            else {
              preview.classList.add("simple-layout-drag-row");
              width = right.right - left.left;
            }
          }
        }
        preview.style.width = `${width}px`;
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
    /** 松手后提交移动或点按操作；外侧点按打开菜单，内部双击逻辑不变。 */
    function finish(e: PointerEvent) {
      if (e.pointerId !== pointer) return;
      x = e.clientX;
      y = e.clientY;
      if (dragging) locate();
      cleanup();
      if (editor.isDestroyed || !editor.isEditable) return;
      if (dragging) {
        if (layout && layoutInsert !== null) moveLayoutSelection(editor, originalDoc, layout, layoutInsert);
        else if (chapter && chapterInsert !== null) moveChapter(editor, originalDoc, chapter, chapterInsert);
        else if (!chapter && !layout && target) moveToEdge(editor, source, target, notice);
      } else if (findBlock(editor, source.dom)?.node === source.node) {
        const previous = lastPress.current;
        const doublePress = previous?.dom === source.dom && e.timeStamp - previous.time <= 450;
        if (fromLayout) {
          lastPress.current = doublePress ? null : { dom: source.dom, time: e.timeStamp };
          selectLayout(source, layoutBoth || !!doublePress, layoutBoth);
        } else if (doublePress && selectChapter(source)) {
          lastPress.current = null;
        } else {
          lastPress.current = { dom: source.dom, time: e.timeStamp };
          setLocked(locked ? null : source);
        }
      }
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

  /** 设置当前块内的图标颜色，图标与文字标记分别保存。 */
  function applyBlockIconColor(color: string | null, target = locked) {
    const live = liveBlock(target);
    if (!live) return;
    const { tr } = editor.state;
    live.node.descendants((node, offset) => {
      if (node.type.name === "resumeIcon") tr.setNodeAttribute(live.from + 1 + offset, "color", color);
    });
    if (tr.docChanged) editor.view.dispatch(tr);
    editor.view.focus();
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

  /** 将布局外侧的加号锚定到整组最后一栏，避免把新块插入两栏之间。 */
  function insertAfterLayout(source: Block) {
    const row = readLayoutRows(editor.state.doc).find(({ from, right }) => from === source.from || right === source.from);
    const last = row?.right === undefined ? source : blockAt(editor, row.right);
    if (last) insertAfter(last);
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
  function confirmCustomColor(kind: CustomColorKind, target: Block, color: Color) {
    const value = color.toString("hex").toLowerCase();
    if (kind === "icon") {
      const live = liveBlock(target);
      if (!live) {
        notice("内容块已变化，请重新打开颜色菜单");
        closeColorPicker();
        return;
      }
      applyBlockIconColor(value, target);
      closeColorPicker();
      return;
    }
    if (!applyBlockColor({
      kind, value, label: `自定义${kind === "text" ? "文字" : "高亮"} ${value}`,
    }, target)) notice("内容块已变化，请重新打开颜色菜单");
    closeColorPicker();
  }

  const settingsBlock = skillTarget && !paused ? findBlock(editor, skillTarget?.dom ?? null) : null;

  /** 每次从当前 DOM 对应的文档位置更新属性，移动或删除后避免写入旁边的块。 */
  function changeSkillSetting<K extends keyof SkillProgress>(key: K, value: SkillProgress[K]) {
    const live = findBlock(editor, skillTarget?.dom ?? null);
    if (live?.node.type.name !== "skillProgress") return;
    if (!updateSkillProgressAttribute(editor, live.from, key, value)) notice("当前技能进度条无法更新");
  }

  // 栏框使用普通块菜单的外侧入口；栏内段落、列表等子块仍可使用同一浮动菜单。
  // 指针经过栏内六点时，内部块可能没有对应 DOM 块，但当前布局仍然是有效锚点。
  if (!current || !available) return null;
  const parallelGroup = current.node.type.name === "parallelBlock" ? current.node
    : current.parent.type.name === "parallelBlock" ? current.parent : null;
  const parallelSettings = parallelGroup && parallelLayoutSettings(parallelGroup.attrs);

  /** 从当前菜单块重新定位组框，属性和拆组都在同一份文档事务内完成。 */
  function changeParallelGroup(action: "columns" | "gap" | "unwrap", value?: number | null) {
    const live = liveBlock();
    if (!live) return;
    const { tr } = editor.state;
    const from = live.node.type.name === "parallelBlock" ? live.from : tr.doc.resolve(live.from).before();
    const group = tr.doc.nodeAt(from);
    if (group?.type.name !== "parallelBlock") return;
    if (action === "unwrap") tr.replaceWith(from, from + group.nodeSize, group.content);
    else tr.setNodeAttribute(from, action, value);
    editor.view.dispatch(tr.scrollIntoView());
    editor.view.focus();
  }

  const previous = current.parent.maybeChild(current.index - 1);
  const next = current.parent.maybeChild(current.index + 1);
  const colors = {
    text: readBlockColorState(editor, current.node, "text"),
    background: readBlockColorState(editor, current.node, "background"),
  };
  let hasIcons = false;
  current.node.descendants((node) => { if (node.type.name === "resumeIcon") hasIcons = true; });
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
      <DropdownMenu modal={false} open={!!locked}
        onOpenChange={(open) => {
          // 键盘开启时和外侧指针点按一样，先选中整组再显示操作。
          if (open && currentIsLayout) selectLayout(current, true, true);
          else setLocked(open ? current : null);
        }}>
        <div ref={refs.setFloating} className="simple-block-handle"
          data-hovered={hovered === current.dom || (currentIsLayout && !!hoveredLayout) || undefined}
          data-color-picker-open={!!customPicker || !!settingsBlock || undefined}
          data-skill-current={skillSelected?.dom === current.dom || undefined}
          data-block-type={current.node.type.name} data-chapter-selected={!!selectedChapter || undefined}
          style={{ ...floatingStyles, visibility: isPositioned && !middlewareData.hide?.referenceHidden ? "visible" : "hidden" }}>
          {locked && !selectedChapter && !currentIsLayout && <span aria-hidden="true" className="simple-block-selection" />}
          {onInsert && (
            <Button type="button" variant="ghost" aria-label="在此插入内容" title="在此插入内容"
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => currentIsLayout ? insertAfterLayout(current) : insertAfter(current)}>
              <Plus className="tiptap-button-icon" />
            </Button>
          )}
          <DropdownMenuTrigger asChild>
            <Button ref={colorAnchor} type="button" variant="ghost"
              aria-label={currentIsLayout ? "拖动左右布局" : "块操作"}
              title={currentIsLayout ? "单击选中整组并打开操作，拖动可移动左右布局" : selectedChapter ? "拖动整章" : "单击打开块操作，双击选中章节，拖动可移动当前块"}
              onPointerDown={(event) => {
                // 阻止 Radix 在拖动开始前展开块菜单。
                event.preventDefault();
                startGesture(event.nativeEvent, event.currentTarget, current, currentIsLayout, currentIsLayout);
              }}>
              <GripVertical className="tiptap-button-icon" />
            </Button>
          </DropdownMenuTrigger>
        </div>
        <DropdownMenuContent className="simple-editor-context-menu simple-block-actions" side="right" onKeyDown={handleMenuKey}
          onCloseAutoFocus={(event) => {
            // 交给 HeroUI 浮层处理焦点，避免 Radix 把焦点拉回手柄。
            if (openingColorPopover.current || editor.view.hasFocus()) {
              openingColorPopover.current = false;
              event.preventDefault();
            }
          }}
          collisionBoundary={boundary} collisionPadding={{ top: 48, left: 6, right: 6, bottom: 6 }}>
          <DropdownMenuLabel>{blockLabel(current.node)}</DropdownMenuLabel>
          {current.node.type.name === "skillProgress" && <>
            <DropdownMenuItem onSelect={(event) => {
              const target = findBlock(editor, current.dom);
              if (target?.node.type.name !== "skillProgress") return;
              // 菜单移交焦点给同一把手旁的设置浮层。
              event.preventDefault();
              openingColorPopover.current = true;
              setSkillTarget({ dom: target.dom, section: "all" });
              setLocked(null);
            }}><SlidersHorizontal aria-hidden="true" />进度条设置</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => {
              const target = liveBlock();
              if (target) updateSkillProgressAttribute(editor, target.from, "labelPosition",
                target.node.attrs.labelPosition === "above" ? undefined : "above");
            }}>
              {current.node.attrs.labelPosition === "above"
                ? <><ArrowDown aria-hidden="true" />名称移到条形下方</>
                : <><ArrowUp aria-hidden="true" />名称移到条形上方</>}
            </DropdownMenuItem>
          </>}
          {/* 整组额外提供解包操作；其余块菜单继续保留，避免改变原有操作集合。 */}
          {currentIsLayout && <>
            <DropdownMenuItem onSelect={cancelSelectedLayout}>
              <Columns2 aria-hidden="true" />取消左右布局
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>}
          {parallelSettings && <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Columns3 aria-hidden="true" />并排布局设置<ChevronRight className="simple-block-chevron" aria-hidden="true" />
            </DropdownMenuSubTrigger>
            <DropdownMenuPortal container={surface}>
              <DropdownMenuSubContent className="simple-editor-context-menu simple-block-actions" sideOffset={6}
                collisionBoundary={boundary} collisionPadding={{ top: 48, left: 6, right: 6, bottom: 6 }}>
                <DropdownMenuLabel>每行项数</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={String(parallelSettings.columns ?? "auto")}
                  onValueChange={(value) => changeParallelGroup("columns", value === "auto" ? null : Number(value))}>
                  <DropdownMenuRadioItem value="auto">自动</DropdownMenuRadioItem>
                  {parallelColumns.map((value) => <DropdownMenuRadioItem key={value} value={String(value)}>
                    {value} 项
                  </DropdownMenuRadioItem>)}
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>横向间距</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={String(parallelSettings.gap)}
                  onValueChange={(value) => changeParallelGroup("gap", Number(value))}>
                  {parallelGaps.map((value, index) => <DropdownMenuRadioItem key={value} value={String(value)}>
                    {["紧凑", "适中", "宽松"][index]}
                  </DropdownMenuRadioItem>)}
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => changeParallelGroup("unwrap")}>取消并排</DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>}
          {/* 文字选区沿用插入菜单的布局命令，保留其中各块原有的格式。 */}
          {editor.state.selection instanceof TextSelection && !editor.state.selection.empty && <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={convertSelectionToLayout}>
              <Columns2 aria-hidden="true" />左右布局
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={convertSelectionToColumns}>
              <Columns3 aria-hidden="true" />双栏
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => applyParallelLayout(editor, notice)}><Columns3 aria-hidden="true" />并排布局</DropdownMenuItem>
          </>}
          <DropdownMenuItem onSelect={() => {
            const live = liveBlock();
            if (live) selectChapter(live);
          }} disabled={!available || !currentChapter}>
            <GripVertical aria-hidden="true" />选中整章
          </DropdownMenuItem>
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
          {hasIcons && <DropdownMenuSub>
            <DropdownMenuSubTrigger><PaintBucket aria-hidden="true" />图标颜色<ChevronRight className="simple-block-chevron" aria-hidden="true" /></DropdownMenuSubTrigger>
            <DropdownMenuPortal container={surface}>
              <DropdownMenuSubContent className="simple-editor-context-menu simple-block-actions simple-block-colors" sideOffset={6} collisionBoundary={boundary}>
                <DropdownMenuItem onSelect={() => applyBlockIconColor(null)}>跟随正文</DropdownMenuItem>
                {resumeTextColors.map((color) => <DropdownMenuItem key={color.key} onSelect={() => applyBlockIconColor(color.text)}><span className="simple-block-color-swatch" style={{ color: color.text }}>A</span>{color.label}</DropdownMenuItem>)}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => {
                  const target = liveBlock();
                  if (!target) return;
                  openingColorPopover.current = true;
                  setCustomPickerColor(parseColor("#5969d8"));
                  setCustomPicker({ kind: "icon", target });
                }}><PaintBucket aria-hidden="true" />自定义颜色</DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>}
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
      {trackSelected && (!skillTarget || skillTarget.anchor) && !locked && !paused && (
        <ContextToolPosition surface={surface} reference={skillSelected.dom.querySelector(".skill-progress-track-control") ?? skillSelected.dom}
          placement="top">
          <div className="simple-context-tool-group simple-object-toolbar" role="toolbar" aria-label="进度条操作">
            {([{ section: "size", label: "条形尺寸", Icon: Ruler }, { section: "color", label: "条形颜色", Icon: PaintBucket }] as const)
              .map(({ section, label, Icon }) => {
                const open = skillTarget?.section === section;
                return <Button key={section} type="button" variant="ghost" aria-label={label} tooltip={label}
                  aria-pressed={open} aria-expanded={open} onMouseDown={(event) => event.preventDefault()}
                  onClick={(event) => {
                    const anchor = event.currentTarget;
                    setSkillTarget((target) => target?.anchor === anchor ? null : { anchor, dom: skillSelected.dom, section });
                  }}>
                  <Icon aria-hidden="true" className="tiptap-button-icon" />
                </Button>;
              })}
          </div>
        </ContextToolPosition>
      )}
      {skillTarget && settingsBlock?.node.type.name === "skillProgress" && (
        <SimpleSkillSettings key={skillTarget.section} section={skillTarget.section}
          anchor={skillTarget.anchor ?? colorAnchor.current ?? settingsBlock.dom} surface={surface}
          skill={skillProgressFromNode(settingsBlock.node)}
          onChange={changeSkillSetting} onClose={() => setSkillTarget(null)} />
      )}
      {/* 取色控件在普通 HeroUI Popover 内，不放进 Radix 菜单或模态弹窗。 */}
      {customPicker && (
        <ColorPicker value={customPickerColor} onChange={setCustomPickerColor}>
          <ColorPicker.Popover
            isOpen
            isNonModal
            onOpenChange={(open) => { if (!open) closeColorPicker(); }}
            triggerRef={colorAnchor}
            placement="bottom start"
            aria-label={customPicker.kind === "text" ? "自定义文字颜色" : customPicker.kind === "background" ? "自定义高亮颜色" : "自定义图标颜色"}
            className="studio-theme-popover simple-block-color-picker z-[110]"
          >
            <ColorSwatchPicker aria-label="颜色预设" className="studio-theme-presets" size="xs" variant="square">
              {resumeTextColors.map((preset) => (
                <ColorSwatchPicker.Item key={preset.key} color={customPicker.kind === "background" ? preset.background : preset.text} aria-label={preset.label}>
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
