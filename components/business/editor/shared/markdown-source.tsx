"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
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
  HighlightStyle,
  indentUnit,
  syntaxHighlighting,
} from "@codemirror/language";
import { tags } from "@lezer/highlight";

export interface MarkdownSourceHandle {
  /** 恢复键盘输入并保留 CodeMirror 的当前选区。 */
  focus: () => void;
  selection: () => { start: number; end: number };
  replace: (
    start: number,
    end: number,
    text: string,
    from?: number,
    to?: number,
  ) => void;
  setText: (text: string) => void;
  select: (from: number, to: number, focus?: boolean) => void;
  undo: () => void;
  redo: () => void;
}

type Props = {
  editorRef: RefObject<MarkdownSourceHandle | null>;
  value: string;
  onChange: (value: string) => void;
  onSelection: (position: number) => void;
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

export function MarkdownSource(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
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
          EditorState.transactionFilter.of((transaction) => {
            if (!transaction.docChanged || transaction.newDoc.length <= 150000)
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
            )
              latest.current.onSelection(update.state.selection.main.head);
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
    return () => {
      initial.editorRef.current = null;
      viewRef.current = null;
      view.destroy();
    };
  }, []);

  useLayoutEffect(() => {
    const view = viewRef.current;
    if (!view || props.value === view.state.doc.toString()) return;
    view.dispatch({
      changes: difference(view.state.doc.toString(), props.value),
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
    if (props.active) viewRef.current?.requestMeasure();
  }, [props.active]);

  return <div className="source-scroll markdown-source" ref={host} />;
}
