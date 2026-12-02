import type { Appearance } from "@/types/business/resume/model";
import { findColumnBlocks } from "../markdown/columns";
import { syncTimelineCurve } from "./curve-timeline";
import { getLayoutItems, getResumeHeaderLayout } from "../markdown/markdown";
import { getResumeOutline } from "../model/resume-sections";

/** 一个章节的纸面位置、自定义宽高和固定状态，未移动的章节可只保留尺寸。 */
export type SectionPosition = NonNullable<Appearance["sectionPositions"]>[string];

/** 章节可以分别设置宽高，传入 undefined 恢复对应维度的自动尺寸。 */
export type SectionBoxSize = Pick<SectionPosition, "widthPx" | "height">;

/** 调整宽度时同时尊重可用空间与正文的最小可读宽度。 */
export function boundSectionWidth(width: number, available: number) {
  return Math.min(Math.max(1, Math.floor(available)), Math.max(48, Math.round(width)));
}

/** 归一化一项尺寸修改，返回 undefined 表示没有变更，null 表示恢复默认布局。 */
export function changeSectionBoxSize(position: SectionPosition | undefined, patch: SectionBoxSize): SectionPosition | null | undefined {
  if (position?.x !== undefined && position.locked) return;
  const next = { widthPx: position?.widthPx, height: position?.height, ...patch };
  if (next.height === 0) next.height = undefined;
  if (next.widthPx === position?.widthPx && next.height === position?.height) return;
  if (position?.x !== undefined) return { ...position, ...next };
  return next.widthPx === undefined && next.height === undefined ? null : next;
}

/** 按源码范围索引章节和页眉，成对的左右栏用左侧围栏起点共同定位。 */
export function getSectionPlacementKeys(markdown: string) {
  const counts = new Map<string, number>();
  const keys = new Map<number, string>();
  const outline = getResumeOutline(markdown);
  for (const section of outline) {
    if (section.level !== 2) continue;
    const count = counts.get(section.title) ?? 0;
    counts.set(section.title, count + 1);
    keys.set(section.start, JSON.stringify([section.title, count]));
  }
  const sections = outline.filter(({ column }) => !column);
  const headers = [{ start: 0, end: sections[0]?.start ?? markdown.length },
    ...sections.filter(({ level }) => level === 1)];
  const headerCounts = new Map<string, number>();
  let rowIndex = 0;
  for (const header of headers) {
    const source = markdown.slice(header.start, header.end);
    // 独立双栏是正文，页眉以通栏顶部的单项和第一组完整的左右布局为移动单位。
    const firstColumns = findColumnBlocks(source)[0];
    const { top, pair } = getResumeHeaderLayout(source.slice(0, firstColumns?.start ?? source.length));
    if (!pair && !("level" in header)) continue;
    if (pair && (pair.left.content.trim() || pair.right.content.trim())) {
      // 以完整左右行的出现顺序保存位置，两侧改字时仍使用同一个键。
      keys.set(header.start + pair.left.start, JSON.stringify(["header", "row", rowIndex++]));
    }
    for (const item of getLayoutItems(top)) {
      const offset = header.start + item.start;
      if (keys.has(offset)) continue;
      // 用短文本和同名前缀的次序建键，避免把内嵌图片等长数据写入外观字段。
      const label = item.text.trim().slice(0, 96);
      const count = headerCounts.get(label) ?? 0;
      headerCounts.set(label, count + 1);
      keys.set(offset, JSON.stringify(["header", "top", label, count]));
    }
  }
  return keys;
}

/** 将落点限制在连续纸面内，靠右放置时为长内容保留基本的换行空间。 */
export function boundSectionPosition(x: number, y: number, paperWidth: number) {
  return {
    x: Math.max(0, Math.min(x, paperWidth - 120)) / paperWidth,
    y: Math.max(0, Math.round(y)),
  };
}

/** 分页编辑只提交本次操作涉及的坐标或尺寸。 */
export type FreeLayoutAdjustment = ReturnType<typeof boundSectionPosition> | SectionBoxSize;

/** 将分页操作合并到已保存的章节外观，固定时忽略移动和缩放。 */
export function adjustSectionPosition(position: SectionPosition | undefined, change: FreeLayoutAdjustment) {
  if (position?.x !== undefined && position.locked) return;
  return "x" in change ? { ...position, ...change } : changeSectionBoxSize(position, change);
}

/** 换算定位祖先内的坐标，坐标变量仅在绝对定位时使用。 */
export function positionFreeSections(paper: HTMLElement) {
  const paperWidth = paper.offsetWidth;
  if (!paperWidth) return;
  const bounds = paper.getBoundingClientRect();
  const scale = bounds.width / paperWidth;
  if (!scale) return;
  for (const section of paper.querySelectorAll<HTMLElement>("[data-section-position]")) {
    const parent = section.offsetParent;
    if (!parent) continue;
    const position = boundSectionPosition(Number(section.dataset.sectionX) * paperWidth,
      Number(section.dataset.sectionY), paperWidth);
    const parentBounds = parent.getBoundingClientRect();
    const x = position.x * paperWidth;
    section.style.setProperty("--resume-free-section-left", `${x + (bounds.left - parentBounds.left) / scale - parent.clientLeft}px`);
    section.style.setProperty("--resume-free-section-top", `${position.y + (bounds.top - parentBounds.top) / scale - parent.clientTop}px`);
    section.style.setProperty("--resume-free-section-max-width", `${paperWidth - x}px`);
  }
  // 宽度和初始坐标均已生效，在同一屏幕坐标系中测量，适配预览缩放和导出副本。
  const generated = paper.querySelectorAll<HTMLElement>("[data-avoid-overlap]");
  if (generated.length) {
    const obstacles = [...paper.querySelectorAll(
      ".resume-section:has(h1), .resume-photo, [data-section-position]:not([data-avoid-overlap]), .resume-decoration-photo[data-decoration-layer='front']",
    )].map(node => node.getBoundingClientRect());
    const gap = 24 * scale;
    for (const section of generated) {
      const rect = section.getBoundingClientRect();
      let top = rect.top;
      // 只检查横向相交的占位，按从上到下的顺序越过碰撞，包括一次移动引起的连锁碰撞。
      for (const box of obstacles.sort((a, b) => a.top - b.top)) {
        if (box.width && box.height && rect.left < box.right && rect.right > box.left
          && top < box.bottom + gap && top + rect.height + gap > box.top) top = box.bottom + gap;
      }
      if (top > rect.top) {
        const base = parseFloat(section.style.getPropertyValue("--resume-free-section-top"));
        section.style.setProperty("--resume-free-section-top", `${base + (top - rect.top) / scale}px`);
      }
      obstacles.push(new DOMRect(rect.left, top, rect.width, rect.height));
    }
  }
  // 章节定位完成后才能获得相对纸面的真实标题边缘。
  syncTimelineCurve(paper);
}
