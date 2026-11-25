import { parallelTrackTemplate, type ParallelColumns, type ParallelWidths } from "@/features/resume/markdown/parallel-layout";

/** 记录本次调整的列数、比例和手柄位置，供正文及纸面保存。 */
export type ParallelResizeChange = { count: ParallelColumns; sizes: number[]; index: number };

/** 一次手势使用开始时的轨道比例和可用宽度，避免拖动中反复换算。 */
type ParallelResize = {
  count: ParallelColumns;
  total: number;
  screenTotal: number;
  sizes: number[];
  index: number;
  x: number;
  pointer: number;
  saved: string | undefined;
};

/** 保持相邻两列的总宽一致，为较窄的一列留出可编辑空间。 */
function redistribute({ sizes, index, total }: Pick<ParallelResize, "sizes" | "index" | "total">, delta: number) {
  const minimum = Math.max(8, Math.ceil(56 * 100 / total));
  const minDelta = Math.min(minimum, sizes[index]) - sizes[index];
  const maxDelta = sizes[index + 1] - Math.min(minimum, sizes[index + 1]);
  const step = Math.max(minDelta, Math.min(maxDelta, delta));
  return sizes.map((size, position) => position === index ? size + step : position === index + 1 ? size - step : size);
}

/** 为正文网格或缩放后的纸面挂载同一套分隔线，拖动时只更新草稿样式。 */
export function attachParallelResizers(
  grid: HTMLElement,
  toolbar: HTMLElement,
  settings: () => { itemCount: number; widths?: ParallelWidths; editable: boolean },
  onCommit: (change: ParallelResizeChange) => void,
) {
  const document = grid.ownerDocument;
  const win = document.defaultView!;
  let drag: ParallelResize | null = null;
  let frame = 0;
  toolbar.className = "parallel-resizers";
  toolbar.setAttribute("data-export-ignore", "");

  /** 获取当前容器实际展开的轨道尺寸，换行时按该列数独立保存。 */
  function measure() {
    const style = win.getComputedStyle(grid);
    const pixels = style.gridTemplateColumns.trim().split(/\s+/).map(Number.parseFloat);
    const count = pixels.length as ParallelColumns;
    const total = pixels.reduce((sum, width) => sum + width, 0);
    if (![2, 3, 4].includes(count) || !(total > 0)) return null;
    const widths = settings().widths?.[count];
    // 用累加后取整保证默认比例之和为 100。
    let used = 0;
    let previous = 0;
    const equal = pixels.map((width) => {
      used += width;
      const rounded = Math.round(100 * used / total);
      const size = rounded - previous;
      previous = rounded;
      return size;
    });
    return { count, total, sizes: widths ?? equal, pixels, gap: Number.parseFloat(style.columnGap) || 0 };
  }

  /** 空组也显示分隔线；只有实际存在相邻单元格的列才呈现手柄。 */
  function syncHandles(sizes?: number[]) {
    const metrics = measure();
    let edge = 0;
    for (const [index, handle] of handles.entries()) {
      handle.hidden = !settings().editable || !metrics || index + 1 >= Math.min(metrics.count, settings().itemCount);
      if (handle.hidden || !metrics) continue;
      edge += metrics.pixels[index] + metrics.gap;
      handle.style.insetInlineStart = `${edge - metrics.gap / 2}px`;
      const ratio = sizes ?? metrics.sizes;
      handle.setAttribute("aria-valuenow", String(ratio[index]));
      handle.setAttribute("aria-valuetext", `第 ${index + 1} 列 ${ratio[index]}%，第 ${index + 2} 列 ${ratio[index + 1]}%`);
    }
  }

  /** 指针松手时提交，取消或丢失捕获时恢复原稿列宽。 */
  function finish(event: PointerEvent, apply: boolean) {
    if (drag?.pointer !== event.pointerId) return;
    const current = drag;
    drag = null;
    const sizes = redistribute(current, pointerDelta(current, event.clientX));
    const variable = `--parallel-tracks-${current.count}`;
    const saved = settings().widths?.[current.count];
    if (saved) grid.style.setProperty(variable, parallelTrackTemplate(saved));
    else grid.style.removeProperty(variable);
    syncHandles();
    if (apply && measure()?.count === current.count && sizes[current.index] !== current.sizes[current.index]
      && JSON.stringify(saved) === current.saved) {
      onCommit({ count: current.count, sizes, index: current.index });
    }
  }

  /** 水平像素按握住时的总宽转换为比例，支持从右向左的行方向。 */
  function pointerDelta(current: ParallelResize, x: number) {
    const direction = win.getComputedStyle(grid).direction === "rtl" ? -1 : 1;
    return Math.round(direction * (x - current.x) * 100 / current.screenTotal);
  }

  /** 一条分隔线只控制左右相邻列，同时支持触控与键盘。 */
  function createHandle(index: number) {
    const handle = document.createElement("button");
    handle.type = "button";
    // 与其他纸面分隔线共用短手柄外观，具体栏缝位置仍由网格测量。
    handle.className = "paper-resize-handle paper-column-handle parallel-resizer";
    handle.dataset.parallelBoundary = String(index);
    handle.title = "拖动调整列宽";
    handle.setAttribute("role", "separator");
    handle.setAttribute("aria-label", `调整第 ${index + 1} 和第 ${index + 2} 列宽度`);
    handle.setAttribute("aria-orientation", "vertical");
    handle.setAttribute("aria-valuemin", "8");
    handle.setAttribute("aria-valuemax", "92");
    handle.hidden = true;
    handle.addEventListener("pointerdown", (event) => {
      const metrics = measure();
      if (!settings().editable || !event.isPrimary || event.button !== 0 || !metrics || drag) return;
      event.preventDefault();
      handle.focus({ preventScroll: true });
      const scale = grid.getBoundingClientRect().width / (metrics.total + metrics.gap * (metrics.count - 1));
      if (!(scale > 0)) return;
      handle.setPointerCapture(event.pointerId);
      drag = {
        ...metrics, index, screenTotal: metrics.total * scale, x: event.clientX, pointer: event.pointerId,
        saved: JSON.stringify(settings().widths?.[metrics.count]),
      };
    });
    handle.addEventListener("pointermove", (event) => {
      if (drag?.pointer !== event.pointerId || measure()?.count !== drag.count) return;
      const sizes = redistribute(drag, pointerDelta(drag, event.clientX));
      grid.style.setProperty(`--parallel-tracks-${drag.count}`, parallelTrackTemplate(sizes));
      syncHandles(sizes);
    });
    handle.addEventListener("pointerup", (event) => finish(event, true));
    handle.addEventListener("pointercancel", (event) => finish(event, false));
    handle.addEventListener("lostpointercapture", (event) => finish(event, false));
    handle.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && drag) {
        handle.releasePointerCapture(drag.pointer);
        return;
      }
      if (!settings().editable || drag) return;
      const metrics = measure();
      const step = event.shiftKey ? 5 : 1;
      const direction = win.getComputedStyle(grid).direction === "rtl" ? -1 : 1;
      const delta = { ArrowLeft: -step * direction, ArrowRight: step * direction, Home: -100, End: 100 }[event.key];
      if (!metrics || delta === undefined) return;
      event.preventDefault();
      const sizes = redistribute({ ...metrics, index }, delta);
      if (sizes[index] !== metrics.sizes[index]) onCommit({ count: metrics.count, sizes, index });
    });
    toolbar.append(handle);
    return handle;
  }

  const handles = [0, 1, 2].map(createHandle);
  const observer = new ResizeObserver(() => syncHandles());
  observer.observe(grid);

  /** DOM 重排后重测分隔线，连续编辑共用下一帧。 */
  function refresh() {
    win.cancelAnimationFrame(frame);
    frame = win.requestAnimationFrame(() => syncHandles());
  }
  syncHandles();
  refresh();

  return {
    refresh,
    destroy() {
      observer.disconnect();
      win.cancelAnimationFrame(frame);
      toolbar.replaceChildren();
    },
  };
}
