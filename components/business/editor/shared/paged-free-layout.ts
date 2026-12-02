import type { PaperPage } from "@/features/resume/rendering/pagination";
import { boundSectionPosition, boundSectionWidth, type FreeLayoutAdjustment, type SectionBoxSize } from "@/features/resume/rendering/section-position";
import { syncTimelineCurve } from "@/features/resume/rendering/curve-timeline";
import { bindFreeSectionSelection, clearFreeSectionResize, drawFreeSectionResize, maskCoveredFreeSectionHandles, measureDraggingSection } from "@/components/business/resume/paper-free-section-feedback";

/** 一张可见纸页及其在连续纸面中的裁切范围。 */
export type FreeLayoutPage = { sheet: HTMLElement; slice: HTMLElement; page: PaperPage };

/** 把原纸面上的自由布局控件映射到可见页，并把操作结果写回同一份外观。 */
export function bindPagedFreeLayout(
  source: HTMLElement,
  stack: HTMLElement,
  sheets: FreeLayoutPage[],
  commit: (key: string, change: FreeLayoutAdjustment) => void,
) {
  const scroller = stack.closest<HTMLElement>(".paper-scroll");
  const origin = source.getBoundingClientRect();
  const width = source.offsetWidth;
  const scale = origin.width / width;
  if (!scroller || !width || !scale) return;
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const bySheet = new Map(sheets.map((item) => [item.sheet, item]));

  /** 保存手势开始时的纸面坐标，预览变动不改变拖动基准。 */
  type Gesture = {
    key: string; pointer: number; startX: number; startY: number;
    x: number; y: number; offsetX: number; offsetY: number;
    sectionX: number; sectionY: number; width: number; height: number;
    home: FreeLayoutPage; original: HTMLElement; edge?: string; maxWidth: number; handle: HTMLButtonElement;
  };
  let active: Gesture | undefined;
  let preview: { item: FreeLayoutPage; section: HTMLElement; dragSize?: ReturnType<typeof measureDraggingSection> } | undefined;
  let frame = 0;

  /** 清除临时定位和样式，纸页恢复到最近一次已保存的状态。 */
  function clearPreview() {
    if (!preview) return;
    const { item, section } = preview;
    section.removeAttribute("data-section-dragging");
    if (active?.edge) clearFreeSectionResize(section, active.handle);
    section.style.removeProperty("translate");
    section.style.removeProperty("--resume-free-section-drag-max-width");
    section.querySelector(":scope > [data-free-drag-ghost]")?.remove();
    active?.handle.parentElement?.removeAttribute("data-free-drag-origin");
    active?.original.style.removeProperty("visibility");
    item.slice.style.height = `${item.page.end - item.page.start}px`;
    if (section.hasAttribute("data-timeline-stop")) syncTimelineCurve(section.closest<HTMLElement>(".resume-paper")!);
    preview = undefined;
  }

  /** 指针落在真实纸页内时才产生坐标，按目标页减去纸间距和续页的上边距。 */
  function updateMove(drag: Gesture, item: FreeLayoutPage, copy: HTMLElement, size: { width: number; height: number }) {
    const rect = item.sheet.getBoundingClientRect();
    const zoom = rect.width / width;
    const { start, end, top } = item.page;
    // 末页可用到纸底；中间页的正文范围与下一页的起点相接。
    const limit = item === sheets.at(-1) ? Math.max(end, start + item.sheet.clientHeight - top) : end;
    item.slice.style.height = `${limit - start}px`;
    const next = boundSectionPosition(
      Math.min(width, (drag.x - rect.left) / zoom + drag.offsetX) - size.width,
      start + (drag.y - rect.top) / zoom - top - drag.offsetY,
      width,
    );
    const minY = Math.ceil(start);
    const maxY = Math.max(minY, Math.floor(limit - size.height));
    next.y = Math.min(Math.max(next.y, minY), maxY);
    copy.style.translate = `${next.x * width - drag.sectionX}px ${next.y - drag.sectionY}px`;
    if (copy.hasAttribute("data-timeline-stop")) syncTimelineCurve(copy.closest<HTMLElement>(".resume-paper")!);
    if (copy !== drag.original) drag.original.style.visibility = "hidden";
    return next;
  }

  /** 调整尺寸沿用连续纸面的最小宽度，正文高度由 CSS 保底。 */
  function updateSize(drag: Gesture, item: FreeLayoutPage, copy: HTMLElement) {
    const rect = item.sheet.getBoundingClientRect();
    const zoom = rect.width / width;
    const dx = (drag.x - rect.left) / zoom - drag.offsetX;
    const dy = (drag.y - rect.top) / zoom - drag.offsetY;
    const next: SectionBoxSize = {};
    if (drag.edge !== "bottom" && Math.abs(dx) >= 1) next.widthPx = boundSectionWidth(drag.width + dx, drag.maxWidth);
    if (drag.edge !== "right" && Math.abs(dy) >= 1) next.height = Math.max(0, Math.round(drag.height + dy));
    drawFreeSectionResize(copy, drag.handle, drag.width, drag.height, next);
    return next;
  }

  /** 移动预览可以跨页，调尺寸始终作用于手柄所在的纸页。 */
  function update(drag: Gesture) {
    if (drag.edge) {
      preview ??= { item: drag.home, section: drag.original };
      return updateSize(drag, drag.home, drag.original);
    }
    const hit = document.elementFromPoint(drag.x, drag.y)?.closest<HTMLElement>(".editor-paper-sheet");
    const item = hit && bySheet.get(hit);
    const copy = item?.slice.querySelector<HTMLElement>(`[data-free-section-key="${CSS.escape(drag.key)}"]`);
    if (preview?.section !== copy) clearPreview();
    if (!item || !copy) return;
    if (!preview?.dragSize) {
      const toolbar = drag.handle.parentElement!;
      const ghost = toolbar.cloneNode(true) as HTMLElement;
      ghost.removeAttribute("style");
      ghost.dataset.freeDragGhost = "";
      ghost.inert = true;
      ghost.setAttribute("aria-hidden", "true");
      toolbar.dataset.freeDragOrigin = "";
      copy.append(ghost);
      preview = { item, section: copy, dragSize: measureDraggingSection(copy, width) };
    }
    return updateMove(drag, item, copy, preview.dragSize!);
  }

  /** 结束手势后撤去临时效果并停止边缘滚动。 */
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    clearPreview();
    active = undefined;
  }

  /** 每帧消费最新指针；贴近预览区上下缘时可连续滚入其他页。 */
  function drawGesture() {
    frame = 0;
    if (!active) return;
    update(active);
    if (active.edge || !scroller) return;
    const { top, bottom, left, right } = scroller.getBoundingClientRect();
    if (active.x < left || active.x > right || active.y < top || active.y > bottom) return;
    const delta = (Math.max(0, active.y - bottom + 40) - Math.max(0, top + 40 - active.y)) / 3;
    const before = scroller.scrollTop;
    if (delta) scroller.scrollTop += delta;
    if (scroller.scrollTop === before) return;
    frame = requestAnimationFrame(drawGesture);
  }

  /** 按钮使用原有名称、禁用状态和键盘操作，指针手势使用可见页的几何。 */
  function bindButton(button: HTMLButtonElement, original: HTMLButtonElement, home: FreeLayoutPage, section: HTMLElement) {
    button.dataset.pagedFreeControl = JSON.stringify([section.dataset.freeSectionKey, original.dataset.edge ?? original.dataset.freeAction]);
    button.addEventListener("click", () => original.click(), options);
    button.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && active) {
        event.preventDefault();
        stop();
      } else if (event.key !== "Tab") {
        const forwarded = new KeyboardEvent("keydown", { key: event.key, shiftKey: event.shiftKey, bubbles: true, cancelable: true });
        if (!original.dispatchEvent(forwarded)) event.preventDefault();
      }
    }, options);
    if (!original.dataset.edge && original.dataset.freeAction !== "move") return;
    button.addEventListener("pointerdown", (event) => {
      if (active || event.button !== 0 || !event.isPrimary || button.disabled) return;
      const key = section.dataset.freeSectionKey!;
      const copy = home.slice.querySelector<HTMLElement>(`[data-free-section-key="${CSS.escape(key)}"]`);
      if (!copy) return;
      const rect = section.getBoundingClientRect();
      const paperBounds = source.getBoundingClientRect();
      const sourceScale = paperBounds.width / width;
      const bounds = home.sheet.getBoundingClientRect();
      const zoom = bounds.width / width;
      const sectionX = (rect.left - paperBounds.left) / sourceScale;
      const sectionY = (rect.top - paperBounds.top) / sourceScale;
      const edge = button.dataset.edge;
      const parent = section.parentElement!;
      const style = getComputedStyle(parent);
      const maxWidth = section.hasAttribute("data-section-position") ? width - sectionX
        : parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const x = (event.clientX - bounds.left) / zoom;
      const y = (event.clientY - bounds.top) / zoom;
      button.setPointerCapture(event.pointerId);
      active = {
        key, pointer: event.pointerId, home, edge, original: copy, maxWidth, handle: button,
        startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY,
        sectionX, sectionY, width: rect.width / sourceScale, height: rect.height / sourceScale,
        offsetX: edge ? x : sectionX + rect.width / sourceScale - x,
        offsetY: edge ? y : y + home.page.start - home.page.top - sectionY,
      };
    }, options);
    for (const name of ["pointermove", "pointerup"] as const) {
      button.addEventListener(name, (event) => {
        if (active?.pointer !== event.pointerId) return;
        const drag = active;
        drag.x = event.clientX;
        drag.y = event.clientY;
        const changed = Math.hypot(drag.x - drag.startX, drag.y - drag.startY) >= 3;
        if (name === "pointerup") {
          const value = changed ? update(drag) : undefined;
          stop();
          if (value) commit(drag.key, value);
        } else if (!changed) {
          cancelAnimationFrame(frame);
          frame = 0;
          clearPreview();
        } else if (!frame) {
          frame = requestAnimationFrame(drawGesture);
        }
      }, options);
    }
    button.addEventListener("pointercancel", stop, options);
    button.addEventListener("lostpointercapture", stop, options);
  }

  // 先测量所有原手柄，再批量插入，避免长简历为每个手柄重新计算整份布局。
  const controlsByPage = new Map(sheets.map((item) => [item, document.createDocumentFragment()]));
  for (const section of source.querySelectorAll<HTMLElement>("[data-free-section-key]")) {
    const tools = section.querySelector<HTMLElement>(":scope > .resume-free-section-tools");
    const handles = section.querySelectorAll<HTMLButtonElement>(":scope > .resume-free-section-resize-handle");
    for (const control of [...(tools ? [tools] : []), ...handles]) {
      const rect = control.getBoundingClientRect();
      const y = (rect.top - origin.top) / scale;
      const home = sheets.find(({ page }) => y >= page.start - 0.5 && y < page.end - 0.5);
      if (!home) continue;
      const mirror = control.cloneNode(true) as HTMLElement;
      mirror.dataset.freeSectionOwner = section.dataset.freeSectionKey;
      mirror.style.inset = `${home.page.top + Math.max(0, y - home.page.start)}px auto auto ${(rect.left - origin.left) / scale}px`;
      mirror.style.translate = "none";
      if (control instanceof HTMLButtonElement && mirror instanceof HTMLButtonElement) {
        bindButton(mirror, control, home, section);
      } else {
        const originals = control.querySelectorAll("button");
        mirror.querySelectorAll("button").forEach((button, index) => bindButton(button, originals[index], home, section));
      }
      controlsByPage.get(home)?.append(mirror);
    }
  }
  // 手柄与正文切片并列，避免裁切内容重复出现在辅助技术中。
  for (const [item, controls] of controlsByPage) item.sheet.append(controls);
  for (const item of sheets) {
    const content = item.slice.firstElementChild;
    if (content instanceof HTMLElement) maskCoveredFreeSectionHandles(content, item.sheet, item.slice);
  }
  const stopSelection = bindFreeSectionSelection(source, stack, sheets);
  return () => {
    stop();
    stopSelection();
    controller.abort();
  };
}
