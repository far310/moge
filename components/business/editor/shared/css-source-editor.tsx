"use client";

import { useLayoutEffect, useRef } from "react";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { css } from "@codemirror/lang-css";
import { bracketMatching, defaultHighlightStyle, indentOnInput, syntaxHighlighting } from "@codemirror/language";
import { Annotation, Compartment, EditorState, Transaction } from "@codemirror/state";
import { EditorView, highlightActiveLine, keymap, lineNumbers, placeholder } from "@codemirror/view";
import type { CssSourceProps } from "./css-source";

/** 标记切换模板、重置排版或远端同步带来的外部更新。 */
const externalUpdate = Annotation.define<boolean>();

/** 编辑区域独立滚动，边框和焦点状态沿用当前页面的主题。 */
const editorTheme = EditorView.theme({
  "&": {
    height: "100%",
    border: "1px solid var(--border)",
    borderRadius: "0.625rem",
    backgroundColor: "var(--surface)",
    color: "var(--foreground)",
    fontSize: "0.875rem",
  },
  "&.cm-focused": { outline: "2px solid var(--focus)", outlineOffset: "2px" },
  ".cm-scroller": { overflow: "auto", lineHeight: "1.6" },
  ".cm-content, .cm-gutter": { paddingBlock: "0.5rem" },
  ".cm-gutters": { backgroundColor: "var(--surface)", color: "var(--muted)", borderColor: "var(--border)" },
  ".cm-activeLine": { backgroundColor: "color-mix(in oklab, var(--accent) 6%, transparent)" },
  ".cm-placeholder": { color: "var(--muted)" },
});

/** 配置输入权限，允许在只读状态下通过键盘聚焦和复制 CSS。 */
function cssPermissions(readOnly: boolean) {
  return [
    EditorState.readOnly.of(readOnly),
    EditorView.editable.of(!readOnly),
    EditorView.contentAttributes.of({
      tabindex: "0",
      "aria-readonly": String(readOnly),
    }),
  ];
}

/** 管理 CodeMirror 实例，只将用户编辑回传给调用方。 */
export function CssSourceEditor(props: Omit<CssSourceProps, "className">) {
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const latest = useRef(props);
  const permissions = useRef(new Compartment());
  const { value, readOnly = false } = props;

  useLayoutEffect(() => {
    latest.current = props;
  }, [props]);

  useLayoutEffect(() => {
    if (!host.current) return;
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: latest.current.value,
        extensions: [
          css(),
          syntaxHighlighting(defaultHighlightStyle),
          lineNumbers(),
          highlightActiveLine(),
          bracketMatching(),
          indentOnInput(),
          history(),
          keymap.of([...historyKeymap, ...defaultKeymap]),
          placeholder("h2 { letter-spacing: 2px; }"),
          EditorView.lineWrapping,
          editorTheme,
          permissions.current.of(cssPermissions(latest.current.readOnly ?? false)),
          EditorView.contentAttributes.of({
            "aria-label": latest.current.label ?? "自定义 CSS",
            "aria-multiline": "true",
            spellcheck: "false",
            autocapitalize: "off",
            autocorrect: "off",
          }),
          EditorState.transactionFilter.of((transaction) => {
            if (!transaction.docChanged || transaction.annotation(externalUpdate)) return transaction;
            if (transaction.startState.readOnly) return [];
            // 粘贴超出上限时保留原稿。历史草稿即使已超限，也能逐步删减。
            if (
              transaction.newDoc.length <= latest.current.maxLength ||
              transaction.newDoc.length < transaction.startState.doc.length
            ) return transaction;
            latest.current.onLimit();
            return [];
          }),
          EditorView.updateListener.of((update) => {
            if (update.transactions.some((transaction) => transaction.docChanged && !transaction.annotation(externalUpdate))) {
              latest.current.onChange(update.state.doc.toString());
            }
          }),
        ],
      }),
    });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    // 输入回传通常已与编辑器同值。外部替换只同步内容，不写入本次编写历史。
    const view = viewRef.current;
    if (!view || view.state.doc.toString() === value) return;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: value },
      annotations: [externalUpdate.of(true), Transaction.addToHistory.of(false)],
    });
  }, [value]);

  useLayoutEffect(() => {
    // 连接状态和权限可以动态变化，更新配置时保留当前实例及光标。
    viewRef.current?.dispatch({ effects: permissions.current.reconfigure(cssPermissions(readOnly)) });
  }, [readOnly]);

  return <div ref={host} className="h-full" />;
}
