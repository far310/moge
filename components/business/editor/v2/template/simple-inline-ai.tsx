"use client";

import { autoUpdate, flip, offset, shift, size, useFloating } from "@floating-ui/react";
import { useEditorState, type Editor } from "@tiptap/react";
import { ArrowDownToLine, ArrowUp, Check, ChevronDown, RotateCcw, Sparkles, Square, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSession } from "@/features/account/session/queries";
import { inlineTones, type InlineAIOptions, type InlineTone } from "@/features/editor/ai/inline-actions";
import { useStatus } from "@/features/platform/availability/queries";
import { api } from "@/lib/http/platform-client";
import { applyInlineSuggestion, inlineRequestLabel, type InlineAIRequest } from "./simple-inline-ai-target";
import { Button } from "./tiptap-ui-primitive/button";

/** 同一次请求的参数快照；重试不意外读取尚未发送的输入。 */
type GenerationInput = { text: string; inline?: InlineAIOptions; refinement?: { suggestion: string; instruction: string } };

/** 斜杠与选区共用的非模态面板：就地输入、停止和审核，明确应用后才更新正文。 */
export function SimpleInlineAI({ editor, surface, request, onClose }: {
  editor: Editor; surface: HTMLElement; request: InlineAIRequest; onClose: () => void;
}) {
  const action = request.mode === "selection" ? request.action : null;
  const language = action && "language" in action ? action.language : undefined;
  const improvement = action && "improvement" in action ? action.improvement : undefined;
  const task = language ? "translate" : "polish";
  const prompt = request.mode === "ask" || improvement === "custom";
  const label = inlineRequestLabel(request);
  const session = useSession();
  const status = useStatus();
  const route = status.data?.config.ai?.[task];
  const stale = useEditorState({ editor, selector: ({ editor }) => editor.state.doc !== request.doc });
  const [question, setQuestion] = useState("");
  const [tone, setTone] = useState<InlineTone | "">(action && "tone" in action ? action.tone : "");
  const [result, setResult] = useState("");
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  const last = useRef<GenerationInput | null>(null);
  const initialFocus = useRef(false);
  const questionField = useRef<HTMLTextAreaElement>(null);
  const phaseFocus = useRef<HTMLButtonElement>(null);
  const text = request.mode === "ask" ? question.trim() : request.text;
  const custom = improvement === "custom" ? question.trim() : undefined;
  const unavailable = stale ? "正文已变化，请重新打开 AI。"
    : session.isError || status.isError ? "暂时无法连接 AI 服务。"
    : session.isPending || status.isPending ? "正在检查 AI 服务…"
    : !session.data?.user ? "请先登录，再使用 AI。"
    : !route?.enabled ? "该 AI 服务尚未启用。" : null;
  const initial: GenerationInput = { text, inline: improvement || tone ? { improvement, tone: tone || undefined, instruction: custom } : undefined };
  const overLimit = !!route && text.length + (custom?.length ?? 0) > route.inputLimit;
  const boundary = surface.closest<HTMLElement>(".rich-scroll") ?? undefined;
  const padding = { top: 52, bottom: 8, left: 8, right: 8 };
  const { refs, floatingStyles, middlewareData, isPositioned } = useFloating({
    strategy: "fixed", placement: "bottom-start", whileElementsMounted: autoUpdate,
    middleware: [offset(6), flip({ boundary, padding }), shift({ boundary, padding }),
      size({ boundary, padding, apply({ availableHeight, availableWidth, rects, elements }) {
        elements.floating.style.width = `${Math.max(0, Math.min(520, rects.reference.width, availableWidth))}px`;
        elements.floating.style.maxHeight = `${Math.max(0, availableHeight)}px`;
      } }),
      // 写作入口用独立覆盖层提示目标行，避免直接修改 ProseMirror 管理的 DOM。
      { name: "writingAnchor", fn: ({ rects }) => ({ data: rects.reference }) }],
  });

  useLayoutEffect(() => {
    const dom = editor.view.dom;
    refs.setPositionReference({
      contextElement: dom,
      getBoundingClientRect() {
        // 删除斜杠和焦点变化都可能重建段落 DOM，每次定位重新读取当前节点。
        const view = editor.view;
        const $pos = view.state.doc.resolve(Math.min(request.from, view.state.doc.content.size));
        const block = $pos.depth ? view.nodeDOM($pos.before()) : null;
        const row = block instanceof Element ? block.getBoundingClientRect() : view.coordsAtPos($pos.pos);
        const column = dom.getBoundingClientRect();
        const style = getComputedStyle(dom);
        const left = column.left + (Number.parseFloat(style.paddingLeft) || 0);
        const right = column.right - (Number.parseFloat(style.paddingRight) || 0);
        return new DOMRect(left, row.top, right - left, row.bottom - row.top);
      },
    });
    return () => refs.setPositionReference(null);
  }, [editor, refs, request]);

  useLayoutEffect(() => {
    if (!isPositioned) return;
    if (!initialFocus.current) {
      initialFocus.current = true;
      (questionField.current ?? refs.floating.current)?.focus({ preventScroll: true });
    } else if (busy || result) phaseFocus.current?.focus({ preventScroll: true });
  }, [busy, isPositioned, refs, result]);

  useEffect(() => {
    const document = surface.ownerDocument;
    /** 点击正文或外部控制时关闭，但不抢回焦点。 */
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !refs.floating.current?.contains(event.target)) onClose();
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [surface, refs, onClose]);

  useEffect(() => () => { pending.current?.abort(); }, []);

  /** 停止等待，并让旧请求的响应永远不能进入审核状态。 */
  function stop() {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setError("已停止生成。");
    requestAnimationFrame(() => (questionField.current ?? refs.floating.current)?.focus({ preventScroll: true }));
  }

  /** 关闭或应用后恢复正文键盘焦点，不改变原有选区。 */
  function close() {
    onClose();
    requestAnimationFrame(() => { if (!editor.isDestroyed) editor.view.focus(); });
  }

  /** 发送当前明确展示的最小上下文；结果留在面板，不直接修改原稿。 */
  async function submit(input: GenerationInput) {
    if (pending.current || !route || unavailable || editor.isDestroyed || !editor.isEditable || editor.state.doc !== request.doc
      || !input.text.trim() || (improvement === "custom" && !input.inline?.instruction)) return;
    const length = input.text.length + (input.inline?.instruction?.length ?? 0)
      + (input.refinement ? input.refinement.suggestion.length + input.refinement.instruction.length : 0);
    if (length > route.inputLimit) { setError("发送内容超出服务长度限制。"); return; }
    const controller = new AbortController();
    pending.current = controller;
    last.current = input;
    setBusy(true);
    setError("");
    try {
      const response = await api<{ text: string }>("ai", "POST", {
        task, text: input.text, revision: route.revision, consent: true, inline: input.inline, refinement: input.refinement,
        ...(language ? { targetLanguage: language } : {}),
        ...(request.mode !== "selection" ? { writingMode: request.mode } : {}),
      }, controller.signal);
      if (controller.signal.aborted) return;
      if (!response.text.trim()) throw new Error("AI 未返回内容，请重试。");
      setResult(response.text.trim());
      setInstruction("");
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "生成失败，请重试。");
    } finally {
      if (pending.current === controller) { pending.current = null; setBusy(false); }
    }
  }

  /** 将附加要求交给同一命令，失败时保留上一版结果供审核。 */
  function refine() {
    if (last.current && instruction.trim()) void submit({ ...last.current, refinement: { suggestion: result, instruction: instruction.trim() } });
  }

  /** 发起写入前再次检查原稿和结构，避免覆盖其他位置。 */
  function apply(replace: boolean) {
    if (!pending.current && applyInlineSuggestion(editor, request, result, replace)) close();
    else setError("无法在当前正文位置应用建议，请重新选择位置。");
  }

  const primaryLabel = prompt ? "发送给 AI" : "确认生成";
  const canSubmit = !!text.trim() && (!prompt || !!question.trim()) && !unavailable && !overLimit;
  const anchor = isPositioned && !stale && request.mode !== "selection" ? middlewareData.writingAnchor : undefined;
  return <>
    {anchor && <span className="simple-inline-ai-anchor" aria-hidden="true"
      style={{ left: anchor.x, top: anchor.y, width: anchor.width, height: anchor.height }} />}
    <section ref={refs.setFloating} className="simple-inline-ai" role="dialog" aria-label={label} tabIndex={-1}
    style={{ ...floatingStyles, visibility: isPositioned ? undefined : "hidden" }}
    onKeyDown={(event) => {
      if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      if (busy) stop(); else close();
    }}>
    <header className="simple-inline-ai-header">
      <Sparkles aria-hidden="true" />
      <strong>{label}</strong>
      <Button type="button" variant="ghost" aria-label="关闭 AI 面板" tooltip="关闭" onClick={close}><X className="tiptap-button-icon" /></Button>
    </header>
    {busy ? <div className="simple-inline-ai-status">
      <span role="status">AI 正在生成<span className="simple-inline-ai-dots" aria-hidden="true"><i /><i /><i /></span></span>
      <Button ref={phaseFocus} type="button" variant="ghost" aria-label="停止生成" tooltip="停止生成" onClick={stop}><Square className="tiptap-button-icon" /></Button>
    </div> : result ? <>
      {request.mode === "selection" && <details className="simple-inline-ai-source"><summary>查看原文</summary><p>{request.text}</p></details>}
      <div className="simple-inline-ai-result" aria-label="AI 建议">{result}</div>
      <form className="simple-inline-ai-followup" onSubmit={(event) => { event.preventDefault(); refine(); }}>
        <input aria-label="追加修改要求" placeholder="追加修改要求…" value={instruction} maxLength={1000} onChange={(event) => setInstruction(event.target.value)} />
        <Button type="submit" variant="ghost" aria-label="发送追加要求" tooltip="发送追加要求" disabled={!!unavailable || !instruction.trim()}><ArrowUp className="tiptap-button-icon" /></Button>
      </form>
      <div className="simple-inline-ai-actions">
        <Button type="button" variant="ghost" aria-label="重试" tooltip="重试" disabled={!!unavailable} onClick={() => { if (last.current) void submit(last.current); }}><RotateCcw className="tiptap-button-icon" /></Button>
        <Button type="button" variant="ghost" onClick={close}>舍弃</Button>
        {request.mode === "selection" && <Button type="button" variant="ghost" disabled={!!stale} onClick={() => apply(false)}><ArrowDownToLine className="tiptap-button-icon" />插入下方</Button>}
        <Button ref={phaseFocus} type="button" variant="ghost" className="simple-inline-ai-primary" disabled={!!stale} onClick={() => apply(request.mode === "selection")}>
          <Check className="tiptap-button-icon" />{request.mode === "selection" ? "替换选区" : "插入正文"}
        </Button>
      </div>
    </> : <form onSubmit={(event) => { event.preventDefault(); if (canSubmit) void submit(initial); }}>
      {request.mode !== "ask" && (text ? <details open={!prompt} className="simple-inline-ai-source">
        <summary>{request.mode === "continue" ? "发送的上文" : "发送的选中文字"}</summary><p>{text}</p>
      </details> : <p className="simple-inline-ai-meta">当前位置前没有可用于续写的正文。</p>)}
      {prompt && <textarea ref={questionField} aria-label={custom !== undefined ? "改写要求" : "问题"}
        placeholder={custom !== undefined ? "想怎么改这段文字？" : "问 AI 你想写什么…"} rows={2} maxLength={1000} value={question}
        onChange={(event) => setQuestion(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
          event.preventDefault();
          if (canSubmit) void submit(initial);
        }} />}
      <div className="simple-inline-ai-actions">
        {request.mode !== "selection" && <label className="simple-inline-ai-tone">
          <select aria-label="语气" value={tone} onChange={(event) => setTone(event.target.value as InlineTone | "")}>
            <option value="">语气：默认</option>
            {Object.entries(inlineTones).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
          </select><ChevronDown aria-hidden="true" />
        </label>}
        <span className="simple-inline-ai-meta">{route?.enabled ? `发送至 ${route.name}` : ""}</span>
        <Button type="submit" variant="ghost" className="simple-inline-ai-primary" aria-label={primaryLabel} tooltip={primaryLabel} disabled={!canSubmit}>
          <ArrowUp className="tiptap-button-icon" />{prompt ? null : primaryLabel}
        </Button>
      </div>
    </form>}
    {(unavailable || (!result && overLimit) || error) && <p className="simple-inline-ai-message" role={error ? "alert" : "status"}>
      {unavailable ?? (error || "发送内容超出服务长度限制。")}
    </p>}
    </section>
  </>;
}
