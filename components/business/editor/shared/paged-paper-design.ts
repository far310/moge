import { clampLeftColumn } from "@/features/resume/markdown/section-column";
import { measurePaperColumns, pagedColumnResizeEvent, startPagedPaperDesignDrag } from "@/components/business/resume/paper-design";
import type { PaperPage } from "@/features/resume/rendering/pagination";

/** 将原有六点手柄放到对应纸页，使用可见副本命中落点。 */
export function bindPagedPaperDesignHandles(
  source: HTMLElement, sheet: HTMLElement, content: HTMLElement, page: PaperPage,
) {
  const origin = source.getBoundingClientRect();
  const scale = origin.width / source.offsetWidth;
  const originals = source.querySelectorAll<HTMLButtonElement>(".resume-design-handle");
  for (const [index, button] of Array.from(content.querySelectorAll<HTMLButtonElement>(".resume-design-handle")).entries()) {
    const original = originals[index];
    const block = button.parentElement;
    const rect = original?.getBoundingClientRect();
    const top = rect ? (rect.top - origin.top) / scale : -1;
    if (!original || !block || !rect?.width || top < page.start || top >= page.end) {
      button.remove();
      continue;
    }
    // 按钮与隐藏的正文切片并列，屏幕阅读器只读一次手柄名称。
    button.dataset.pagedDesignHandle = "";
    button.style.inset = `${page.top + top - page.start}px auto auto ${(rect.left - origin.left) / scale}px`;
    button.style.setProperty("--resume-color", source.style.getPropertyValue("--resume-color"));
    button.style.setProperty("--resume-paper-color", source.style.getPropertyValue("--resume-paper-color"));
    sheet.append(button);
    block.addEventListener("pointerenter", () => { button.dataset.blockHovered = ""; });
    block.addEventListener("pointerleave", () => { delete button.dataset.blockHovered; });
    button.addEventListener("pointerdown", (event) => startPagedPaperDesignDrag(original, event, button, block));
    button.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        original.click();
      } else if (event.key !== "Tab") {
        const forwarded = new KeyboardEvent("keydown", { key: event.key, bubbles: true, cancelable: true });
        if (!original.dispatchEvent(forwarded)) event.preventDefault();
      }
    });
  }
}

/** 在每个可见的栏缝片段上挂载手柄，拖动时预览比例，松开后沿用原稿保存流程。 */
export function bindPagedPaperColumnResizers(
  source: HTMLElement, sheet: HTMLElement, content: HTMLElement, page: PaperPage,
) {
  const origin = source.getBoundingClientRect();
  const scale = origin.width / source.offsetWidth;
  const originals = source.querySelectorAll<HTMLElement>(".resume-column-resizer");
  const selector = ".resume-column-resizer";
  for (const [index, handle] of Array.from(content.querySelectorAll<HTMLElement>(selector)).entries()) {
    const original = originals[index];
    const columns = handle.parentElement;
    const sourceColumns = original?.parentElement;
    const rect = original?.getBoundingClientRect();
    const bounds = sourceColumns?.getBoundingClientRect();
    const start = bounds ? Math.max(page.start, (bounds.top - origin.top) / scale) : page.end;
    const end = bounds ? Math.min(page.end, (bounds.bottom - origin.top) / scale) : page.start;
    if (!original || !columns || !rect?.width || end <= start) {
      handle.remove();
      continue;
    }
    const y = page.top + (start + end) / 2 - page.start;
    const x = (rect.left + rect.width / 2 - origin.left) / scale;
    handle.dataset.pagedColumnResize = String(index);
    handle.style.inset = `${y}px auto auto ${x}px`;
    handle.style.setProperty("--resume-color", getComputedStyle(original).getPropertyValue("--resume-color"));
    sheet.append(handle);
    handle.addEventListener("keydown", (event) => {
      const forwarded = new KeyboardEvent("keydown", { key: event.key, bubbles: true, cancelable: true });
      if (!original.dispatchEvent(forwarded)) event.preventDefault();
    });
    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      const width = measurePaperColumns(columns);
      if (width <= 0) return;
      const initial = Number(handle.getAttribute("aria-valuenow"));
      const pointer = event.pointerId;
      const startX = event.clientX;
      const direction = getComputedStyle(columns).direction === "rtl" ? -1 : 1;
      const listeners = new AbortController();
      const options = { signal: listeners.signal };
      const ratio = (clientX: number) => clampLeftColumn(initial + direction * (clientX - startX) * 100 / width);
      // 拖动只改变当前页的即时预览，避免写回触发重分页并中断指针捕获。
      const preview = (value: number) => {
        columns.style.setProperty("--resume-left-ratio", String(value / 100));
        handle.style.left = `${x + direction * (value - initial) * width / (100 * scale)}px`;
      };
      handle.setPointerCapture(pointer);
      handle.addEventListener("pointermove", (move) => {
        if (move.pointerId === pointer) preview(ratio(move.clientX));
      }, options);
      handle.addEventListener("pointerup", (up) => {
        if (up.pointerId !== pointer) return;
        listeners.abort();
        const value = ratio(up.clientX);
        preview(value);
        if (value !== initial) original.dispatchEvent(new CustomEvent(pagedColumnResizeEvent, { detail: value }));
      }, options);
      handle.addEventListener("lostpointercapture", () => {
        listeners.abort();
        preview(initial);
      }, options);
    });
  }
}
