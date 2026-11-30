import type { SectionBoxSize } from "@/features/resume/rendering/section-position";

/** 缩放预览只移动玻璃框和当前把手，正文留到松手才应用实际尺寸。 */
export function drawFreeSectionResize(
  section: HTMLElement, handle: HTMLElement, width: number, height: number, next: SectionBoxSize,
) {
  const glass = section.querySelector<HTMLElement>(":scope > .resume-free-section-glass");
  if (!glass || !width || !height) return;
  const dx = (next.widthPx ?? width) - width;
  const dy = (next.height ?? height) - height;
  section.dataset.sectionResizing = "";
  handle.dataset.activeFreeResize = "";
  glass.style.scale = `${Math.max(1, width + dx) / width} ${Math.max(1, height + dy) / height}`;
  handle.style.transform = `translate3d(${handle.dataset.edge === "bottom" ? dx / 2 : dx}px, ${handle.dataset.edge === "right" ? dy / 2 : dy}px, 0)`;
}

/** 松手或取消后，恢复玻璃框和把手原有的样式。 */
export function clearFreeSectionResize(section: HTMLElement, handle: HTMLElement) {
  section.removeAttribute("data-section-resizing");
  section.querySelector<HTMLElement>(":scope > .resume-free-section-glass")?.style.removeProperty("scale");
  handle.removeAttribute("data-active-free-resize");
  handle.style.removeProperty("transform");
}

/** 章节收为内容宽度后测量一次，右侧手柄在整个拖动中使用该尺寸。 */
export function measureDraggingSection(section: HTMLElement, paperWidth: number) {
  section.dataset.sectionDragging = "";
  section.style.setProperty("--resume-free-section-drag-max-width", `${paperWidth}px`);
  return { width: section.offsetWidth, height: section.offsetHeight };
}

/** 编辑纸面以同一个顺序变量绘制内容和判断手柄遮挡。 */
const freeSectionOrder = "--resume-free-section-order";

/** 点到正文或镜像手柄时提升单个块，已放置块保留最近一次获得的层级。 */
export function bindFreeSectionSelection(
  source: HTMLElement,
  target: HTMLElement,
  pages: { sheet: HTMLElement; slice: HTMLElement }[] = [],
) {
  /** 在当前纸面和所有可见切片同步选中块，再重算覆盖关系。 */
  function select(event: PointerEvent) {
    if (event.button !== 0 || !event.isPrimary || !(event.target instanceof Element)) return;
    const owner = event.target.closest<HTMLElement>("[data-free-section-owner], [data-free-section-key]");
    const key = owner?.dataset.freeSectionOwner ?? owner?.dataset.freeSectionKey;
    if (!key) return;
    const selector = `[data-free-section-key="${CSS.escape(key)}"]`;
    if (source.querySelector(selector)?.hasAttribute("data-free-section-front")) return;
    // 层级从 3 开始，普通正文、已放置块和纸面原有辅助层分别占用更低的层级。
    const order = Math.max(2, ...Array.from(source.querySelectorAll<HTMLElement>("[data-free-section-key]"),
      (section) => Number(section.style.getPropertyValue(freeSectionOrder)))) + 1;
    for (const root of [source, ...pages.map(({ slice }) => slice)]) {
      const section = root.querySelector<HTMLElement>(selector);
      if (!section) continue;
      const previous = root.querySelector<HTMLElement>("[data-free-section-front]");
      // 原位块离开选中状态后回归流式层级，避免没有底色的整行留在前景。
      if (!previous?.hasAttribute("data-section-position")) previous?.style.removeProperty(freeSectionOrder);
      previous?.removeAttribute("data-free-section-front");
      section.style.setProperty(freeSectionOrder, String(order));
      section.setAttribute("data-free-section-front", "");
    }
    maskCoveredFreeSectionHandles(source);
    for (const { sheet, slice } of pages) {
      if (slice.firstElementChild instanceof HTMLElement) maskCoveredFreeSectionHandles(slice.firstElementChild, sheet, slice);
    }
  }
  target.addEventListener("pointerdown", select, true);
  return () => target.removeEventListener("pointerdown", select, true);
}

/** 屏蔽被上层玻璃框盖到的工具条和把手，分页时按可见切片判断。 */
export function maskCoveredFreeSectionHandles(root: HTMLElement, controls = root, clip?: HTMLElement) {
  const sections = Array.from(root.querySelectorAll<HTMLElement>("[data-free-section-key]"));
  const ranks = new Map<string, number>();
  const limit = clip?.getBoundingClientRect();
  const layers = sections.flatMap((section, index) => {
    const key = section.dataset.freeSectionKey!;
    const front = section.hasAttribute("data-free-section-front");
    if (!front && !section.hasAttribute("data-section-position")) return [];
    const order = Number(section.style.getPropertyValue(freeSectionOrder));
    const rank = order ? sections.length + order : index;
    ranks.set(key, rank);
    const rect = section.getBoundingClientRect();
    return [{
      rank,
      left: Math.max(limit?.left ?? -Infinity, rect.left),
      right: Math.min(limit?.right ?? Infinity, rect.right),
      top: Math.max(limit?.top ?? -Infinity, rect.top),
      bottom: Math.min(limit?.bottom ?? Infinity, rect.bottom),
    }];
  });
  const handles = Array.from(controls.querySelectorAll<HTMLElement>(".resume-free-section-resize-handle, .resume-free-section-tools"));
  // 先读完所有把手的位置，再更新可见性，避免交替触发浏览器重排。
  const covered = handles.map((handle) => {
    const owner = handle.dataset.freeSectionOwner ?? handle.closest<HTMLElement>("[data-free-section-key]")?.dataset.freeSectionKey;
    if (owner === undefined) return false;
    const rank = ranks.get(owner) ?? -1;
    const rect = handle.getBoundingClientRect();
    return layers.some((box) => box.rank > rank && box.left < rect.right && box.right > rect.left
      && box.top < rect.bottom && box.bottom > rect.top);
  });
  handles.forEach((handle, index) => handle.toggleAttribute("data-covered-free-control", covered[index]));
}
