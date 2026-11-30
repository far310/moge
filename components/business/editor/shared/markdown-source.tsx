"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import {
  Annotation,
  Compartment,
  EditorSelection,
  EditorState,
  Transaction,
} from "@codemirror/state";
import {
  EditorView,
  drawSelection,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  indentWithTab,
  isolateHistory,
  redo,
  redoDepth,
  undo,
  undoDepth,
} from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import {
  ensureSyntaxTree,
  HighlightStyle,
  indentUnit,
  syntaxHighlighting,
} from "@codemirror/language";
import { formatMarkdownSelection, markdownInlineStatus, protectInlineDelete, type MarkdownInlineKind } from "@/features/editor/content/markdown-inline-format";
import { markdownStructuredDelete } from "@/features/editor/content/markdown-structured-delete";
import { resumeMarkdownLimit } from "@/features/resume/markdown/image";
import { tags } from "@lezer/highlight";
import { MarkdownSelectionAI } from "./markdown-selection-ai";

export interface MarkdownSourceHandle {
  /** 恢复键盘输入并保留 CodeMirror 的当前选区。 */
  focus: () => void;
  selection: () => { start: number; end: number };
  /** 选区位于单个 Markdown 标题行时，返回其级别。 */
  headingLevel: () => number | undefined;
  /** 读取选区覆盖的顶层 Markdown 段落和标题，跳过代码、表格与列表。 */
  alignmentTargets: () => { start: number; end: number }[];
  /** 获取当前选区之后完整 Markdown 块的边界，供独立图片块插入。 */
  blockEnd: () => number;
  replace: (
    start: number,
    end: number,
    text: string,
    from?: number,
    to?: number,
  ) => void;
  /** 以单次事务对正文选区应用行内格式。 */
  formatInline: (kind: MarkdownInlineKind, opening: string, closing: string, fallback: string) => void;
  /** 同步读取当前选区的格式与色值，供源码工具栏显示。 */
  inlineStatus: () => ReturnType<typeof markdownInlineStatus>;
  setText: (text: string) => void;
  select: (from: number, to: number, focus?: boolean) => void;
  undo: () => void;
  redo: () => void;
}

type Props = {
  editorRef: RefObject<MarkdownSourceHandle | null>;
  value: string;
  onChange: (value: string) => void;
  /** 同步光标和选区起点，选区方向变化时工具栏也能更新。 */
  onSelection: (head: number, anchor: number) => void;
  onScroll: (area: HTMLElement) => void;
  onHistory: (history: { undo: boolean; redo: boolean }) => void;
  onLimit: () => void;
  active: boolean;
  editable: boolean;
  sharedHistory: boolean;
  onUndo: () => void;
  onRedo: () => void;
};

const externalUpdate = Annotation.define<boolean>();
const highlight = HighlightStyle.define([
  { tag: tags.heading, color: "#344766", fontWeight: "600" },
  { tag: tags.strong, fontWeight: "600", color: "#344766" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: [tags.link, tags.url], color: "#6471bf" },
  { tag: [tags.monospace, tags.processingInstruction], color: "#9a5d50" },
  { tag: [tags.meta, tags.contentSeparator], color: "#98a2b4" },
]);

// Apply only the changed range so external updates map the existing cursor and
// history, instead of replacing the document or rebuilding the editor.
function difference(before: string, after: string) {
  let from = 0;
  while (
    from < before.length &&
    from < after.length &&
    before[from] === after[from]
  )
    from++;
  let to = before.length,
    end = after.length;
  while (to > from && end > from && before[to - 1] === after[end - 1]) {
    to--;
    end--;
  }
  return { from, to, insert: after.slice(from, end) };
}

/** 将外部 Markdown 同步到 CodeMirror，选区和文档偏移统一使用单字符换行。 */
export function MarkdownSource(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [selectionState, setSelectionState] = useState<EditorState | null>(null);
  const latest = useRef(props);
  const permissions = useRef(new Compartment());
  useLayoutEffect(() => {
    latest.current = props;
  });

  useLayoutEffect(() => {
    const initial = latest.current;
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: initial.value,
        extensions: [
          lineNumbers(),
          drawSelection(),
          markdown({ base: markdownLanguage }),
          syntaxHighlighting(highlight),
          indentUnit.of("  "),
          EditorState.tabSize.of(2),
          initial.sharedHistory ? [] : history(),
          permissions.current.of([
            EditorState.readOnly.of(!initial.editable),
            EditorView.editable.of(initial.editable),
          ]),
          EditorView.contentAttributes.of({
            "data-testid": "markdown-source",
            "aria-label": "Markdown 简历源码",
            spellcheck: "false",
          }),
          // 源码删除先保护项目围栏，再走原有输入长度限制。
          EditorState.transactionFilter.of(protectInlineDelete),
          markdownStructuredDelete,
          EditorState.transactionFilter.of((transaction) => {
            if (!transaction.docChanged || transaction.newDoc.length <= resumeMarkdownLimit)
              return transaction;
            latest.current.onLimit();
            return [];
          }),
          keymap.of([
            {
              key: "Mod-z",
              run: () => {
                performUndo();
                return true;
              },
            },
            {
              key: "Mod-Shift-z",
              run: () => {
                performRedo();
                return true;
              },
            },
            {
              key: "Mod-y",
              run: () => {
                performRedo();
                return true;
              },
            },
            indentWithTab,
            ...defaultKeymap,
          ]),
          EditorView.domEventHandlers({
            scroll: (_event, editor) => {
              if (latest.current.active)
                latest.current.onScroll(editor.scrollDOM);
            },
          }),
          EditorView.updateListener.of((update) => {
            if (
              update.docChanged &&
              update.transactions.some(
                (tr) => tr.docChanged && !tr.annotation(externalUpdate),
              )
            )
              latest.current.onChange(update.state.doc.toString());
            if (
              latest.current.active &&
              (update.selectionSet || update.docChanged)
            ) {
              latest.current.onSelection(update.state.selection.main.head, update.state.selection.main.anchor);
              // 用同一份快照定位 AI 选区，并识别审核期间的外部编辑。
              setSelectionState(update.state);
            }
            if (update.docChanged) reportHistory();
          }),
        ],
      }),
    });
    viewRef.current = view;
    function reportHistory() {
      if (!initial.sharedHistory)
        latest.current.onHistory({
          undo: undoDepth(view.state) > 0,
          redo: redoDepth(view.state) > 0,
        });
    }
    function performUndo() {
      if (view.state.readOnly) return;
      if (initial.sharedHistory) latest.current.onUndo();
      else undo(view);
    }
    function performRedo() {
      if (view.state.readOnly) return;
      if (initial.sharedHistory) latest.current.onRedo();
      else redo(view);
    }
    initial.editorRef.current = {
      focus: () => view.focus(),
      selection: () => {
        const { from, to } = view.state.selection.main;
        return { start: from, end: to };
      },
      /** 按完整源码行识别标题，忽略选中行尾时带上的换行。 */
      headingLevel() {
        const { state } = view;
        const { from, to } = state.selection.main;
        const line = state.doc.lineAt(from);
        const end = to > from && state.sliceDoc(to - 1, to) === "\n" ? to - 1 : to;
        if (end > line.to || !/^ {0,3}#{1,4}(?:\s|$)/.test(line.text)) return;
        // 标题标记必须属于语法树中的标题节点，避免把代码围栏中的 ## 当成标题。
        const tree = ensureSyntaxTree(state, Math.min(line.to + 1, state.doc.length), 30);
        const marker = line.from + line.text.indexOf("#");
        const node = tree?.resolve(marker, 1);
        const heading = node?.name === "HeaderMark" ? node.parent : node;
        const level = /^ATXHeading([1-4])$/.exec(heading?.name ?? "")?.[1];
        return level ? Number(level) : undefined;
      },
      /** 读取选区覆盖的顶层标题和段落。 */
      alignmentTargets() {
        const state = view.state;
        const { from, to } = state.selection.main;
        const tree = ensureSyntaxTree(state, to, 30);
        const targets: { start: number; end: number }[] = [];
        for (let node = tree?.topNode.firstChild; node && node.from <= to; node = node.nextSibling) {
          const touches = from === to
            ? node.from <= from && from <= node.to
            : node.from < to && from < node.to;
          if (touches && /^(?:Paragraph|ATXHeading[1-6]|SetextHeading[12])$/.test(node.name)) {
            targets.push({ start: state.doc.lineAt(node.from).from, end: state.doc.lineAt(node.to).to });
          }
        }
        return targets;
      },
      /** 将插图定位到完整块之后，选中的文字和块内语法都保留。 */
      blockEnd() {
        const { state } = view;
        const end = state.selection.main.to;
        // 解析未完成时放到文档末尾，避免将图片插入尚未识别的块内部。
        const tree = ensureSyntaxTree(state, state.doc.length, 30);
        if (!tree) return state.doc.length;
        const block = tree?.topNode.childBefore(end + 1);
        return state.doc.lineAt(block && block.to >= end ? block.to : end).to;
      },
      replace(start, end, text, from = start + text.length, to = from) {
        if (view.state.readOnly) return;
        const snapshot = view.scrollSnapshot();
        view.dispatch({
          changes: { from: start, to: end, insert: text },
          selection: EditorSelection.range(from, to),
          effects: snapshot,
          annotations: [
            Transaction.userEvent.of("input.toolbar"),
            isolateHistory.of("full"),
          ],
        });
        view.focus();
      },
      inlineStatus: () => markdownInlineStatus(view.state),
      /** 保留同一选区和滚动位置，连续点击不同格式仍作用于选中文字。 */
      formatInline(kind, opening, closing, fallback) {
        if (view.state.readOnly) return;
        const format = formatMarkdownSelection(view.state, kind, opening, closing, fallback);
        if (!format) return;
        view.dispatch({
          changes: format.changes,
          selection: EditorSelection.range(format.from, Math.max(format.from, format.to)),
          effects: view.scrollSnapshot(),
          annotations: [Transaction.userEvent.of("input.toolbar"), isolateHistory.of("full")],
        });
        view.focus();
      },
      setText(text) {
        if (view.state.readOnly || text === view.state.doc.toString()) return;
        view.dispatch({
          changes: difference(view.state.doc.toString(), text),
          effects: view.scrollSnapshot(),
          annotations: isolateHistory.of("full"),
        });
      },
      select(from, to, focus = true) {
        view.dispatch({
          selection: EditorSelection.range(from, to),
          effects: EditorView.scrollIntoView(from, { y: "center" }),
        });
        if (focus) view.focus();
      },
      undo: performUndo,
      redo: performRedo,
    };
    reportHistory();
    // 工具栏初次挂载时同步当前光标，保证格式入口立即显示选中态。
    latest.current.onSelection(view.state.selection.main.head, view.state.selection.main.anchor);
    return () => {
      initial.editorRef.current = null;
      viewRef.current = null;
      view.destroy();
    };
  }, []);

  useLayoutEffect(() => {
    const view = viewRef.current;
    // CodeMirror 内部用 LF，先统一换行以免差量边界切开 CRLF。
    const value = props.value.replace(/\r\n?/g, "\n");
    if (!view || value === view.state.doc.toString()) return;
    view.dispatch({
      changes: difference(view.state.doc.toString(), value),
      effects: view.scrollSnapshot(),
      annotations: [
        externalUpdate.of(true),
        Transaction.addToHistory.of(false),
      ],
    });
  }, [props.value]);
  useLayoutEffect(() => {
    viewRef.current?.dispatch({
      effects: permissions.current.reconfigure([
        EditorState.readOnly.of(!props.editable),
        EditorView.editable.of(props.editable),
      ]),
    });
  }, [props.editable]);
  useLayoutEffect(() => {
    const view = viewRef.current;
    if (props.active && view) {
      // 切回源码时读取当前快照，包括可视化模式下已同步的外部编辑。
      setSelectionState(view.state);
      view.requestMeasure();
    }
  }, [props.active]);

  return <>
    <div className="source-scroll markdown-source" ref={host} />
    {props.active && props.editable && selectionState && viewRef.current && host.current && (
      <MarkdownSelectionAI view={viewRef.current} state={selectionState} surface={host.current} />
    )}
  </>;
}
