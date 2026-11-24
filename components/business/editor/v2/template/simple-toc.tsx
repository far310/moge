"use client";

import { Button } from "@heroui/react";
import { readEditorHeadings } from "@/features/editor/content/tiptap-extensions";
import { useEditorState, type Editor } from "@tiptap/react";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";

/** 目录项使用当前 Tiptap 文档的块位置，不向保存的原稿添加锚点属性。 */
type TocHeading = { position: number; level: number; title: string };

/** 读取正文和双栏内的各级标题；空标题不占目录位置。 */
function useTocHeadings(editor: Editor) {
  const doc = useEditorState({
    editor,
    selector: ({ editor }) => editor.state.doc,
    equalityFn: Object.is,
  });
  return useMemo(() => {
    const headings: TocHeading[] = [];
    for (const { node, position } of readEditorHeadings(doc, true)) {
      const title = node.textContent.trim();
      if (title) {
        headings.push({ position, level: Number(node.attrs.level), title });
      }
    }
    return headings;
  }, [doc]);
}

/** 返回滚动区内可见正文的起点，跳转标题时避开粘性工具栏。 */
function getReadingTop(scroller: HTMLElement) {
  const top = scroller.getBoundingClientRect().top;
  const toolbar = scroller.querySelector(".simple-editor-toolbar-row");
  return Math.max(top, toolbar?.getBoundingClientRect().bottom ?? top) + 12;
}

/** 根据正文滚动或光标移动更新高亮，不改动编辑器选区。 */
function useCurrentHeading(editor: Editor, headings: TocHeading[]) {
  const [current, setCurrent] = useState(0);
  const jump = useRef<{ headings: TocHeading[]; scrollTop: number } | null>(null);

  useEffect(() => {
    const scroller = editor.view.dom.closest<HTMLElement>(".rich-scroll");
    if (!scroller || !headings.length) return;

    let frame: number | undefined;
    /** 找到工具栏上方最近的标题，双栏的视觉高度可能与源码顺序不同。 */
    function updateFromScroll() {
      if (!scroller) return;
      // 文末无法全部滚到工具栏下方时保留点选项，直到阅读位置再次变化。
      if (jump.current?.headings === headings && Math.abs(jump.current.scrollTop - scroller.scrollTop) < 1) return;
      jump.current = null;
      const top = getReadingTop(scroller);
      let nearest = -Infinity;
      let current = 0;
      headings.forEach(({ position }, index) => {
        const element = editor.view.nodeDOM(position);
        if (!(element instanceof HTMLElement)) return;
        const y = element.getBoundingClientRect().top;
        if (y > nearest && y <= top + 1) {
          nearest = y;
          current = index;
        }
      });
      setCurrent(current);
    }

    /** 编辑时使用光标所属的标题；滚动发生后以阅读位置为准。 */
    function updateFromSelection() {
      if (!editor.isFocused) return;
      jump.current = null;
      const position = editor.state.selection.from;
      setCurrent(Math.max(0, headings.findLastIndex((heading) => heading.position <= position)));
    }

    /** 同一帧的滚动和尺寸变化合并一次测量。 */
    function scheduleScrollUpdate() {
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        if (!editor.isDestroyed) updateFromScroll();
      });
    }

    const observer = new ResizeObserver(scheduleScrollUpdate);
    observer.observe(scroller);
    observer.observe(editor.view.dom);
    scroller.addEventListener("scroll", scheduleScrollUpdate, { passive: true });
    editor.on("selectionUpdate", updateFromSelection);
    scheduleScrollUpdate();
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      observer.disconnect();
      scroller.removeEventListener("scroll", scheduleScrollUpdate);
      editor.off("selectionUpdate", updateFromSelection);
    };
  }, [editor, headings]);

  /** 记录跳转后的实际滚动位置，以浏览器限制后的 scrollTop 为准。 */
  function markJump(index: number, scrollTop: number) {
    jump.current = { headings, scrollTop };
    setCurrent(index);
  }

  return [Math.min(current, Math.max(0, headings.length - 1)), markJump] as const;
}

/** V2 浮动目录：短线入口支持鼠标悬停和触屏点按，跳转只滚动正文。 */
export function SimpleToc({ editor }: { editor: Editor }) {
  const headings = useTocHeadings(editor);
  const [current, markJump] = useCurrentHeading(editor, headings);
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hovered || pinned;
  const nav = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLUListElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!pinned) return;
    /** 点按展开后，点击目录以外的位置收起，不抢走目标控件的焦点。 */
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !nav.current?.contains(event.target)) {
        setPinned(false);
        setHovered(false);
      }
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [pinned]);

  useEffect(() => {
    if (!open) return;
    // 只滚动目录列表，避免打开长目录时把正文带走。
    const list = panel.current;
    const active = list?.querySelector<HTMLElement>("[aria-current='location']");
    if (list && active) {
      const item = active.getBoundingClientRect();
      const bounds = list.getBoundingClientRect();
      if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
      else if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
    }
  }, [open, current]);

  if (!headings.length) return null;
  const baseLevel = Math.min(...headings.map((heading) => heading.level));
  const railSize = 12;
  const railStart = Math.max(0, Math.min(current - Math.floor(railSize / 2), headings.length - railSize));

  /** 收起目录并在键盘操作后恢复入口焦点，不触发页面滚动。 */
  function close() {
    if (panel.current?.contains(document.activeElement)) {
      trigger.current?.focus({ preventScroll: true });
    }
    setPinned(false);
    setHovered(false);
  }

  /** 定位标题块，保留原有编辑选区和焦点，不滚动整个页面。 */
  function goTo(index: number) {
    const scroller = editor.view.dom.closest<HTMLElement>(".rich-scroll");
    const element = editor.view.nodeDOM(headings[index].position);
    if (!scroller || !(element instanceof HTMLElement)) return;
    scroller.scrollTop += element.getBoundingClientRect().top - getReadingTop(scroller);
    markJump(index, scroller.scrollTop);
    close();
  }

  return (
    <div className="simple-toc-anchor">
      <nav
        ref={nav}
        className="simple-toc"
        aria-label="文档目录"
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") setHovered(true);
        }}
        onPointerLeave={() => {
          // 键盘仍在目录内时不因鼠标移开而卸载列表。
          if (!panel.current?.contains(document.activeElement)) setHovered(false);
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setHovered(false);
            setPinned(false);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && open) {
            event.preventDefault();
            event.stopPropagation();
            close();
          }
        }}
      >
        <Button
          ref={trigger}
          variant="ghost"
          className="simple-toc-trigger"
          aria-label="文档目录"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onPress={() => {
            if (pinned) close();
            else setPinned(true);
          }}
        >
          <span className="simple-toc-rail" aria-hidden="true">
            {headings.slice(railStart, railStart + railSize).map((heading, index) => (
              <span
                key={heading.position}
                className="simple-toc-mark"
                data-nested={heading.level > baseLevel || undefined}
                data-current={railStart + index === current || undefined}
              />
            ))}
          </span>
        </Button>
        {open && (
          <ul ref={panel} id={panelId} className="simple-toc-panel">
            {headings.map((heading, index) => (
              <li key={heading.position}>
                <Button
                  variant="ghost"
                  className="simple-toc-item"
                  aria-current={index === current ? "location" : undefined}
                  style={{ "--toc-indent": `${Math.min(3, heading.level - baseLevel) * 12}px` } as CSSProperties}
                  onPress={() => goTo(index)}
                >
                  <span>{heading.title}</span>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </nav>
    </div>
  );
}
