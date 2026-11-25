"use client";

import { useLayoutEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { useEditorState, type Editor } from "@tiptap/react";
import { PaperColumnResizer } from "@/components/business/resume/paper-design";
import { findColumnBlocks } from "@/features/resume/markdown/columns";
import { splitLayout } from "@/features/resume/markdown/markdown";
import { getColumnWidthKey, layoutRowFallbackKey, readColumnLeft } from "@/features/resume/markdown/section-column";
import { readLayoutRows } from "./simple-layout-rows";

/** 和纸面共用原稿偏移键及未设置宽度时的回退值。 */
export type SimpleLayoutSizing = {
  markdown: string;
  defaultLeft: number;
  widths?: Record<string, number>;
  onResize: (key: string, left: number) => void;
};

/** 附着到实际并排的正文块，左右布局同时记录右侧节点位置。 */
type LayoutDivider = {
  from: number;
  right?: number;
  key: string;
  left: number;
};

const layoutResizeKey = new PluginKey<readonly LayoutDivider[]>("mogeVisualLayoutResize");

/** 根据 Markdown 位置匹配顶层左右布局和外层双栏的比例。 */
function readDividers(doc: ProseMirrorNode, { markdown, widths, defaultLeft }: Omit<SimpleLayoutSizing, "onResize">) {
  const result: LayoutDivider[] = [];
  const fallback = readColumnLeft(widths, layoutRowFallbackKey, defaultLeft);

  // 双栏内部固定上下排列，只有顶层左右布局需要栏缝手柄。
  const pairedRows = readLayoutRows(doc).filter(({ right, parentStart }) => right !== undefined && parentStart === 0);
  const parts = splitLayout(markdown);
  const starts = parts.flatMap((part, index) => part.kind === "left" && parts[index + 1]?.kind === "right" ? [part.contentStart] : []);
  if (pairedRows.length === starts.length) {
    pairedRows.forEach(({ from, right }, index) => {
      const key = getColumnWidthKey("row", starts[index]);
      result.push({ from, right, key, left: readColumnLeft(widths, key, fallback) });
    });
  }

  const columns = findColumnBlocks(markdown).flatMap((column) => column.kind === "two" ? [column] : []);
  const positions: number[] = [];
  doc.forEach((node, from) => { if (node.type.name === "twoColumnBlock") positions.push(from); });
  if (positions.length === columns.length) {
    positions.forEach((from, index) => {
      const key = getColumnWidthKey("columns", columns[index].start);
      result.push({ from, key, left: readColumnLeft(widths, key, defaultLeft) });
    });
  }
  return result;
}

/** 栏宽与控制锚点只装饰可视化正文，编辑事务不写入栏宽或手柄 HTML。 */
function createLayoutResizePlugin() {
  return new Plugin({
    key: layoutResizeKey,
    state: {
      init: () => [],
      apply(transaction, current) {
        return transaction.getMeta(layoutResizeKey) ?? (transaction.docChanged ? [] : current);
      },
    },
    props: {
      decorations(state) {
        const decorations: Decoration[] = [];
        for (const divider of layoutResizeKey.getState(state) ?? []) {
          const positions = divider.right === undefined ? [divider.from] : [divider.from, divider.right];
          for (const from of positions) {
            const node = state.doc.nodeAt(from);
            if (node) decorations.push(Decoration.node(from, from + node.nodeSize, { style: `--simple-left-ratio: ${divider.left / 100}` }));
          }
          decorations.push(Decoration.widget(divider.from + 1, (view) => {
            const host = view.dom.ownerDocument.createElement("div");
            host.className = "simple-layout-resize-host";
            host.dataset.layoutResize = divider.key;
            host.contentEditable = "false";
            return host;
          }, { side: -1, key: divider.key, ignoreSelection: true, stopEvent: () => true }));
        }
        return DecorationSet.create(state.doc, decorations);
      },
    },
  });
}

/** 可视化两栏直接复用纸面调宽组件，栏位变化后重新绑定当前正文锚点。 */
export function SimpleLayoutResizers({ editor, sizing }: { editor: Editor; sizing: SimpleLayoutSizing }) {
  const doc = useEditorState({ editor, selector: ({ editor: current }) => current.state.doc });
  const { markdown, widths, defaultLeft, onResize } = sizing;
  const dividers = useMemo(() => readDividers(doc, { markdown, widths, defaultLeft }),
    [doc, markdown, widths, defaultLeft]);
  const [mounted, setMounted] = useState<{ divider: LayoutDivider; host: HTMLElement }[]>([]);

  useLayoutEffect(() => {
    editor.registerPlugin(createLayoutResizePlugin());
    return () => { if (!editor.isDestroyed) editor.unregisterPlugin(layoutResizeKey); };
  }, [editor]);

  useLayoutEffect(() => {
    if (editor.isDestroyed) return;
    editor.view.dispatch(editor.state.tr.setMeta(layoutResizeKey, dividers));
    setMounted(dividers.flatMap((divider) => {
      const host = editor.view.dom.querySelector<HTMLElement>(`[data-layout-resize="${divider.key}"]`);
      return host ? [{ divider, host }] : [];
    }));
  }, [editor, dividers]);

  return mounted.map(({ divider, host }) => createPortal(
    <PaperColumnResizer left={divider.left}
      className="simple-layout-column-resizer"
      label={divider.right === undefined ? "可视化双栏比例" : "可视化左右布局比例"}
      measureWidth={() => {
        const row = host.parentElement;
        const columns = divider.right === undefined
          ? row?.querySelectorAll<HTMLElement>(":scope > [data-column]")
          : [row, row?.nextElementSibling];
        return Array.from(columns ?? []).reduce((width, column) => width + (column?.getBoundingClientRect().width ?? 0), 0);
      }}
      onChange={(left) => onResize(divider.key, left)} />,
    host, divider.key));
}
