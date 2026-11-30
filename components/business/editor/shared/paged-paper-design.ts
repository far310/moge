import { startPagedPaperDesignDrag } from "@/components/business/resume/paper-design";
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
