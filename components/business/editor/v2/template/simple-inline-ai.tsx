"use client";

import { autoUpdate, flip, offset, shift, size, useFloating, type VirtualElement } from "@floating-ui/react";
import { useEditorState, type Editor } from "@tiptap/react";
import { DOMSerializer, type Fragment } from "@tiptap/pm/model";
import { ArrowUp, Check, ChevronDown, RotateCcw, Sparkles, Square, X } from "lucide-react";
import { useDeferredValue, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "cn";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useSession } from "@/features/account/session/queries";
import { inlineTones, type InlineAIOptions, type InlineTone } from "@/features/editor/ai/inline-actions";
import { useStatus } from "@/features/platform/availability/queries";
import { readSelectionParts } from "@/features/editor/ai/selection-parts";
import { readInlineSuggestion } from "@/features/editor/ai/suggestion";
import { streamInlineAI } from "@/features/editor/ai/stream";
import { applyInlineSuggestion, inlineSelectionPreview, inlineRequestLabel, type InlineAIRequest, type InlineAIInput } from "./simple-inline-ai-target";
import { Button } from "./tiptap-ui-primitive/button";

/** 同一次请求的参数快照；重试不意外读取尚未发送的输入。 */
type GenerationInput = { text: string; inline?: InlineAIOptions; refinement?: { suggestion: string; instruction: string } };

/** 可视化适配器绑定原稿快照、段落定位和 ProseMirror 的写回事务。 */
export function SimpleInlineAI({ editor, surface, request, onClose }: {
  editor: Editor; surface: HTMLElement; request: InlineAIRequest; onClose: () => void;
}) {
  const stale = useEditorState({ editor, selector: ({ editor }) => editor.state.doc !== request.doc });
  const reference = useMemo<VirtualElement>(() => ({
    contextElement: editor.view.dom,
    getBoundingClientRect() {
      // 焦点和协作更新可能重建段落 DOM，每次定位都读取当前节点。
      const view = editor.view;
      const $pos = view.state.doc.resolve(Math.min(request.from, view.state.doc.content.size));
      const block = $pos.depth ? view.nodeDOM($pos.before()) : null;
      const row = block instanceof Element ? block.getBoundingClientRect() : view.coordsAtPos($pos.pos);
      const column = view.dom.getBoundingClientRect();
      const style = getComputedStyle(view.dom);
      const left = column.left + (Number.parseFloat(style.paddingLeft) || 0);
      const right = column.right - (Number.parseFloat(style.paddingRight) || 0);
      return new DOMRect(left, row.top, right - left, row.bottom - row.top);
    },
  }), [editor, request]);

  return <InlineAIPanel request={request} reference={reference} surface={surface}
    boundary={surface.closest<HTMLElement>(".rich-scroll") ?? undefined} stale={stale}
    isCurrent={() => !editor.isDestroyed && editor.isEditable && editor.state.doc === request.doc}
    getSelectionPreview={request.mode === "selection" ? (values) => inlineSelectionPreview(request, values) : undefined}
    onApply={(result, values) => applyInlineSuggestion(editor, request, result, values)}
    onRestoreFocus={() => { if (!editor.isDestroyed) editor.view.focus(); }} onClose={onClose} />;
}

/** 选区和斜杠入口共用的非模态面板，需明确发送和应用才读写原稿。 */
export function InlineAIPanel({
  request, reference, surface, boundary, stale, isCurrent, getSelectionPreview, getSourcePreview, onApply, onRestoreFocus, onClose,
}: {
  request: InlineAIInput; reference: VirtualElement; surface: HTMLElement; boundary?: HTMLElement;
  stale: boolean; isCurrent: () => boolean;
  getSelectionPreview?: (values?: readonly (string | undefined)[]) => Fragment | null;
  getSourcePreview?: (values?: readonly (string | undefined)[]) => string;
  onApply: (result: ReturnType<typeof readInlineSuggestion> | null, values?: readonly (string | undefined)[]) => boolean;
  onRestoreFocus: () => void; onClose: () => void;
}) {
  const editsSelection = request.mode === "selection";
  const selectionBlocks = editsSelection ? request.blocks : undefined;
  const action = request.mode === "selection" ? request.action : null;
  const language = action && "language" in action ? action.language : undefined;
  const improvement = action && "improvement" in action ? action.improvement : undefined;
  const autoPolish = editsSelection && improvement === "polish";
  const task = language ? "translate" : "polish";
  const prompt = request.mode === "ask" || improvement === "custom";
  const label = inlineRequestLabel(request);
  const session = useSession();
  const status = useStatus();
  const route = status.data?.config.ai?.[task];
  const [question, setQuestion] = useState("");
  const [tone, setTone] = useState<InlineTone | "">(action && "tone" in action ? action.tone : "");
  const [result, setResult] = useState("");
  const [partial, setPartial] = useState("");
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  // 主动停止属于普通状态，额度和调用错误使用主题错误色。
  const [feedback, setFeedback] = useState<{ message: string; isError: boolean } | null>(null);
  const pending = useRef<AbortController | null>(null);
  const last = useRef<GenerationInput | null>(null);
  const initialFocus = useRef(false);
  const questionField = useRef<HTMLTextAreaElement>(null);
  const phaseFocus = useRef<HTMLButtonElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const followStream = useRef(true);
  // 优先更新输入与控制按钮，正文预览可在下一帧解析。
  const streamed = useDeferredValue(partial);
  // 结构化响应按编号预览已完成的片段；单一文字片段沿用原有纯文本流。
  const suggestion = useMemo(() => result && !selectionBlocks ? readInlineSuggestion(result) : null, [result, selectionBlocks]);
  const preview = useMemo(() => streamed && !selectionBlocks ? readInlineSuggestion(streamed) : null, [streamed, selectionBlocks]);
  const values = useMemo(() => selectionBlocks && result ? readSelectionParts(selectionBlocks, result)
    : suggestion?.rewrite ? [suggestion.rewrite] : null, [result, selectionBlocks, suggestion]);
  const streamedValues = useMemo(() => selectionBlocks && streamed ? readSelectionParts(selectionBlocks, streamed, true)
    : preview?.rewrite ? [preview.rewrite] : null, [streamed, selectionBlocks, preview]);
  const replacement = useMemo(() => values && getSelectionPreview?.(values), [getSelectionPreview, values]);
  const originalPreview = useMemo(() => result ? getSelectionPreview?.() : undefined, [getSelectionPreview, result]);
  const streamedReplacement = useMemo(() => streamedValues && getSelectionPreview?.(streamedValues), [getSelectionPreview, streamedValues]);
  const canReplace = editsSelection && !!values && (!getSelectionPreview || !!replacement);
  const text = request.mode === "ask" ? question.trim() : request.text;
  const custom = improvement === "custom" ? question.trim() : undefined;
  const unavailable = stale ? "正文已变化，请重新打开 AI。"
    : editsSelection && !request.text ? "选区里没有可改写的文字。"
    : session.isError || status.isError ? "暂时无法连接 AI 服务。"
    : session.isPending || status.isPending ? "正在检查 AI 服务…"
    : !session.data?.user ? "请先登录，再使用 AI。"
    : !route?.enabled ? "该 AI 服务尚未启用。" : null;
  const initial: GenerationInput = { text, inline: improvement || tone ? { improvement, tone: tone || undefined, instruction: custom } : undefined };
  const overLimit = !!route && text.length + (custom?.length ?? 0) > route.inputLimit;
  const limitMessage = "发送内容超出服务长度限制。";
  const message = unavailable ?? feedback?.message ?? (!result && overLimit ? limitMessage : "");
  const isErrorMessage = !unavailable && (feedback?.isError ?? (!result && overLimit));
  /** 以当前模式工具栏的实际底边计算避让空间，源码区已经留出的高度不重复计算。 */
  function collisionOptions() {
    const toolbar = surface.closest(".rich-scroll, .editor-source-pane")?.querySelector(".simple-editor-toolbar-row");
    const top = Math.max(0, boundary?.getBoundingClientRect().top ?? 0);
    const toolbarBottom = toolbar?.getBoundingClientRect().bottom ?? top;
    return { boundary, padding: { top: Math.max(8, toolbarBottom - top + 8), bottom: 8, left: 8, right: 8 } };
  }
  const { refs, floatingStyles, middlewareData, isPositioned } = useFloating({
    strategy: "fixed", placement: "bottom-start", whileElementsMounted: autoUpdate,
    middleware: [offset(6), flip(collisionOptions), shift(() => ({ ...collisionOptions(), crossAxis: true })),
      size(() => ({ ...collisionOptions(), apply({ availableHeight, availableWidth, rects, elements }) {
        elements.floating.style.width = `${Math.max(0, Math.min(520, rects.reference.width, availableWidth))}px`;
        elements.floating.style.maxHeight = `${Math.max(0, availableHeight)}px`;
      } })),
      // 写作入口用独立覆盖层提示目标行，避免直接修改 ProseMirror 管理的 DOM。
      { name: "writingAnchor", fn: ({ rects }) => ({ data: rects.reference }) }],
  });

  useLayoutEffect(() => {
    refs.setPositionReference(reference);
    return () => refs.setPositionReference(null);
  }, [reference, refs]);

  useLayoutEffect(() => {
    if (!isPositioned) return;
    if (!initialFocus.current) {
      initialFocus.current = true;
      (questionField.current ?? refs.floating.current)?.focus({ preventScroll: true });
    } else if (busy || result) phaseFocus.current?.focus({ preventScroll: true });
    else (questionField.current ?? refs.floating.current)?.focus({ preventScroll: true });
  }, [busy, isPositioned, refs, result]);

  useEffect(() => {
    const document = surface.ownerDocument;
    /** 发送前可点外部取消；生成或审核期间保留建议，避免误触丢失。 */
    function dismiss(event: PointerEvent) {
      if (!busy && !result && event.target instanceof Node && !refs.floating.current?.contains(event.target)) onClose();
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [surface, refs, onClose, busy, result]);

  useEffect(() => () => { pending.current?.abort(); }, []);
  useLayoutEffect(() => {
    const element = previewRef.current;
    if (busy && element && followStream.current) element.scrollTop = element.scrollHeight;
  }, [busy, streamed]);

  /** 停止等待，并让旧请求的响应永远不能进入审核状态。 */
  function stop() {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setPartial("");
    setFeedback({ message: "已停止生成。", isError: false });
    requestAnimationFrame(() => (questionField.current ?? refs.floating.current)?.focus({ preventScroll: true }));
  }

  /** 关闭或应用后恢复正文键盘焦点，不改变原有选区。 */
  function close() {
    onClose();
    requestAnimationFrame(onRestoreFocus);
  }

  /** 发送当前明确展示的最小上下文；结果留在面板，不直接修改原稿。 */
  async function submit(input: GenerationInput) {
    if (pending.current || !route || unavailable || !isCurrent()
      || !input.text.trim() || (improvement === "custom" && !input.inline?.instruction)) return;
    const length = input.text.length + (input.inline?.instruction?.length ?? 0)
      + (input.refinement ? input.refinement.suggestion.length + input.refinement.instruction.length : 0);
    if (length > route.inputLimit) { setFeedback({ message: limitMessage, isError: true }); return; }
    const controller = new AbortController();
    pending.current = controller;
    last.current = input;
    setBusy(true);
    followStream.current = true;
    setPartial("");
    setFeedback(null);
    try {
      const response = await streamInlineAI({
        task, text: input.text, revision: route.revision, consent: true, inline: input.inline, refinement: input.refinement,
        ...(selectionBlocks ? { selectionBlocks } : {}),
        ...(language ? { targetLanguage: language } : {}),
        ...(request.mode !== "selection" ? { writingMode: request.mode } : {}),
      }, controller.signal, (value) => {
        if (pending.current === controller) setPartial(value);
      });
      if (controller.signal.aborted) return;
      if (selectionBlocks) {
        if (!readSelectionParts(selectionBlocks, response)) throw new Error("AI 返回的文字片段不完整，请重试。");
      } else {
        const candidate = readInlineSuggestion(response);
        if (!(editsSelection ? candidate.rewrite : candidate.text)) throw new Error("AI 未返回可应用的正文，请重试。");
      }
      setResult(response);
      setInstruction("");
    } catch (cause) {
      if (!controller.signal.aborted) setFeedback({ message: cause instanceof Error ? cause.message : "生成失败，请重试。", isError: true });
    } finally {
      if (pending.current === controller) { pending.current = null; setPartial(""); setBusy(false); }
    }
  }

  /** 将附加要求交给同一命令，失败时保留上一版结果供审核。 */
  function refine() {
    const previous = selectionBlocks ? result : editsSelection ? suggestion?.rewrite : suggestion?.markdown;
    if (last.current && previous && instruction.trim()) void submit({ ...last.current, refinement: { suggestion: previous, instruction: instruction.trim() } });
  }

  /** 发起写入前再次检查原稿和结构，避免覆盖其他位置。 */
  function apply() {
    if (!pending.current && result && isCurrent() && onApply(suggestion, values ?? undefined)) close();
    else setFeedback({ message: "无法在当前正文位置应用建议，请重新选择位置。", isError: true });
  }

  const primaryLabel = autoPolish ? "重试" : prompt ? "发送给 AI" : "确认生成";
  const canSubmit = !!text.trim() && (!prompt || !!question.trim()) && !unavailable && !overLimit;
  const startPolish = useEffectEvent(() => {
    if (!last.current) void submit(initial);
  });
  useEffect(() => {
    if (!autoPolish || !canSubmit) return;
    // 点击润色即确认发送。等菜单关闭后启动，清理重复挂载或已关闭面板的调度。
    const frame = requestAnimationFrame(() => startPolish());
    return () => cancelAnimationFrame(frame);
  }, [autoPolish, canSubmit]);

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
    {busy ? <>
      <div className="simple-inline-ai-status">
      <span role="status">AI 正在生成<span className="simple-inline-ai-dots" aria-hidden="true"><i /><i /><i /></span></span>
      <Button ref={phaseFocus} type="button" variant="ghost" aria-label="停止生成" onClick={stop}><Square className="tiptap-button-icon" />停止</Button>
      </div>
      {(editsSelection ? streamedValues : preview?.text) && <div ref={previewRef} className="simple-inline-ai-result" aria-label="正在生成的建议" onScroll={(event) => {
        const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
        followStream.current = scrollHeight - scrollTop - clientHeight < 24;
      }}><SuggestionPreview suggestion={preview ?? undefined} plain={editsSelection ? streamedValues?.filter(Boolean).join("\n") : undefined} replacement={streamedReplacement} source={streamedValues ? getSourcePreview?.(streamedValues) : undefined} /></div>}
    </> : result ? <>
      {editsSelection ? <div className="simple-inline-ai-comparison">
        <section aria-label="原文">
          <h3>原文</h3>
          <div className="simple-inline-ai-result simple-inline-ai-original">
            <SuggestionPreview plain={request.text} replacement={originalPreview} source={getSourcePreview?.()} />
          </div>
        </section>
        <section>
          <h3>AI 建议</h3>
          <div className="simple-inline-ai-result" aria-label="AI 建议">
            <SuggestionPreview plain={values?.join("\n")} replacement={replacement} source={values ? getSourcePreview?.(values) : undefined} />
          </div>
        </section>
      </div> : <div className="simple-inline-ai-result" aria-label="AI 建议"><SuggestionPreview suggestion={suggestion ?? undefined} /></div>}
      {editsSelection && !canReplace && <p className="simple-inline-ai-message text-danger" role="status">这版建议无法对应原选区，请重试生成。</p>}
      <details className="simple-inline-ai-source">
        <summary>继续修改</summary>
        <form className="simple-inline-ai-followup" onSubmit={(event) => { event.preventDefault(); refine(); }}>
          <input aria-label="追加修改要求" placeholder="追加修改要求…" value={instruction} maxLength={1000} onChange={(event) => setInstruction(event.target.value)} />
          <Button type="submit" variant="ghost" aria-label="发送追加要求" disabled={!!unavailable || !instruction.trim()}><ArrowUp className="tiptap-button-icon" />发送</Button>
        </form>
      </details>
      <div className="simple-inline-ai-actions">
        <Button type="button" variant="ghost" disabled={!!unavailable} onClick={() => { if (last.current) void submit(last.current); }}><RotateCcw className="tiptap-button-icon" />重试</Button>
        <Button type="button" variant="ghost" onClick={close}>舍弃</Button>
        <Button ref={phaseFocus} type="button" variant="ghost" className="simple-inline-ai-primary" disabled={stale || (editsSelection && !canReplace)} onClick={apply}>
          <Check className="tiptap-button-icon" />{editsSelection ? "应用到选区" : "插入正文"}
        </Button>
      </div>
    </> : <form onSubmit={(event) => { event.preventDefault(); if (canSubmit) void submit(initial); }}>
      {request.mode !== "ask" && (text ? <details open={!prompt && text.length < 220} className="simple-inline-ai-source">
        <summary>{request.mode === "continue" ? "发送的上文" : "发送的选中文字"}</summary><p>{text}</p>
      </details> : request.mode === "continue" ? <p className="simple-inline-ai-meta">当前位置前没有可用于续写的正文。</p> : null)}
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
        {(!autoPolish || feedback) && <Button type="submit" variant="ghost" className="simple-inline-ai-primary" aria-label={primaryLabel} disabled={!canSubmit}>
          <ArrowUp className="tiptap-button-icon" />{primaryLabel}
        </Button>}
      </div>
    </form>}
    {message && <p className={cn("simple-inline-ai-message", { "font-medium text-danger": isErrorMessage })} role={isErrorMessage ? "alert" : "status"}>
      {message}
    </p>}
    </section>
  </>;
}

/** 建议预览共用写回前的格式白名单，不渲染模型提供的原始 HTML。 */
function SuggestionPreview({ suggestion, plain, replacement, source }: { suggestion?: ReturnType<typeof readInlineSuggestion>; plain?: string; replacement?: Fragment | null; source?: string }) {
  const preview = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = preview.current;
    const schema = replacement?.firstChild?.type.schema;
    if (!element || !replacement || !schema) return;
    // 原选区的字号、颜色和字形由编辑器自己的 DOM 序列化器输出。
    const content = DOMSerializer.fromSchema(schema).serializeFragment(replacement, { document: element.ownerDocument });
    for (const link of content.querySelectorAll("a[href]")) link.removeAttribute("href");
    for (const input of content.querySelectorAll("input")) input.disabled = true;
    element.replaceChildren(content);
  }, [replacement]);
  if (replacement) return <div ref={preview} className="simple-inline-ai-native" />;
  if (source !== undefined) return <p className="whitespace-pre-wrap font-mono">{source}</p>;
  return plain !== undefined ? <p>{plain}</p> : <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml>{suggestion?.markdown}</ReactMarkdown>;
}
