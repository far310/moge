/** 并排布局以独立围栏保存，单元格各自保留原有 Markdown。 */
export const parallelLayoutLanguage = "moge-parallel-v1";

/** 每行上限与间距共用一组预设，null 表示按内容数量自动选择列数。 */
export const parallelColumns = [2, 3, 4] as const;
export const parallelGaps = [8, 16, 24] as const;
export type ParallelColumns = (typeof parallelColumns)[number];
export type ParallelGap = (typeof parallelGaps)[number];

/** 保留每格的空白状态与原始次序，列数和间距由整组控制。 */
export type ParallelLayout = { items: string[]; columns: ParallelColumns | null; gap: ParallelGap; widths?: ParallelWidths };

/** 列宽按屏幕实际显示的列数分别保存。每组使用合计 100 的整数比例。 */
export type ParallelWidths = Partial<Record<ParallelColumns, number[]>>;

/** 忽略损坏的列宽，旧稿及无效数据仍使用等宽。 */
export function readParallelWidths(value: unknown): ParallelWidths | undefined {
  if (!value || typeof value !== "object") return;
  const widths: ParallelWidths = {};
  for (const count of parallelColumns) {
    const sizes = (value as Record<number, unknown>)[count];
    if (Array.isArray(sizes) && sizes.length === count && sizes.every((size) => Number.isInteger(size) && size >= 8)
      && sizes.reduce((sum, size) => sum + size, 0) === 100) widths[count] = sizes;
  }
  return Object.keys(widths).length ? widths : undefined;
}

/** 使用整数权重生成共享轨道样式，间距由 CSS 网格独立计算。 */
export function parallelTrackTemplate(sizes: number[]) {
  return sizes.map((size) => `minmax(0, ${size}fr)`).join(" ");
}

/** 编辑器与纸面共用间距和各列数下的轨道比例。 */
export function parallelGridStyle(settings: { gap: ParallelGap; widths?: ParallelWidths }) {
  const style: Record<string, string> = { "--parallel-gap": `${settings.gap}px` };
  for (const count of parallelColumns) {
    const sizes = settings.widths?.[count];
    if (sizes) style[`--parallel-tracks-${count}`] = parallelTrackTemplate(sizes);
  }
  return style;
}

/** 兼容无排版设置的原稿，将手工编辑的数值限制在菜单支持的档位。 */
export function parallelLayoutSettings(attrs?: { columns?: unknown; gap?: unknown } | null) {
  return {
    columns: parallelColumns.find((value) => value === attrs?.columns) ?? null,
    gap: parallelGaps.find((value) => value === attrs?.gap) ?? 16,
  };
}

/** 解析围栏正文，无法读取的内容交给普通代码块渲染。 */
export function readParallelLayout(source: string): ParallelLayout | undefined {
  try {
    const data = JSON.parse(source);
    if (!Array.isArray(data?.items) || !data.items.length || !data.items.every((item: unknown) => typeof item === "string")) return;
    const widths = readParallelWidths(data.widths);
    return { ...parallelLayoutSettings(data), ...(widths && { widths }), items: data.items };
  } catch {
    return;
  }
}

/** 用多行 JSON 保留空单元格和技能条内部的 Markdown 围栏。 */
export function formatParallelLayout(items: string[], attrs?: { columns?: unknown; gap?: unknown; widths?: unknown } | null) {
  const { columns, gap } = parallelLayoutSettings(attrs);
  return ["```" + parallelLayoutLanguage, JSON.stringify({ columns, gap, widths: readParallelWidths(attrs?.widths), items }, null, 2), "```"].join("\n");
}

/** 只更新纸面命中的完整围栏；如果原稿偏移或内容已变，保留较新的原稿。 */
export function replaceParallelWidths(markdown: string, { start, fence, body, count, sizes }: {
  start: number;
  fence: string;
  body: string;
  count: ParallelColumns;
  sizes: number[];
}) {
  if (start < 0 || !fence || markdown.slice(start, start + fence.length) !== fence) return null;
  const leading = /^ {0,3}(`{3,}|~{3,})[ \t]*moge-parallel-v1[ \t]*\r?\n/.exec(fence);
  if (!leading) return null;
  const layout = readParallelLayout(body);
  if (!layout) return null;
  const widths = readParallelWidths({ ...layout.widths, [count]: sizes });
  if (!widths?.[count]) return null;
  const eol = leading[0].endsWith("\r\n") ? "\r\n" : "\n";
  const replacement = formatParallelLayout(layout.items, { ...layout, widths }).replace(/\n/g, eol);
  return markdown.slice(0, start) + replacement + markdown.slice(start + fence.length);
}
