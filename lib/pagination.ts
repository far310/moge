/** Positions are CSS pixels on the unscaled paper. Allow one pixel of rounding
 * so an A4 sheet with an integer DOM height does not create a blank last page. */
export function paginate(
  totalHeight: number,
  pageHeight: number,
  lines: number[][],
  padding = 44,
) {
  const pages: { start: number; end: number; top: number }[] = [];
  let start = 0;
  while (start < totalHeight - 1) {
    const top = pages.length ? padding : 0;
    const remaining = totalHeight - start;
    const last = remaining <= pageHeight - top + 1;
    let end = last
      ? totalHeight
      : Math.min(start + pageHeight - top - padding, totalHeight);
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
      end = Math.min(start + pageHeight - top - padding, totalHeight);
    pages.push({ start, end, top });
    start = end;
    if (pages.length > 100) throw Error("简历超过 100 页，请精简后导出");
  }
  return pages;
}
