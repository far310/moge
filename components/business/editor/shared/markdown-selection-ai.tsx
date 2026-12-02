"use client";

import { ChangeSet, Transaction, type EditorState } from "@codemirror/state";
import { isolateHistory } from "@codemirror/commands";
import type { EditorView } from "@codemirror/view";
import { ChevronDown, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ContextToolPosition } from "../v2/template/simple-context-tools";
import { OverlayContainerContext } from "../v2/template/hooks/use-overlay-container";
import { SimpleImproveItems } from "../v2/template/simple-improve-menu";
import { InlineAIPanel } from "../v2/template/simple-inline-ai";
import type { SelectionAction } from "../v2/template/simple-inline-ai-target";
import { markdownExpansionChange, markdownSelectionChanges, preservesMarkdownSelectionStructure, readMarkdownSelection, readMarkdownResumeContext } from "@/features/editor/ai/markdown-selection";
import { usesSelectionContext } from "@/features/editor/ai/selection-context";
import { Button } from "../v2/template/tiptap-ui-primitive/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "../v2/template/tiptap-ui-primitive/dropdown-menu";

/** 选区与原稿同时变化时按快照校验，生成文本转义后走 CodeMirror 的正常保存与撤销。 */
export function MarkdownSelectionAI({ view, state, surface }: {
  view: EditorView; state: EditorState; surface: HTMLElement;
}) {
  const selection = useMemo(() => readMarkdownSelection(state), [state]);
  const shell = useRef<HTMLDivElement>(null);
  const [dismissed, setDismissed] = useState<EditorState | null>(null);
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null);
  const [request, setRequest] = useState<(NonNullable<ReturnType<typeof readMarkdownSelection>> & { action: SelectionAction; context?: string }) | null>(null);
  const close = useCallback(() => setRequest(null), []);
  const start = request?.from ?? selection?.from;
  const end = request?.to ?? selection?.to;
  const reference = useMemo(() => start === undefined || end === undefined ? null : {
    contextElement: view.contentDOM,
    getBoundingClientRect() {
      const first = view.coordsAtPos(Math.min(start, view.state.doc.length), 1);
      const last = view.coordsAtPos(Math.min(end, view.state.doc.length), -1);
      const row = view.state.selection.main.head === start ? first ?? last : last ?? first;
      if (!row) return new DOMRect();
      const center = first && last?.top === first.top ? (first.left + last.right) / 2 : row.left;
      return new DOMRect(center, row.top, 1, row.bottom - row.top);
    },
  }, [view, start, end]);
  const panelReference = useMemo(() => reference && ({
    contextElement: reference.contextElement,
    getBoundingClientRect() {
      const row = reference.getBoundingClientRect();
      const column = view.contentDOM.getBoundingClientRect();
      return new DOMRect(column.left, row.top, column.width, row.height);
    },
  }), [reference, view]);

  useEffect(() => {
    const document = surface.ownerDocument;
    /** 外部点击或 Esc 关闭工具，正文继续保留原生选区。 */
    function dismiss(event: PointerEvent | KeyboardEvent) {
      if (event.type === "keydown") {
        if ((event as KeyboardEvent).key === "Escape" && !shell.current?.contains(document.activeElement)) setDismissed(view.state);
        return;
      }
      if (event.target instanceof Node && !shell.current?.contains(event.target)) {
        setDismissed(surface.contains(event.target) ? null : view.state);
      }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", dismiss);
    };
  }, [surface, view]);

  /** 审核期间的外部编辑会使当前建议过期，避免写入错位的 Markdown。 */
  function isCurrent() {
    return !!request && !view.state.readOnly && view.state.doc === request.doc;
  }

  /** 点击时核对当前选区，避免菜单失焦或外部编辑后误用旧位置。 */
  function startAI(action: SelectionAction) {
    const live = readMarkdownSelection(view.state);
    if (live && live.doc === selection?.doc && live.from === selection.from && live.to === selection.to) {
      // 用选区所在的完整源码快照作为参考，重试与续改沿用同一份原稿。
      const context = "improvement" in action && usesSelectionContext(action.improvement)
        ? readMarkdownResumeContext(live.doc.toString()) : undefined;
      setRequest({ ...live, action, context });
    }
  }

  /** 校验追加和原位替换的 Markdown 结构，将通过校验的变更写入同一个事务。 */
  function apply(_suggestion: unknown, values?: readonly (string | undefined)[], additions?: readonly string[]) {
    if (!request?.parts.length || !isCurrent()) return false;
    const expands = "improvement" in request.action && request.action.improvement === "expand";
    const expansionChange = expands && additions ? markdownExpansionChange(request, additions) : null;
    const edits = expands ? expansionChange : values && markdownSelectionChanges(request, values);
    if (!edits) return false;
    const changes = view.state.changes(edits);
    if (changes.empty) return true;
    const candidate = changes.apply(request.doc);
    if (!expands && !preservesMarkdownSelectionStructure(request.doc.toString(), candidate.toString())) return false;
    view.dispatch({
      changes,
      selection: { anchor: changes.mapPos(expansionChange?.from ?? request.to, 1) },
      annotations: [Transaction.userEvent.of("input.ai"), isolateHistory.of("full")],
    });
    return view.state.doc.eq(candidate);
  }

  if (!reference || (!request && dismissed === state)) return null;
  return <div ref={shell}>
    <div ref={setOverlay} />
    {request && panelReference ? <InlineAIPanel
      request={{ ...request, mode: "selection" }}
      reference={panelReference} surface={surface} boundary={view.scrollDOM} stale={state.doc !== request.doc}
      getSourcePreview={(values, additions) => {
        const from = request.doc.lineAt(request.from).from;
        const to = request.doc.lineAt(request.to).to;
        if (additions) {
          // 展示实际写入的 Markdown，范围包括新增列表项或单独的段落。
          const change = markdownExpansionChange(request, additions);
          if (!change) return null;
          const changes = ChangeSet.of(change, request.doc.length);
          return changes.apply(request.doc).sliceString(changes.mapPos(from, -1), changes.mapPos(Math.max(to, change.from), 1));
        }
        if (!values) return request.doc.sliceString(from, to);
        const changes = ChangeSet.of(markdownSelectionChanges(request, values), request.doc.length);
        return changes.apply(request.doc).sliceString(changes.mapPos(from, -1), changes.mapPos(to));
      }}
      isCurrent={isCurrent} onApply={apply} onClose={close} onRestoreFocus={() => view.focus()}
    /> : selection && <OverlayContainerContext.Provider value={overlay}>
      <ContextToolPosition surface={surface} boundary={view.scrollDOM} reference={reference} placement="top">
        <div className="simple-selection-toolbar" role="toolbar" aria-label="Markdown 选区操作工具栏">
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" className="simple-selection-improve" aria-label="改进选中文字">
                <Sparkles className="tiptap-button-icon" /><span>AI 改进</span><ChevronDown className="tiptap-button-dropdown-small" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent aria-label="改进选中文字" className="simple-selection-dropdown simple-editor-context-menu simple-improve-menu">
              <SimpleImproveItems onSelect={startAI} />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </ContextToolPosition>
    </OverlayContainerContext.Provider>}
  </div>;
}
