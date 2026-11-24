"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ArrowRight,
  GripVertical,
  ListTree,
  Plus,
} from "lucide-react";
import {
  canMoveSection,
  getSectionTagTitle,
  type ResumeSection,
} from "@/features/resume/model/resume-sections";

interface Drag {
  from: number;
  to: number;
  pointer: number;
  originX: number;
  originY: number;
  x: number;
  y: number;
  active: boolean;
}

/** 显示正文和双栏的章节导航，排序结果返回移动后的实际导航索引。 */
export function EditorSections({
  sections,
  current,
  onSelect,
  onMove,
  onAdd,
}: {
  sections: ResumeSection[];
  current: number;
  onSelect: (index: number) => void;
  onMove: (from: number, to: number) => number | null;
  onAdd: () => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const pending = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [announcement, setAnnouncement] = useState("");

  function resetDrag() {
    pending.current = null;
    setDrag(null);
  }

  function targetAt(x: number, from: number) {
    let target = from;
    let nearest = Infinity;
    buttons.current.forEach((button, index) => {
      if (!button || (index !== from && !canMoveSection(sections, from, index)))
        return;
      const rect = button.getBoundingClientRect();
      const distance = Math.abs(x - (rect.left + rect.width / 2));
      if (distance < nearest) {
        target = index;
        nearest = distance;
      }
    });
    return target;
  }

  /** 在可排序的同一正文容器内寻找相邻章节，跳过导航中插入的其他栏位。 */
  function adjacentSection(from: number, direction: -1 | 1) {
    for (let to = from + direction; to >= 0 && to < sections.length; to += direction) {
      if (canMoveSection(sections, from, to)) return to;
    }
    return -1;
  }

  function startDrag(event: PointerEvent<HTMLButtonElement>, index: number) {
    if (
      event.button !== 0 ||
      !(event.target as Element).closest("[data-section-grip]")
    )
      return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    pending.current = {
      from: index,
      to: index,
      pointer: event.pointerId,
      originX: event.clientX,
      originY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      active: false,
    };
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const next = pending.current;
    if (!next || next.pointer !== event.pointerId) return;
    next.x = event.clientX;
    next.y = event.clientY;
    if (!next.active) {
      if (Math.hypot(next.x - next.originX, next.y - next.originY) < 6) return;
      next.active = true;
      setAnnouncement(
        "正在移动“" + sections[next.from].title + "”，按 Escape 取消",
      );
    }
    next.to = targetAt(next.x, next.from);
    setDrag({ ...next });
  }

  /** 移动成功后把键盘焦点跟到该章节，顶层章节携带双栏时索引会改变。 */
  function move(from: number, to: number) {
    if (!canMoveSection(sections, from, to)) return;
    const index = onMove(from, to);
    if (index === null) return;
    setAnnouncement("已移动“" + sections[from].title + "”");
    requestAnimationFrame(() => {
      buttons.current[index]?.focus({ preventScroll: true });
      buttons.current[index]?.scrollIntoView({
        block: "nearest",
        inline: "nearest",
      });
    });
  }

  function finishDrag(event: PointerEvent<HTMLButtonElement>) {
    const next = pending.current;
    if (!next || next.pointer !== event.pointerId) return;
    if (next.active) {
      // Prevent the pointer-up click from jumping back to the old index.
      suppressClick.current = true;
      setTimeout(() => {
        suppressClick.current = false;
      }, 0);
      if (next.to !== next.from) move(next.from, next.to);
      else setAnnouncement("章节顺序未改变");
    }
    resetDrag();
  }

  useEffect(() => {
    if (!drag) return;
    let frame = 0;
    function scroll() {
      const next = pending.current;
      const container = list.current;
      if (!next?.active || !container) return;
      const rect = container.getBoundingClientRect();
      const delta =
        next.x < rect.left + 32 ? -8 : next.x > rect.right - 32 ? 8 : 0;
      if (delta) {
        const before = container.scrollLeft;
        container.scrollLeft += delta;
        if (before !== container.scrollLeft) {
          next.to = targetAt(next.x, next.from);
          setDrag({ ...next });
        }
      }
      frame = requestAnimationFrame(scroll);
    }
    function cancel(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      resetDrag();
      setAnnouncement("已取消移动，章节顺序未改变");
    }
    frame = requestAnimationFrame(scroll);
    window.addEventListener("keydown", cancel);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", cancel);
    };
    // Only start/stop the loop when the gesture starts/ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!drag]);

  useEffect(() => {
    resetDrag();
    buttons.current.length = sections.length;
  }, [sections]);

  useEffect(() => {
    if (!pending.current)
      buttons.current[current]?.scrollIntoView({
        block: "nearest",
        inline: "nearest",
      });
  }, [current]);

  return (
    <nav className="editor-outline" aria-label="简历章节导航">
      <span
        className="editor-outline-heading"
        title={"章节 · 共 " + sections.length + " 个，可拖动把手调整顺序"}
      >
        <ListTree size={14} aria-hidden="true" />
        <span className="sr-only">章节 · 共 {sections.length} 个</span>
      </span>
      <div className="editor-outline-list" ref={list}>
        {sections.map((section, index) => {
          const movable = sections.some((_, to) =>
            canMoveSection(sections, index, to),
          );
          return (
            <button
              type="button"
              key={section.start}
              ref={(element) => {
                buttons.current[index] = element;
              }}
              className="editor-section-chip"
              aria-current={index === current ? "location" : undefined}
              aria-label={section.title}
              aria-describedby={
                section.level === 2 ? "section-sort-hint" : undefined
              }
              data-section-index={index}
              data-dragging={drag?.from === index || undefined}
              data-drop-position={
                drag && drag.from !== drag.to && drag.to === index
                  ? drag.to < drag.from
                    ? "before"
                    : "after"
                  : undefined
              }
              title={section.title}
              onClick={() => {
                if (suppressClick.current) return;
                onSelect(index);
              }}
              onPointerDown={
                movable ? (event) => startDrag(event, index) : undefined
              }
              onPointerMove={moveDrag}
              onPointerUp={finishDrag}
              onPointerCancel={resetDrag}
              onLostPointerCapture={resetDrag}
              onKeyDown={(event) => {
                if (
                  event.altKey &&
                  ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(
                    event.key,
                  )
                ) {
                  event.preventDefault();
                  move(index, adjacentSection(index, ["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 1));
                }
              }}
            >
              {movable && (
                <span
                  className="editor-section-grip"
                  data-section-grip
                  aria-hidden="true"
                >
                  <GripVertical size={12} />
                </span>
              )}
              <span className="editor-section-title">
                {getSectionTagTitle(section.title)}
              </span>
            </button>
          );
        })}
        {!sections.length && (
          <span className="editor-outline-empty">从添加第一个章节开始</span>
        )}
      </div>
      <div
        className="editor-outline-actions"
        role="group"
        aria-label="章节操作"
      >
        <button
          type="button"
          aria-label="上移当前章节"
          title="上移当前章节 · Alt + ←"
          disabled={adjacentSection(current, -1) === -1}
          onClick={() => move(current, adjacentSection(current, -1))}
        >
          <ArrowLeft size={14} />
        </button>
        <button
          type="button"
          aria-label="下移当前章节"
          title="下移当前章节 · Alt + →"
          disabled={adjacentSection(current, 1) === -1}
          onClick={() => move(current, adjacentSection(current, 1))}
        >
          <ArrowRight size={14} />
        </button>
        <button
          type="button"
          className="editor-add-section"
          aria-label="添加章节"
          title="添加章节"
          onClick={onAdd}
        >
          <Plus size={16} />
        </button>
      </div>
      <p id="section-sort-hint" className="sr-only">
        拖动把手调整顺序，也可用右侧箭头或 Alt + ← / →
      </p>
      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>
      {/* 导航拖影使用视口坐标，挂在页面顶层以避开编辑面板的裁切和粘性工具栏。 */}
      {drag && createPortal(
        <div
          className="editor-section-drag-preview"
          style={{ left: drag.x + 12, top: drag.y + 14 }}
          aria-hidden="true"
        >
          <GripVertical size={12} />
          {getSectionTagTitle(sections[drag.from]?.title || "")}
        </div>,
        document.body,
      )}
    </nav>
  );
}
