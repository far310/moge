"use client";

import { useLayoutEffect, useState } from "react";
import { CellSelection } from "@tiptap/pm/tables";
import type { Editor } from "@tiptap/react";
import { readTableTarget } from "./simple-table-commands";
import { SimpleTableTools, type PaperTableView } from "./simple-table-tools";

/** 用原稿顺序和规范化内容匹配表格，避免版式重排或同名内容选错位置。 */
function bindPaperTables(editor: Editor, paper: HTMLElement, scroller: HTMLElement, markdown: string): PaperTableView {
  const doc = editor.state.doc;
  const tables = new Map<number, HTMLTableElement>();
  const cells = new Map<number, HTMLTableCellElement>();
  const positions = new Map<HTMLTableCellElement, number>();
  const manager = editor.markdown;
  const sources = new Map<string, HTMLTableElement[]>();
  if (manager) {
    const elements = Array.from(paper.querySelectorAll<HTMLTableElement>("table[data-paper-source-start]"))
      .sort((a, b) => Number(a.dataset.paperSourceStart) - Number(b.dataset.paperSourceStart));
    for (const table of elements) {
      const raw = markdown.slice(Number(table.dataset.paperSourceStart), Number(table.dataset.paperSourceEnd));
      const parsed = manager.parse(raw).content;
      if (parsed?.length !== 1 || parsed[0].type !== "table") continue;
      const key = manager.serialize(parsed[0]).trim();
      const matches = sources.get(key);
      if (matches) matches.push(table);
      else sources.set(key, [table]);
    }
    doc.descendants((node, position) => {
      if (node.type.spec.tableRole !== "table") return true;
      const key = manager.serialize(node.toJSON()).trim();
      const table = sources.get(key)?.shift();
      if (!table || table.rows.length !== node.childCount) return false;
      const rows = Array.from(table.rows);
      if (!rows.every((row, index) => row.cells.length === node.child(index).childCount)) return false;
      tables.set(position, table);
      node.forEach((row, rowOffset, rowIndex) => {
        row.forEach((_, cellOffset, cellIndex) => {
          const cell = rows[rowIndex].cells[cellIndex];
          const cellPosition = position + 2 + rowOffset + cellOffset;
          cells.set(cellPosition, cell);
          positions.set(cell, cellPosition);
        });
      });
      return false;
    });
  }
  return {
    paper, scroller,
    tableAt: (position) => editor.state.doc === doc ? tables.get(position) ?? null : null,
    cellAt: (position) => editor.state.doc === doc ? cells.get(position) ?? null : null,
    positionOf: (cell) => editor.state.doc === doc ? positions.get(cell) : undefined,
  };
}

/** 纸面交互与左栏共用同一个 CellSelection，所有结构命令直接写入当前编辑器。 */
export function PaperTableTools({ editor, surface, scroller, markdown }: {
  editor: Editor;
  surface: HTMLElement;
  scroller: HTMLElement;
  markdown: string;
}) {
  const [paperView, setPaperView] = useState<PaperTableView>();

  useLayoutEffect(() => {
    const paper = scroller.querySelector<HTMLElement>(".resume-paper");
    if (!paper) return;
    let view: PaperTableView;
    let frame = 0;
    let pointerAnchor: number | undefined;
    let dragged = false;
    let focusable: HTMLTableCellElement[] = [];

    /** 表格或版式变化后重新绑定纸面位置，期间拒绝使用已变化的文档偏移。 */
    function refresh() {
      pointerAnchor = undefined;
      for (const cell of focusable) cell.removeAttribute("tabindex");
      view = bindPaperTables(editor, paper!, scroller, markdown);
      focusable = Array.from(paper!.querySelectorAll<HTMLTableCellElement>("td, th"))
        .filter((cell) => view.positionOf(cell) !== undefined);
      for (const cell of focusable) cell.tabIndex = 0;
      setPaperView(view);
    }
    /** 同一帧内等待编辑器事务和预览渲染完成。 */
    function scheduleRefresh() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(refresh);
    }

    /** 保留单元格里的链接和按钮，其他点击可选中单格或用 Shift 选矩形范围。 */
    function positionOf(event: Event) {
      const target = event.target;
      if (!(target instanceof Element) || target.closest("a, button, input, select, textarea")) return;
      const cell = target.closest("td, th");
      if (cell instanceof HTMLTableCellElement) return view.positionOf(cell);
    }
    /** 跨表或旧偏移时只使用合法的当前单元格。 */
    function select(head: number, anchor = head) {
      const table = readTableTarget(editor, head);
      if (!table || !view.tableAt(table.pos)) return;
      const origin = readTableTarget(editor, anchor);
      const selection = CellSelection.create(editor.state.doc, table.pos === origin?.pos ? anchor : head, head);
      if (!selection.eq(editor.state.selection)) editor.view.dispatch(editor.state.tr.setSelection(selection));
    }
    /** 普通点击选中当前格，Shift 点击从共享选区的起点继续选取。 */
    function click(event: MouseEvent) {
      if (dragged) return;
      const head = positionOf(event);
      if (head === undefined) return;
      const current = editor.state.selection;
      const anchor = current instanceof CellSelection ? current.$anchorCell.pos : readTableTarget(editor)?.cell;
      select(head, event.shiftKey ? anchor : head);
    }
    /** Tab 聚焦的单元格与左侧同步，鼠标焦点留给点击或拖选处理。 */
    function focus(event: FocusEvent) {
      if (!(event.target instanceof HTMLElement) || !event.target.matches(":focus-visible")) return;
      const position = positionOf(event);
      if (position !== undefined) select(position);
    }
    /** 只记录鼠标主键按下的位置，触屏保留页面滚动。 */
    function start(event: PointerEvent) {
      dragged = false;
      pointerAnchor = event.pointerType === "mouse" && event.button === 0 && !event.shiftKey ? positionOf(event) : undefined;
    }
    /** 鼠标跨格拖选时保留一个文档选区，同格拖动继续允许选择预览文字。 */
    function move(event: PointerEvent) {
      if (!(event.buttons & 1) || pointerAnchor === undefined) return;
      const head = positionOf(event);
      if (head === undefined || (head === pointerAnchor && !dragged)) return;
      if (readTableTarget(editor, pointerAnchor)?.pos !== readTableTarget(editor, head)?.pos) return;
      event.preventDefault();
      window.getSelection()?.removeAllRanges();
      dragged = true;
      select(head, pointerAnchor);
    }

    refresh();
    const observer = new MutationObserver(scheduleRefresh);
    observer.observe(paper, { childList: true, subtree: true });
    editor.on("update", scheduleRefresh);
    paper.addEventListener("pointerdown", start);
    paper.addEventListener("pointermove", move);
    paper.addEventListener("click", click);
    paper.addEventListener("focusin", focus);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      editor.off("update", scheduleRefresh);
      paper.removeEventListener("pointerdown", start);
      paper.removeEventListener("pointermove", move);
      paper.removeEventListener("click", click);
      paper.removeEventListener("focusin", focus);
      for (const cell of focusable) cell.removeAttribute("tabindex");
    };
  }, [editor, markdown, scroller]);

  return paperView && <SimpleTableTools editor={editor} surface={surface} paperView={paperView} />;
}
