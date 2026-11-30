"use client";

import { useLayoutEffect, useRef } from "react";
import type { Editor } from "@tiptap/core";
import type { Node as EditorNode } from "@tiptap/pm/model";
import { cellAround, CellSelection } from "@tiptap/pm/tables";

/** 纸面块的原稿范围及其屏幕上的对应元素。 */
type PreviewBlock = { start: number; end: number; element: HTMLElement };

/** CodeMirror 将 CRLF 读成一个换行，纸面偏移仍对应保存的原稿。 */
function sourceOffset(markdown: string, position: number) {
  for (const match of markdown.matchAll(/\r\n/g)) {
    if (match.index >= position) break;
    position++;
  }
  return position;
}

/** 可视化选区定位到纸面的完整段落、列表、表格或自定义内容块。 */
function visualBlock(editor: Editor, markdown: string, blocks: PreviewBlock[], normalized: Map<string, string>) {
  const manager = editor.markdown;
  if (!manager || editor.isDestroyed) return undefined;
  const { doc, selection } = editor.state;
  const head = selection.$head;
  let depth = 0;
  while (depth < head.depth && isLayout(head.node(depth + 1))) depth++;
  const node = head.node(depth).maybeChild(head.index(depth));
  if (!node || isLayout(node)) return undefined;
  /** 纸面的对齐围栏和侧栏标记已经转换成布局，匹配可见内容时去掉这两个属性。 */
  function serializeBlock(block: EditorNode) {
    const json = block.toJSON();
    if (json.attrs) json.attrs = { ...json.attrs, textAlign: null, sidebar: false };
    return manager!.serialize(json).trim();
  }

  const content = serializeBlock(node);
  if (!content) return undefined;
  const position = depth < head.depth ? head.before(depth + 1) : head.pos;
  // 相同的正文可出现在不同段落或栏位，按原稿顺序匹配第几次出现。
  let occurrence = 0;
  doc.descendants((candidate, offset) => {
    if (offset >= position) return false;
    if (candidate.type === node.type && candidate.content.eq(node.content) && serializeBlock(candidate) === content) occurrence++;
    return isLayout(candidate);
  });
  return blocks.find(({ start, end }) => {
    const raw = markdown.slice(start, end).trim();
    if (raw === content) return occurrence-- === 0;
    // 保留导入或手写 Markdown 的格式差异，例如列表符号和强调写法。
    if (!normalized.has(raw)) normalized.set(raw, manager.serialize(manager.parse(raw)).trim());
    return normalized.get(raw) === content && occurrence-- === 0;
  });
}

/** 可视化模式穿过布局容器，列表、表格和并排组仍作为完整纸面块。 */
function isLayout(node: EditorNode) {
  return ["layoutBlock", "flowColumnBlock", "twoColumnBlock", "twoColumnLane"].includes(node.type.name);
}

/** 根据原稿范围定位正文，并把高亮绘制在当前显示的连续纸面或纸页上。 */
export function EditorPreviewHighlight({ markdown, sourceHead, editor = null, followScroll, tableOverlay = false, pagedSourceId }: {
  markdown: string;
  /** 源码模式传入光标偏移，可视化模式使用 Tiptap 实例。 */
  sourceHead: number | null;
  editor?: Editor | null;
  followScroll: boolean;
  /** 可视化表格由共享选区浮层负责，避免叠加整表高亮。 */
  tableOverlay?: boolean;
  /** 分页从隐藏的原纸面读取原稿范围，再定位当前可见的纸页切片。 */
  pagedSourceId?: string;
}) {
  const overlay = useRef<HTMLDivElement>(null);
  const lastBlock = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const marker = overlay.current;
    const scaler = marker?.parentElement;
    const paper = pagedSourceId
      ? document.getElementById(pagedSourceId)
      : scaler?.querySelector<HTMLElement>(":scope > .resume-paper");
    const pages = scaler?.querySelector(".editor-paper-pages");
    const viewport = scaler?.closest<HTMLElement>(".paper-scroll");
    if (!marker || !scaler || !paper || !viewport) return;

    const normalized = new Map<string, string>();
    const offset = sourceHead === null ? null : sourceOffset(markdown, sourceHead);
    let current: PreviewBlock | undefined;
    let hideTableMarker = false;
    let frame = 0;
    let blocks: PreviewBlock[] | undefined;

    /** 纸页复制完整正文并裁切，只使用实际露出目标块的第一个切片。 */
    const locate = (block: PreviewBlock) => {
      if (!pages) return block.element.getBoundingClientRect();
      const selector = `.editor-paper-slice [data-paper-source-start="${block.start}"][data-paper-source-end="${block.end}"]`;
      for (const element of pages.querySelectorAll<HTMLElement>(selector)) {
        const rect = element.getBoundingClientRect();
        const slice = element.closest(".editor-paper-slice")!.getBoundingClientRect();
        const top = Math.max(rect.top, slice.top);
        const bottom = Math.min(rect.bottom, slice.bottom);
        if (bottom > top) {
          return { left: rect.left, top, width: rect.width, height: bottom - top };
        }
      }
    };

    /** 根据当前缩放绘制覆盖层，滚动跟随开启时只滚入不可见的目标。 */
    const draw = () => {
      const rect = current && locate(current);
      const before = scaler.getBoundingClientRect();
      if (!current || !rect || before.width === 0 || !scaler.offsetWidth) {
        marker.hidden = true;
        lastBlock.current = null;
        return;
      }
      const scaleX = before.width / scaler.offsetWidth;
      const scaleY = before.height / Math.max(1, scaler.offsetHeight);
      Object.assign(marker.style, {
        left: `${(rect.left - before.left) / scaleX}px`,
        top: `${(rect.top - before.top) / scaleY}px`,
        width: `${rect.width / scaleX}px`,
        height: `${rect.height / scaleY}px`,
      });
      const hasGeometry = !!rect.width && !!rect.height;
      marker.hidden = hideTableMarker || !hasGeometry;
      // 重绘分页副本时保留原稿块身份，避免拖动纸面时反复抢走滚动位置。
      if (followScroll && lastBlock.current !== current.element && hasGeometry) {
        const visible = viewport.getBoundingClientRect();
        if (rect.top < visible.top || rect.top >= visible.bottom - 16)
          viewport.scrollTop += rect.top - visible.top - 24;
      }
      lastBlock.current = current.element;
    };

    const resize = new ResizeObserver(draw);
    resize.observe(paper);
    resize.observe(viewport);
    /** 在正文事务提交后重新定位，排版变化时重画当前目标。 */
    const update = () => {
      blocks ??= Array.from(paper.querySelectorAll<HTMLElement>("[data-paper-source-start]"), (element) => ({
        element,
        start: Number(element.dataset.paperSourceStart),
        end: Number(element.dataset.paperSourceEnd),
      })).sort((a, b) => a.start - b.start);
      const selection = editor?.state.selection;
      // 表格仍参与预览滚动跟随，单元格描边由表格浮层单独绘制。
      hideTableMarker = !!(tableOverlay && selection && (selection instanceof CellSelection || cellAround(selection.$head)));
      const target = offset !== null
        ? blocks.find(({ start, end }) => start <= offset && offset <= end)
        : editor ? visualBlock(editor, markdown, blocks, normalized) : undefined;
      if (current?.element !== target?.element) {
        if (current) resize.unobserve(current.element);
        current = target;
        if (current) resize.observe(current.element);
      }
      draw();
    };

    /** 同一帧内合并选区通知，等待 React 提交本次输入对应的纸面。 */
    function scheduleUpdate() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    }
    // 换模板、分页和移动自由布局块都可能在原稿不变时改变高亮位置。
    const mutations = new MutationObserver((records) => {
      if (records.some(({ type }) => type === "childList")) {
        blocks = undefined;
        scheduleUpdate();
      } else {
        draw();
      }
    });
    mutations.observe(paper, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });
    if (pages) mutations.observe(pages, { childList: true });
    editor?.on("selectionUpdate", scheduleUpdate).on("update", scheduleUpdate).on("focus", scheduleUpdate);
    paper.addEventListener("load", draw, true);
    update();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutations.disconnect();
      editor?.off("selectionUpdate", scheduleUpdate).off("update", scheduleUpdate).off("focus", scheduleUpdate);
      paper.removeEventListener("load", draw, true);
    };
  }, [markdown, sourceHead, editor, followScroll, tableOverlay, pagedSourceId]);

  return <div ref={overlay} className="paper-edit-highlight" aria-hidden="true" hidden />;
}
