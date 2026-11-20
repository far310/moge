import { z } from "zod";
import { resumeMarkdownLimit } from "./image";

/** 富表格使用版本化围栏；只允许预定义的布局属性和 Markdown 正文。 */
export const resumeTableLanguage = "moge-table-v1";
export const tableHorizontalAlignments = ["left", "center", "right"] as const;
export const tableVerticalAlignments = ["top", "middle", "bottom"] as const;
export const tableCellColors = [
  { label: "红色", value: "#fee2e2" },
  { label: "橙色", value: "#ffedd5" },
  { label: "黄色", value: "#fef3c7" },
  { label: "绿色", value: "#dcfce7" },
  { label: "青色", value: "#ccfbf1" },
  { label: "蓝色", value: "#dbeafe" },
  { label: "紫色", value: "#ede9fe" },
  { label: "灰色", value: "#f1f5f9" },
] as const;

const cellSchema = z.object({
  markdown: z.string(),
  header: z.literal(true).optional(),
  colspan: z.number().int().min(1).max(1000).optional(),
  rowspan: z.number().int().min(1).max(1000).optional(),
  colwidth: z.array(z.number().int().min(0).max(4096)).max(1000).optional(),
  align: z.enum(tableHorizontalAlignments).optional(),
  verticalAlign: z.enum(tableVerticalAlignments).optional(),
  background: z.string().regex(/^#[\da-f]{6}$/i).optional(),
});
const tableSchema = z.array(z.array(cellSchema).max(1000)).min(1);

/** 表格单元格的可移植内容，按实际行列而非重复填充跨格。 */
export type ResumeTableCell = z.infer<typeof cellSchema>;

/** 读取围栏并校验网格完整性，避免手改源码产生不规则或越界的跨格。 */
export function readResumeTable(value: string): ResumeTableCell[][] | null {
  if (value.length > resumeMarkdownLimit) return null;
  try {
    const result = tableSchema.safeParse(JSON.parse(value));
    if (!result.success) return null;
    const rows = result.data;
    const width = rows[0].reduce((sum, cell) => sum + (cell.colspan ?? 1), 0);
    if (!width || width > 1000 || width * rows.length > resumeMarkdownLimit) return null;
    const endRows = new Array<number>(width).fill(0);
    for (const [y, row] of rows.entries()) {
      let x = 0;
      for (const cell of row) {
        while (endRows[x] > y) x++;
        const end = x + (cell.colspan ?? 1);
        const endRow = y + (cell.rowspan ?? 1);
        if (end > width || endRow > rows.length || (cell.colwidth && cell.colwidth.length !== end - x)) return null;
        while (x < end) {
          if (endRows[x] > y) return null;
          endRows[x++] = endRow;
        }
      }
      if (endRows.some((endRow) => endRow <= y)) return null;
    }
    return rows;
  } catch {
    return null;
  }
}

/** HTML 粘贴和 Markdown 渲染共用颜色校验，避免把任意 CSS 写入单元格。 */
export function readTableBackground(value: unknown): string | null {
  return typeof value === "string" && /^#[\da-f]{6}$/i.test(value) ? value.toLowerCase() : null;
}
