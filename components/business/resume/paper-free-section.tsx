"use client";

import { createContext, useContext, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Move, Pin, PinOff, RotateCcw } from "lucide-react";
import { boundSectionPosition, boundSectionWidth, changeSectionBoxSize, type SectionBoxSize, type SectionPosition } from "@/features/resume/rendering/section-position";
import { clearFreeSectionResize, drawFreeSectionResize, measureDraggingSection } from "./paper-free-section-feedback";
import { syncTimelineCurve } from "@/features/resume/rendering/curve-timeline";

/** 纸面使用当前原稿定位章节，通过工作区保存或清除章节位置和宽高。 */
export const PaperFreeSectionContext = createContext<{
  keys: Map<number, string>;
  positions?: Record<string, SectionPosition>;
  onChange?: (key: string, position: SectionPosition | null) => void;
} | null>(null);

/** 右侧、下侧和右下角分别控制宽度、高度或两者。 */
const resizeEdges = [
  { edge: "right", label: "框宽", width: true, height: false },
  { edge: "bottom", label: "框高", width: false, height: true },
  { edge: "corner", label: "宽高", width: true, height: true },
] as const;

/** 定义一个调尺寸把手支持的方向。 */
type ResizeEdge = (typeof resizeEdges)[number];

/** 按原稿偏移找到自由布局块，章节和左右页眉共用移动、调尺寸及固定操作。 */
export function PaperFreeSection({ start, title, children }: {
  start: number;
  title: string;
  children: ReactNode;
}) {
  const context = useContext(PaperFreeSectionContext);
  const key = context?.keys.get(start);
  const position = key === undefined ? undefined : context?.positions?.[key];
  const placed = position?.x !== undefined;
  const locked = placed && position.locked === true;
  const onChange = context?.onChange;
  const section = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    pointer: number;
    paper: HTMLElement;
    paperWidth: number;
    x: number;
    y: number;
    rightGap: number;
    offsetY: number;
    originX: number;
    originY: number;
    moved: boolean;
    width?: number;
  } | null>(null);
  const resize = useRef<{
    pointer: number;
    paper: HTMLElement;
    paperWidth: number;
    edge: ResizeEdge;
    startX: number;
    startY: number;
    startWidth: number;
    startHeight: number;
    maxWidth: number;
    handle: HTMLButtonElement;
    frame: number;
  } | null>(null);

  /** 读取纸面和章节在当前缩放、滚动位置上的实际坐标。 */
  function geometry() {
    const node = section.current;
    const paper = node?.closest<HTMLElement>(".resume-paper");
    if (!node || !paper?.offsetWidth) return;
    const bounds = paper.getBoundingClientRect();
    const scale = bounds.width / paper.offsetWidth;
    const rect = node.getBoundingClientRect();
    return { paper, bounds, scale, width: paper.offsetWidth, rect };
  }

  /** 记录抓取点离右边缘的距离，章节收为内容宽度时手柄仍跟手。 */
  function startDrag(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || !event.isPrimary || resize.current || locked) return;
    const current = geometry();
    if (!current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointer: event.pointerId,
      paper: current.paper,
      paperWidth: current.width,
      x: event.clientX,
      y: event.clientY,
      rightGap: (current.rect.right - event.clientX) / current.scale,
      offsetY: (event.clientY - current.rect.top) / current.scale,
      originX: (current.rect.left - current.bounds.left) / current.scale,
      originY: (current.rect.top - current.bounds.top) / current.scale,
      moved: false,
    };
  }

  /** 按未缩放的纸面坐标计算落点及剩余行宽，滚动后也使用当前可见边界。 */
  function readDrag(event: PointerEvent<HTMLButtonElement>) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId || active.width === undefined) return;
    const { paper, paperWidth: width } = active;
    const bounds = paper.getBoundingClientRect();
    const scale = bounds.width / width;
    if (!scale) return;
    const next = boundSectionPosition(
      Math.min(width, (event.clientX - bounds.left) / scale + active.rightGap) - active.width,
      Math.min(bounds.height / scale - 1, (event.clientY - bounds.top) / scale - active.offsetY),
      width,
    );
    const left = next.x * width;
    return { next, x: left - active.originX, y: next.y - active.originY };
  }

  /** 拖动时预览当前落点的宽度和位置，松手时才将坐标写入简历。 */
  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const active = drag.current;
    const node = section.current;
    if (!active || !node || (!active.moved && Math.hypot(event.clientX - active.x, event.clientY - active.y) < 3)) return;
    active.width ??= measureDraggingSection(node, active.paperWidth).width;
    const next = readDrag(event);
    if (!next) return;
    active.moved = true;
    node.style.translate = `${next.x}px ${next.y}px`;
    if (placed && position.timelineStop) syncTimelineCurve(active.paper);
  }

  /** 去掉拖动过程的样式，保存后由纸面按最终坐标定位。 */
  function clearDrag() {
    const paper = drag.current?.paper;
    drag.current = null;
    section.current?.removeAttribute("data-section-dragging");
    section.current?.style.removeProperty("translate");
    section.current?.style.removeProperty("--resume-free-section-drag-max-width");
    if (paper && placed && position.timelineStop) syncTimelineCurve(paper);
  }

  /** 只在纸张内松手时保存位置；纸外与取消手势都恢复原位。 */
  function endDrag(event: PointerEvent<HTMLButtonElement>) {
    if (drag.current?.pointer !== event.pointerId) return;
    const targetPaper = event.type === "pointerup"
      ? document.elementFromPoint(event.clientX, event.clientY)?.closest(".resume-paper") : undefined;
    const next = !locked && drag.current.moved && targetPaper && targetPaper === section.current?.closest(".resume-paper")
      ? readDrag(event) : undefined;
    clearDrag();
    if (next && key !== undefined) onChange?.(key, { ...position, ...next.next });
  }

  /** 方向键微调，Shift 加大步长，Delete 将章节放回自动排版。 */
  function moveByKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (key === undefined || locked) return;
    if (event.key === "Escape" && drag.current) {
      clearDrag();
      event.preventDefault();
      return;
    }
    if (event.key === "Delete" && position) {
      onChange?.(key, null);
      event.preventDefault();
      return;
    }
    const step = event.shiftKey ? 24 : 4;
    const x = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
    const y = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
    if (!x && !y) return;
    const current = geometry();
    if (!current) return;
    event.preventDefault();
    const next = boundSectionPosition(
      (current.rect.left - current.bounds.left) / current.scale + x,
      Math.min(current.bounds.height / current.scale - 1, (current.rect.top - current.bounds.top) / current.scale + y),
      current.width,
    );
    onChange?.(key, { ...position, ...next });
  }

  /** 读取原栏或当前自由落点允许使用的最大宽度，减去栏内边距。 */
  function availableWidth(current: NonNullable<ReturnType<typeof geometry>>) {
    if (position?.x !== undefined) {
      return current.width - (current.rect.left - current.bounds.left) / current.scale;
    }
    const parent = section.current?.parentElement;
    if (!parent) return current.width;
    const style = getComputedStyle(parent);
    return parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  }

  /** 记录纸面内的抓取点和尺寸，拖动时根据缩放比例换算成纸面像素。 */
  function startResize(event: PointerEvent<HTMLButtonElement>, edge: ResizeEdge) {
    if (event.button !== 0 || !event.isPrimary || drag.current || locked) return;
    const current = geometry();
    if (!current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    resize.current = {
      pointer: event.pointerId,
      paper: current.paper,
      paperWidth: current.width,
      edge,
      startX: (event.clientX - current.bounds.left) / current.scale,
      startY: (event.clientY - current.bounds.top) / current.scale,
      startWidth: current.rect.width / current.scale,
      startHeight: current.rect.height / current.scale,
      maxWidth: availableWidth(current),
      handle: event.currentTarget,
      frame: 0,
    };
  }

  /** 计算把手控制方向的尺寸，内容高度由 CSS 保底。 */
  function readResize(event: PointerEvent<HTMLButtonElement>) {
    const active = resize.current;
    if (active?.pointer !== event.pointerId) return;
    const bounds = active.paper.getBoundingClientRect();
    const scale = bounds.width / active.paperWidth;
    if (!scale) return;
    const dx = (event.clientX - bounds.left) / scale - active.startX;
    const dy = (event.clientY - bounds.top) / scale - active.startY;
    const next: SectionBoxSize = {};
    if (active.edge.width && Math.abs(dx) >= 1) next.widthPx = boundSectionWidth(active.startWidth + dx, active.maxWidth);
    if (active.edge.height && Math.abs(dy) >= 1) next.height = Math.max(0, Math.round(active.startHeight + dy));
    return next;
  }

  /** 每帧只更新玻璃框和当前把手，正文只在松手时重新排版。 */
  function previewResize(event: PointerEvent<HTMLButtonElement>) {
    const node = section.current;
    const active = resize.current;
    if (!node || active?.pointer !== event.pointerId) return;
    cancelAnimationFrame(active.frame);
    active.frame = requestAnimationFrame(() => {
      const next = readResize(event);
      if (next) drawFreeSectionResize(node, active.handle, active.startWidth, active.startHeight, next);
    });
  }

  /** 撤去玻璃框的预览变换，取消手势时回到已保存的尺寸。 */
  function clearResize() {
    const active = resize.current;
    if (!active) return;
    cancelAnimationFrame(active.frame);
    if (section.current) clearFreeSectionResize(section.current, active.handle);
    resize.current = null;
  }

  /** 仅更新本次调整的宽高，章节可在原来的自动排版中单独设置尺寸。 */
  function saveSize(patch: SectionBoxSize) {
    if (key === undefined) return;
    const next = changeSectionBoxSize(position, patch);
    if (next !== undefined) onChange?.(key, next);
  }

  /** 正常松手时保存最终尺寸，其他结束事件只清除临时样式。 */
  function endResize(event: PointerEvent<HTMLButtonElement>) {
    if (resize.current?.pointer !== event.pointerId) return;
    const next = event.type === "pointerup" ? readResize(event) : undefined;
    clearResize();
    if (next) saveSize(next);
  }

  /** 方向键调整把手支持的维度，Home 恢复自动尺寸，Esc 取消手势。 */
  function resizeByKey(event: KeyboardEvent<HTMLButtonElement>, edge: ResizeEdge) {
    if (event.key === "Escape" && resize.current) {
      event.preventDefault();
      clearResize();
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      saveSize({ ...(edge.width && { widthPx: undefined }), ...(edge.height && { height: undefined }) });
      return;
    }
    const current = geometry();
    if (!current) return;
    const step = event.shiftKey ? 24 : 4;
    if (edge.width && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      const width = current.rect.width / current.scale + (event.key === "ArrowLeft" ? -step : step);
      saveSize({ widthPx: boundSectionWidth(width, availableWidth(current)) });
    }
    if (edge.height && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      const height = Math.round(current.rect.height / current.scale) + (event.key === "ArrowUp" ? -step : step);
      saveSize({ height: Math.max(0, height) });
    }
  }

  if (key === undefined || (!position && !onChange)) return children;
  return (
    <div key={key} ref={section} className="resume-free-section"
      data-free-section-key={onChange ? key : undefined}
      data-free-section-editor-wrapper={onChange && !position ? "" : undefined}
      data-section-position={placed ? "" : undefined}
      data-avoid-overlap={placed && position.avoidOverlap && !position.locked ? "" : undefined}
      data-timeline-stop={placed && position.timelineStop ? "" : undefined}
      data-section-x={position?.x} data-section-y={position?.y}
      style={{
        "--resume-free-section-width": position?.widthPx === undefined ? undefined : `${position.widthPx}px`,
        "--resume-free-section-height": position?.height === undefined ? undefined : `${position.height}px`,
      } as CSSProperties}>
      {onChange && <span className="resume-free-section-glass" data-export-ignore aria-hidden="true" />}
      {children}
      {onChange && (
        <>
          <div className="resume-free-section-tools" data-export-ignore>
            <button type="button" data-free-action="move" aria-label={`自由移动${title}`} title={`自由移动${title}`} disabled={locked}
              aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Delete"
              onKeyDown={moveByKey} onPointerDown={startDrag} onPointerMove={moveDrag}
              onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}>
              <Move size={14} aria-hidden="true" />
            </button>
            {placed && (
              <button type="button" data-free-action="pin" aria-label={`${locked ? "解锁" : "固定"}${title}`}
                title={locked ? "解除固定" : "固定位置和尺寸"} aria-pressed={locked}
                onClick={() => {
                  // 固定时保存当前避让后的纵坐标，重新打开仍落在用户看到的位置。
                  const current = position.avoidOverlap && !locked ? geometry() : undefined;
                  const y = current ? Math.max(0, (current.rect.top - current.bounds.top) / current.scale) : position.y;
                  onChange(key, { ...position, y, locked: locked ? undefined : true });
                }}>
                {locked ? <PinOff size={13} aria-hidden="true" /> : <Pin size={13} aria-hidden="true" />}
              </button>
            )}
            {position && (
              <button type="button" data-free-action="reset" aria-label={`恢复${title}自动排版`} title={`恢复${title}自动排版`}
                disabled={locked}
                onClick={() => onChange(key, null)}>
                <RotateCcw size={13} aria-hidden="true" />
              </button>
            )}
          </div>
          {resizeEdges.map((edge) => (
            <button key={edge.edge} type="button" className="paper-resize-handle resume-free-section-resize-handle"
              data-edge={edge.edge} data-export-ignore aria-label={`调整${title}${edge.label}`} title={`拖动调整${edge.label}`} disabled={locked}
              aria-keyshortcuts={`${edge.width ? "ArrowLeft ArrowRight " : ""}${edge.height ? "ArrowUp ArrowDown " : ""}Home`}
              onKeyDown={(event) => resizeByKey(event, edge)} onPointerDown={(event) => startResize(event, edge)}
              onPointerMove={previewResize} onPointerUp={endResize} onPointerCancel={endResize} onLostPointerCapture={endResize} />
          ))}
        </>
      )}
    </div>
  );
}
