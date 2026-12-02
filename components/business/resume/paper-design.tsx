"use client";

import { createContext, useContext, useEffect, useEffectEvent, useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { cn } from "cn";
import { GripVertical } from "lucide-react";
import { clampLeftColumn, formatColumnRatio } from "@/features/resume/markdown/section-column";

/** 以原稿偏移标记章节、局部布局与独立双栏中的来源和落点。 */
export type PaperDrop = {
  kind: "section" | "subsection" | "row" | "row-item" | "header-lane" | "layout-group" | "column-item" | "column-section" | "column-lane" | "column-frame";
  group: number;
  side: "left" | "right";
  start?: number;
  after?: boolean;
  intoChapter?: boolean;
  header?: number;
  top?: boolean;
};

/** 纸面拖放使用当前原稿的字符偏移，原稿变化后旧手势失效。 */
export const PaperDesignContext = createContext<{
  markdown: string;
  onDrop: (source: PaperDrop, target: PaperDrop) => void;
} | undefined>(undefined);

/** 为落点写入命中测试所需的最小信息。 */
function dropAttributes(target: PaperDrop) {
  return {
    "data-paper-drop": target.kind,
    "data-drop-group": target.group,
    "data-drop-side": target.side,
    "data-drop-start": target.start,
    "data-drop-header": target.header,
    "data-drop-top": target.top || undefined,
  };
}

/** 双栏只接受可定位到已有栏位或明确正文边界的单项落点。 */
function isColumnItemTarget(kind: string | undefined) {
  return kind === "column-lane" || kind === "column-item" || kind === "column-section";
}

/** 固定来源和手势身份，只按动画帧更新拖影及落点。 */
type PaperDrag = {
  pointer: number;
  origin: HTMLElement;
  markdown: string;
  x: number;
  y: number;
  startX: number;
  startY: number;
  frame?: number;
  ghost?: HTMLElement;
  highlight?: HTMLElement;
  target?: PaperDrop;
  onPointerMove?: (event: globalThis.PointerEvent) => void;
  onPointerEnd?: (event: globalThis.PointerEvent) => void;
};

/** 分页手柄通过对应的原纸面按钮复用现有拖放规则。 */
const pagedDragStarts = new WeakMap<HTMLButtonElement, (event: globalThis.PointerEvent, handle: HTMLElement, origin: HTMLElement) => void>();

/** 从可见纸页捕获指针，使用原纸面按钮对应的原稿来源。 */
export function startPagedPaperDesignDrag(
  source: HTMLButtonElement, event: globalThis.PointerEvent, handle: HTMLElement, origin: HTMLElement,
) {
  pagedDragStarts.get(source)?.(event, handle, origin);
}

/** 用鼠标或触控拖放纸面块，键盘可通过把手换栏或移动子项。 */
export function PaperDragBlock({ item, label, children, className, style }: {
  item: PaperDrop;
  label: string;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const design = useContext(PaperDesignContext);
  const { markdown, onDrop } = design ?? {};
  const draggable = onDrop !== undefined;
  const dragRef = useRef<PaperDrag | null>(null);
  const handleRef = useRef<HTMLButtonElement>(null);

  /** 结束手势时清除临时视觉状态，取消时不会提交原稿。 */
  function finish() {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    if (drag.frame !== undefined) cancelAnimationFrame(drag.frame);
    if (drag.onPointerMove) document.removeEventListener("pointermove", drag.onPointerMove, true);
    if (drag.onPointerEnd) {
      document.removeEventListener("pointerup", drag.onPointerEnd, true);
      document.removeEventListener("pointercancel", drag.onPointerEnd, true);
    }
    drag.ghost?.remove();
    drag.highlight?.removeAttribute("data-drop-highlight");
    drag.origin.removeAttribute("data-paper-dragging");
    drag.origin.closest(".resume-paper")?.removeAttribute("data-paper-drag-kind");
    drag.origin.closest("[data-paper-header]")?.removeAttribute("data-header-dragging");
  }
  useEffect(() => finish, [markdown]);

  /** 按屏幕坐标寻找有效落点，分页时允许命中同一预览内的另一张纸。 */
  function updateDrag(drag: PaperDrag) {
    if (!drag.ghost) return;
    drag.ghost.style.transform = `translate3d(${drag.x + 12}px, ${drag.y + 12}px, 0)`;
    const paper = drag.origin.closest(".resume-paper");
    const stack = paper?.closest(".editor-paper-pages");
    const surface = stack ?? paper;
    const layoutGroup = item.kind === "layout-group";
    const fromDoubleColumn = item.kind === "column-item" || item.kind === "column-section";
    const hit = document.elementFromPoint(drag.x, drag.y);
    let target: HTMLElement | null | undefined = hit?.closest<HTMLElement>("[data-paper-drop]");
    while (target) {
      const kind = target.dataset.paperDrop;
      if (layoutGroup && kind && ["layout-group", "column-lane", "column-item", "column-section", "column-frame", "section"].includes(kind)
          && (kind !== "section" || target.dataset.dropStart !== undefined) && !drag.origin.contains(target)) break;
      if (item.kind === "row-item" && isColumnItemTarget(kind)) break;
      if (fromDoubleColumn && (kind === "column-frame" || (kind === "section" && target.dataset.dropStart !== undefined)
          || (item.kind === "column-item" && kind === "header-lane" && target.dataset.dropTop === "true"))) break;
      const match = kind === item.kind ||
        (item.kind === "subsection" && (kind === "section" || kind === "column-section")
          && target.dataset.dropStart !== undefined && !target.contains(drag.origin)) ||
        (item.kind === "row-item" && (kind === "row" || kind === "header-lane")) ||
        ((item.kind === "column-item" || item.kind === "column-section") && kind === "column-lane");
      if (match && (item.header !== undefined
        ? Number(target.dataset.dropHeader) === item.header
        : Number(target.dataset.dropGroup) === item.group && target.dataset.dropHeader === undefined)) break;
      target = target.parentElement?.closest<HTMLElement>("[data-paper-drop]");
    }
    // 页眉留白按纸张中线接收。通栏项横向拖过文字时，优先按左右半边换栏。
    const header = item.kind === "row-item" && item.header !== undefined ? drag.origin.closest("[data-paper-header]") : null;
    const bounds = paper?.getBoundingClientRect();
    const isOnPaper = stack ? !!hit?.closest(".editor-paper-sheet") && stack.contains(hit)
      : bounds && drag.x >= bounds.left && drag.x <= bounds.right && drag.y >= bounds.top && drag.y <= bounds.bottom;
    const deltaX = Math.abs(drag.x - drag.startX);
    const aimingAtSide = item.top && target?.dataset.dropTop === "true" && deltaX >= 12;
    if (header && bounds && isOnPaper && (!target || aimingAtSide)) {
      const side = drag.x < (bounds.left + bounds.right) / 2 ? "left" : "right";
      target = header.querySelector<HTMLElement>(
        `[data-drop-header="${item.header}"][data-drop-side="${side}"]:not([data-drop-top]):is([data-paper-drop="row"], [data-paper-drop="header-lane"])`,
      );
    }
    if ((layoutGroup || fromDoubleColumn) && isOnPaper && !target) {
      // 栏外普通正文没有把手时，通过源双栏的上下边缘接收拖出的内容。
      const frame = drag.origin.closest<HTMLElement>('[data-paper-drop="column-frame"]');
      const frameBounds = frame?.getBoundingClientRect();
      if (frameBounds && (drag.y < frameBounds.top || drag.y > frameBounds.bottom)) target = frame;
    }
    const side = target?.dataset.dropSide === "right" ? "right" : "left";
    // 放在栏内空白处时追加。整章落点则由章节自身的源码位置定位。
    const rowColumn = item.kind === "row-item" && (target?.dataset.paperDrop === "row" || target?.dataset.paperDrop === "header-lane");
    const top = target?.dataset.dropTop === "true";
    const intoChapter = item.kind === "subsection" &&
      (target?.dataset.paperDrop === "section" || target?.dataset.paperDrop === "column-section");
    const start = rowColumn || target?.dataset.dropStart === undefined ? undefined : Number(target.dataset.dropStart);
    // 页眉或旧左右布局的同名物理栏与独立双栏仍是不同的区域。
    const intoDoubleColumn = item.kind === "row-item" && isColumnItemTarget(target?.dataset.paperDrop);
    const outOfDoubleColumn = fromDoubleColumn && ["column-frame", "section", "header-lane"].includes(target?.dataset.paperDrop ?? "");
    const sameColumn = start === undefined && side === item.side && top === !!item.top;
    // 同栏空白也可追加，已在末尾的项目则不显示落点。
    const canAppend = (rowColumn || target?.dataset.paperDrop === "column-lane") &&
      !!drag.origin.nextElementSibling?.matches(`[data-paper-drop="${item.kind}"]`);
    if (!target || !surface?.contains(target) || start === item.start
        || (!layoutGroup && !intoDoubleColumn && !outOfDoubleColumn && sameColumn && !canAppend)) {
      target = undefined;
    }
    if (drag.highlight !== target) drag.highlight?.removeAttribute("data-drop-highlight");
    drag.highlight = target ?? undefined;
    drag.target = undefined;
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const after = start !== undefined && drag.y > rect.top + rect.height / 2;
    target.setAttribute("data-drop-highlight", item.kind === "row" || intoChapter || start === undefined ? "column" : after ? "after" : "before");
    drag.target = {
      ...item, side, start, after, intoChapter, top,
      ...((layoutGroup || intoDoubleColumn || outOfDoubleColumn) && { kind: target.dataset.paperDrop as PaperDrop["kind"], group: Number(target.dataset.dropGroup) }),
    };
  }

  /** 鼠标离开来源块或指针捕获不可用时仍跟随文档级指针事件。 */
  function movePointer(pointer: number, x: number, y: number) {
    const drag = dragRef.current;
    if (!drag || drag.pointer !== pointer) return;
    drag.x = x;
    drag.y = y;
    if (!drag.ghost) {
      if (Math.hypot(drag.x - drag.startX, drag.y - drag.startY) < 5) return;
      const ghost = document.createElement("div");
      const caption = document.createElement("span");
      caption.textContent = label;
      ghost.className = "resume-design-ghost";
      ghost.setAttribute("aria-hidden", "true");
      ghost.append(caption);
      document.body.append(ghost);
      drag.ghost = ghost;
      drag.origin.setAttribute("data-paper-dragging", "");
      const paper = drag.origin.closest(".resume-paper");
      paper?.setAttribute("data-paper-drag-kind", item.kind);
      drag.origin.closest("[data-paper-header]")?.toggleAttribute("data-header-dragging", item.header !== undefined);
      updateDrag(drag);
    }
    if (drag.frame === undefined) drag.frame = requestAnimationFrame(() => {
      drag.frame = undefined;
      updateDrag(drag);
    });
  }

  /** 指针离开来源块后仍提交准确落点，取消手势不会修改原稿。 */
  function endPointer(pointer: number, x: number, y: number, cancelled: boolean) {
    const drag = dragRef.current;
    if (!drag || drag.pointer !== pointer) return;
    if (!cancelled && drag.markdown === markdown) {
      drag.x = x;
      drag.y = y;
      updateDrag(drag);
    }
    const target = !cancelled && drag.markdown === markdown ? drag.target : undefined;
    finish();
    if (target) onDrop?.(item, target);
  }

  /** 拖动阈值避免点击误触，复制简短内容作为纸面拖影。 */
  function move(event: PointerEvent<HTMLElement>) {
    movePointer(event.pointerId, event.clientX, event.clientY);
  }

  /** 快速松手也以最终坐标确定落点。 */
  function end(event: PointerEvent<HTMLElement>) {
    endPointer(event.pointerId, event.clientX, event.clientY, event.type !== "pointerup");
  }

  /** 三级子项按纸面阅读顺序移动，重排后把焦点交还给移动的把手。 */
  function moveSubsectionByKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    const origin = event.currentTarget.parentElement;
    const paper = origin?.closest(".resume-paper");
    if (!paper) return;
    const selector = `[data-paper-drop="subsection"][data-drop-group="${item.group}"]`;
    const peers = Array.from(paper.querySelectorAll<HTMLElement>(selector));
    const index = origin ? peers.indexOf(origin) : -1;
    const after = event.key === "ArrowDown";
    const nextIndex = index + (after ? 1 : -1);
    const target = peers[nextIndex];
    if (index < 0 || !target || target.dataset.dropStart === undefined) return;
    event.preventDefault();
    onDrop?.(item, {
      ...item,
      side: target.dataset.dropSide === "right" ? "right" : "left",
      start: Number(target.dataset.dropStart),
      after,
    });
    requestAnimationFrame(() => {
      paper.querySelectorAll(selector)[nextIndex]
        ?.querySelector<HTMLButtonElement>(":scope > .resume-design-handle")?.focus();
    });
  }

  /** 键盘移动单项后按目标区域和把手名称恢复焦点。 */
  function switchColumn(button: HTMLButtonElement, side = item.side === "left" ? "right" as const : "left" as const, top = false) {
    const paper = button.closest(".resume-paper");
    const name = button.getAttribute("aria-label");
    onDrop?.(item, { ...item, side, start: undefined, top });
    if ((item.kind !== "row-item" && item.kind !== "column-item" && item.kind !== "column-section") || !paper) return;
    const scope = item.header === undefined ? `[data-drop-group="${item.group}"]` : `[data-drop-header="${item.header}"]`;
    const lane = top ? '[data-drop-top="true"]' : `[data-drop-side="${side}"]:not([data-drop-top])`;
    requestAnimationFrame(() => {
      const handles = Array.from(paper.querySelectorAll<HTMLButtonElement>(`[data-paper-drop="${item.kind}"]${scope}${lane} > .resume-design-handle`));
      handles.findLast((handle) => handle.getAttribute("aria-label") === name)?.focus();
    });
  }

  /** 从六点把手或鼠标按住页眉正文时，捕获当前指针进入同一套拖放。 */
  function startDrag(event: globalThis.PointerEvent, handle: HTMLElement, origin: HTMLElement | null) {
    if (event.button !== 0 || !origin || markdown === undefined || dragRef.current) return;
    const drag: PaperDrag = {
      pointer: event.pointerId, origin, markdown,
      x: event.clientX, y: event.clientY,
      startX: event.clientX, startY: event.clientY,
    };
    dragRef.current = drag;
    // 某些浏览器的富文本选择可能拒绝捕获；文档级监听仍保证纸面可放置。
    drag.onPointerMove = (pointerEvent) => movePointer(pointerEvent.pointerId, pointerEvent.clientX, pointerEvent.clientY);
    drag.onPointerEnd = (pointerEvent) => endPointer(pointerEvent.pointerId, pointerEvent.clientX, pointerEvent.clientY, pointerEvent.type !== "pointerup");
    document.addEventListener("pointermove", drag.onPointerMove, true);
    document.addEventListener("pointerup", drag.onPointerEnd, true);
    document.addEventListener("pointercancel", drag.onPointerEnd, true);
    try {
      handle.setPointerCapture(event.pointerId);
    } catch {
      // 文档级监听是捕获失败时的兼容路径。
    }
  }

  /** 将分页手柄转接到正常的指针会话，原稿更新后使用最新的落点规则。 */
  const startPagedDrag = useEffectEvent(startDrag);
  useLayoutEffect(() => {
    const handle = handleRef.current;
    if (!handle) return;
    pagedDragStarts.set(handle, startPagedDrag);
    return () => { pagedDragStarts.delete(handle); };
  }, [draggable]);

  if (!onDrop) return item.kind === "row" || className ? <div className={className} style={style}>{children}</div> : children;
  const layoutGroup = item.kind === "layout-group";
  const subsection = item.kind === "subsection";
  const headerItem = item.kind === "row-item" && item.header !== undefined;
  return (
    <div
      className={cn("resume-design-block", className)}
      style={style}
      {...dropAttributes(item)}
      {...(headerItem ? {
        onPointerDownCapture: (event: PointerEvent<HTMLDivElement>) => {
          // 自由布局使用独立的移动手柄，正文按下只交给自由布局提层。
          if (event.currentTarget.closest("[data-free-section-editing]")) return;
          if (event.pointerType !== "mouse" || event.button !== 0 || event.ctrlKey || !(event.target instanceof Element) ||
              event.target.closest("button, a, input, textarea, select")) return;
          event.preventDefault();
          startDrag(event.nativeEvent, event.currentTarget, event.currentTarget);
        },
        onPointerMove: move,
        onPointerUp: end,
        onPointerCancel: end,
      } : {})}
    >
      {children}
      <button
        ref={handleRef}
        type="button"
        className="resume-design-handle"
        data-export-ignore
        aria-label={`拖动${label}`}
        title={layoutGroup ? "拖动整组左右布局" : subsection ? `${label} · 拖到条目旁或其他章节，按 ↑/↓ 排序` : headerItem ? `${label} · ←/→ 放进左/右栏，↑ 返回顶部` : `${label} · 拖动或按 Enter 换栏`}
        aria-keyshortcuts={layoutGroup ? undefined : subsection ? "ArrowUp ArrowDown" : headerItem ? "ArrowLeft ArrowRight ArrowUp Enter" : "Enter"}
        onPointerDown={(event) => startDrag(event.nativeEvent, event.currentTarget, event.currentTarget.parentElement)}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
        onKeyDown={(event) => {
          if (event.key === "Escape" && dragRef.current) {
            event.preventDefault();
            event.stopPropagation();
            finish();
          } else if (subsection && !dragRef.current) {
            moveSubsectionByKey(event);
          } else if (headerItem && !dragRef.current) {
            const { key } = event;
            if ((key === "ArrowUp" && !item.top) || key === "ArrowLeft" || key === "ArrowRight") {
              event.preventDefault();
              switchColumn(event.currentTarget, key === "ArrowRight" ? "right" : "left", key === "ArrowUp");
            }
          }
        }}
        onClick={(event) => {
          if (!layoutGroup && !subsection && event.detail === 0) switchColumn(event.currentTarget, item.top ? "left" : undefined);
        }}
      >
        <GripVertical size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

/** 独立双栏始终保留左右栏节点；只有可编辑纸面提供栏框落点。 */
export function PaperColumnLane({ group, side, chapters, children }: {
  group: number;
  side: "left" | "right";
  chapters: boolean;
  children: ReactNode;
}) {
  const design = useContext(PaperDesignContext);
  return <div data-column={side} data-resume-column={chapters ? (side === "left" ? "main" : "sidebar") : undefined}
    {...(design && dropAttributes({ kind: "column-lane", group, side }))}>{children}</div>;
}

/** 页眉的顶部和临时左右栏只提供落点，将内容拖入后写入正文。 */
export function PaperHeaderLane({ header, side = "left", top = false, virtual = false, children }: {
  header: number;
  side?: "left" | "right";
  top?: boolean;
  virtual?: boolean;
  children?: ReactNode;
}) {
  return (
    <div {...dropAttributes({ kind: "header-lane", group: header, header, side, top })} data-header-lane-virtual={virtual || undefined}>
      {children}
      {(virtual || (top && !children)) && <span data-export-ignore>{top ? "移回顶部" : side === "left" ? "左栏" : "右栏"}</span>}
    </div>
  );
}

/** 标记整列的空白落点，单栏时只在拖动期间显示右侧目标区域。 */
export function PaperDropColumn({ group, side, virtual = false, children }: {
  group: number;
  side: "left" | "right";
  virtual?: boolean;
  children?: ReactNode;
}) {
  const design = useContext(PaperDesignContext);
  if (virtual && !design) return null;
  return (
    <div
      data-resume-column={virtual ? undefined : side === "left" ? "main" : "sidebar"}
      data-paper-drop-virtual={virtual || undefined}
      data-export-ignore={virtual || undefined}
      {...(design && dropAttributes({ kind: "section", group, side }))}
    >
      {children}
    </div>
  );
}

/** 纸面栏宽换算扣除网格间距，适配预览缩放。 */
export function measurePaperColumns(columns: HTMLElement) {
  const gap = Number.parseFloat(getComputedStyle(columns).columnGap) || 0;
  const layoutWidth = columns.offsetWidth;
  return layoutWidth > 0 ? columns.getBoundingClientRect().width * (1 - gap / layoutWidth) : 0;
}

/** 将分页副本提交的比例交给连续纸面的原有保存回调。 */
export const pagedColumnResizeEvent = "moge:paged-column-resize";

/** 纸面和可视化正文共用调宽控件；编辑区可直接提供当前两栏的实际屏幕宽度。 */
export function PaperColumnResizer({ left, onChange, label = "双栏比例", className = "resume-column-resizer", measureWidth }: {
  left: number;
  onChange: (left: number) => void;
  label?: string;
  className?: string;
  measureWidth?: () => number;
}) {
  const element = useRef<HTMLDivElement>(null);
  const savePagedRatio = useEffectEvent((ratio: number) => onChange(clampLeftColumn(ratio)));
  useLayoutEffect(() => {
    const handle = element.current;
    /** 仅在原纸面控件仍挂载时接收分页提交。 */
    const save = (event: Event) => savePagedRatio((event as CustomEvent<number>).detail);
    handle?.addEventListener(pagedColumnResizeEvent, save);
    return () => handle?.removeEventListener(pagedColumnResizeEvent, save);
  }, []);
  const gesture = useRef<{ pointer: number; x: number; width: number; left: number } | null>(null);
  /** 以起始宽度换算位移，避免重排后分隔条位置反馈到下一次计算。 */
  function resize(event: PointerEvent<HTMLDivElement>) {
    const start = gesture.current;
    if (start?.pointer === event.pointerId)
      onChange(clampLeftColumn(start.left + (event.clientX - start.x) * 100 / start.width));
  }
  return (
    <div
      ref={element}
      className={cn("paper-resize-handle paper-column-handle", className)}
      data-export-ignore
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={20}
      aria-valuemax={80}
      aria-valuenow={left}
      aria-valuetext={formatColumnRatio(left)}
      tabIndex={0}
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        const handle = event.currentTarget;
        const columns = handle.parentElement;
        if (!columns) return;
        // 手柄宽度与栏缝无关，拖动换算使用真实栏缝和缩放后的列宽总和。
        const width = measureWidth?.() ?? measurePaperColumns(columns);
        if (width <= 0) return;
        handle.setPointerCapture(event.pointerId);
        gesture.current = { pointer: event.pointerId, x: event.clientX, width, left };
      }}
      onPointerMove={resize}
      onPointerUp={(event) => { resize(event); gesture.current = null; }}
      onPointerCancel={() => { gesture.current = null; }}
      onLostPointerCapture={() => { gesture.current = null; }}
      onKeyDown={(event) => {
        const next = { ArrowLeft: left - 1, ArrowRight: left + 1, Home: 20, End: 80 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        onChange(clampLeftColumn(next));
      }}
    />
  );
}
