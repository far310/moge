import { Extension, type JSONContent } from "@tiptap/core";
import { Table, TableKit } from "@tiptap/extension-table";
import {
  readResumeTable,
  readTableBackground,
  resumeTableLanguage,
  tableHorizontalAlignments,
  tableVerticalAlignments,
  type ResumeTableCell,
} from "@/features/resume/markdown/table";

/** 为普通单元格和表头增加校验过的布局属性，沿用官方水平对齐属性。 */
const ResumeCellAppearance = Extension.create({
  name: "resumeCellAppearance",
  addGlobalAttributes() {
    return [{
      types: ["tableCell", "tableHeader"],
      attributes: {
        verticalAlign: {
          default: null,
          parseHTML: (element) => tableVerticalAlignments.find((value) => value === element.dataset.resumeCellVerticalAlign) ?? null,
          renderHTML: ({ verticalAlign }) => tableVerticalAlignments.includes(verticalAlign)
            ? { "data-resume-cell-vertical-align": verticalAlign, style: `vertical-align: ${verticalAlign}` } : {},
        },
        background: {
          default: null,
          parseHTML: (element) => readTableBackground(element.dataset.resumeCellBackground),
          renderHTML: ({ background }) => {
            const color = readTableBackground(background);
            return color ? { "data-resume-cell-background": color, style: `background-color: ${color}` } : {};
          },
        },
      },
    }];
  },
});

/** 只有对齐一致、没有跨度及额外样式的常规表格可完整往返 GFM。 */
function canUseGfm(rows: JSONContent[][]) {
  const header = rows[0];
  return !!header?.length && rows.every((row, y) => row.length === header.length && row.every((cell, x) => {
    const { colspan, rowspan, colwidth, align, verticalAlign, background } = cell.attrs ?? {};
    const paragraph = cell.content?.[0];
    return cell.type === (y === 0 ? "tableHeader" : "tableCell") &&
      (colspan ?? 1) === 1 && (rowspan ?? 1) === 1 && !colwidth?.some(Boolean) &&
      !verticalAlign && !background && (align ?? null) === (header[x].attrs?.align ?? null) &&
      cell.content?.length === 1 && paragraph?.type === "paragraph" && !paragraph.attrs?.textAlign &&
      // 官方 GFM 写出器会合并连续空格、制表符及不换行空格，改用现有无损表格围栏。
      !paragraph.content?.some((child) => child.type === "hardBreak" || /\s{2,}|[^\S ]/u.test(child.text ?? ""));
  }));
}

/** 继续用官方表格实现编辑，仅扩充 Markdown 序列化。 */
const ResumeTable = Table.extend({
  renderMarkdown(node, helpers, context) {
    const rows = (node.content ?? []).map((row) => row.content ?? []);
    if (canUseGfm(rows)) return this.parent?.(node, helpers, context) ?? "";
    const records = rows.map((row) => row.map((cell): ResumeTableCell => {
      const attrs = cell.attrs ?? {};
      return {
        markdown: helpers.renderChildren(cell.content ?? [], "\n\n"),
        header: cell.type === "tableHeader" ? true : undefined,
        colspan: attrs.colspan > 1 ? attrs.colspan : undefined,
        rowspan: attrs.rowspan > 1 ? attrs.rowspan : undefined,
        colwidth: attrs.colwidth?.some(Boolean) ? attrs.colwidth : undefined,
        align: tableHorizontalAlignments.find((value) => value === attrs.align),
        verticalAlign: tableVerticalAlignments.find((value) => value === attrs.verticalAlign),
        background: readTableBackground(attrs.background) ?? undefined,
      };
    }));
    // 每行单独保存，便于在源码模式定位表格内容；JSON 转义使内部 Markdown 不会越过围栏。
    return `\`\`\`${resumeTableLanguage}\n[\n${records.map((row) => JSON.stringify(row)).join(",\n")}\n]\n\`\`\``;
  },
});

/** 将合法的表格围栏读回官方节点。无效围栏交给普通代码块，可在源码里修正。 */
const ResumeTableMarkdown = Extension.create({
  name: "resumeTableMarkdown",
  markdownTokenizer: {
    name: "resumeTableMarkdown",
    level: "block",
    start: (source) => source.indexOf(`\`\`\`${resumeTableLanguage}\n`),
    tokenize(source, _tokens, lexer) {
      const match = /^```moge-table-v1[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*(?=\r?\n|$)/.exec(source);
      if (!match) return;
      const rows = readResumeTable(match[1]);
      if (!rows) return;
      return {
        type: "resumeTableMarkdown",
        raw: match[0],
        rows: rows.map((row) => row.map(({ markdown, header, ...attrs }) => ({
          header, attrs, tokens: lexer.blockTokens(markdown),
        }))),
      };
    },
  },
  parseMarkdown(token, helpers) {
    const rows: { header?: boolean; attrs: Omit<ResumeTableCell, "markdown" | "header">; tokens: NonNullable<typeof token.tokens> }[][] = token.rows;
    return helpers.createNode("table", undefined, rows.map((row) => helpers.createNode("tableRow", undefined, row.map((cell) => {
      const content = helpers.parseChildren(cell.tokens);
      return helpers.createNode(cell.header ? "tableHeader" : "tableCell", cell.attrs, content.length ? content : [{ type: "paragraph" }]);
    }))));
  },
});

/** 保证可视化编辑、协作和 Markdown 投影读取同一套表格节点。 */
export function resumeTableExtensions(resizable = false) {
  return [TableKit.configure({ table: false }), ResumeTable.configure({ resizable }), ResumeCellAppearance, ResumeTableMarkdown];
}
