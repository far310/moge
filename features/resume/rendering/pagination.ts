/** 记录一页在原纸面中的纵向范围，以及该页预留的上边距（未缩放的像素）。 */
export type PaperPage = { start: number; end: number; top: number };

/** 按正文边界分配纸页。允许一像素取整误差，避免产生空白尾页。 */
export function paginate(
  totalHeight: number,
  pageHeight: number,
  lines: number[][],
  padding = 44,
  bottom = padding,
) {
  const pages: PaperPage[] = [];
  let start = 0;
  while (start < totalHeight - 1) {
    const top = pages.length ? padding : 0;
    const remaining = totalHeight - start;
    const capacity = Math.max(2, pageHeight - top - bottom);
    const last = remaining <= pageHeight - top + 1;
    let end = last
      ? totalHeight
      : Math.min(start + capacity, totalHeight);
    if (!last) {
      let moved = true;
      while (moved) {
        moved = false;
        for (const [a, b] of lines) {
          if (a < end && b > end && a > start + 1) {
            end = a - 1;
            moved = true;
            break;
          }
        }
      }
    }
    if (end <= start + 1)
      end = Math.min(start + capacity, totalHeight);
    pages.push({ start, end, top });
    start = end;
    if (pages.length > 100) throw Error("简历超过 100 页，请精简后导出");
  }
  return pages;
}
