import { Fragment, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import {
  CellSelection,
  TableMap,
  cellAround,
  findTable,
} from "@tiptap/pm/tables";
import type { Editor } from "@tiptap/react";

/** 菜单操作范围：整行、整列或原有单元格选区。 */
export type TableToolScope = "row" | "column" | "cell";

/** 从文档位置读取活动单元格和所属表格，悬停和触屏点击共用。 */
export function readTableTarget(editor: Editor, position?: number) {
  const { doc, selection } = editor.state;
  const cell =
    position !== undefined
      ? doc.resolve(position)
      : selection instanceof CellSelection
        ? selection.$headCell
        : selection instanceof TextSelection
          ? cellAround(selection.$head)
          : null;
  const table = cell && findTable(cell);
  if (
    !cell ||
    !table ||
    !["cell", "header_cell"].includes(cell.nodeAfter?.type.spec.tableRole)
  )
    return null;
  const map = TableMap.get(table.node);
  const rect = map.findCell(cell.pos - table.start);
  return {
    ...rect,
    cell: cell.pos,
    pos: table.pos,
    start: table.start,
    table: table.node,
    map,
  };
}

/** 交互中记录的不可变表格节点与逻辑网格。 */
export type TableTarget = NonNullable<ReturnType<typeof readTableTarget>>;

/** 在真正执行前核对目标表，关闭协作修改后位置失效的菜单。 */
export function isLiveTable(editor: Editor, target: TableTarget) {
  return (
    !editor.isDestroyed &&
    editor.isEditable &&
    editor.state.doc.nodeAt(target.pos) === target.table
  );
}

/** 点击把手建立真实 CellSelection，菜单、颜色及清空操作共享范围。 */
export function selectTableScope(
  editor: Editor,
  target: TableTarget,
  scope: TableToolScope,
) {
  if (!isLiveTable(editor, target)) return null;
  const { doc, selection } = editor.state;
  const $cell = doc.resolve(target.cell);
  const range =
    scope === "row"
      ? CellSelection.rowSelection($cell)
      : scope === "column"
        ? CellSelection.colSelection($cell)
        : selection instanceof CellSelection &&
            selection.$headCell.pos === target.cell
          ? selection
          : new CellSelection($cell);
  if (!range.eq(selection))
    editor.view.dispatch(editor.state.tr.setSelection(range));
  return range;
}

/** 选中新增边缘行列的第一格，纸面操作保留当前面板的焦点。 */
export function extendTableEdge(
  editor: Editor,
  target: TableTarget,
  scope: "row" | "column",
  focus = true,
) {
  if (!isLiveTable(editor, target)) return;
  const { map, start } = target;
  const relativeCell =
    scope === "row"
      ? map.map[(map.height - 1) * map.width]
      : map.map[map.width - 1];
  const chain = editor
    .chain()
    .setCellSelection({ anchorCell: start + relativeCell });
  if (!(scope === "row" ? chain.addRowAfter() : chain.addColumnAfter()).run())
    return;
  const updated = editor.state.doc.nodeAt(target.pos);
  if (updated?.type !== target.table.type) return;
  const nextMap = TableMap.get(updated);
  const inserted =
    scope === "row"
      ? nextMap.map[(nextMap.height - 1) * nextMap.width]
      : nextMap.map[nextMap.width - 1];
  const transaction = editor.state.tr;
  transaction.setSelection(CellSelection.create(transaction.doc, start + inserted));
  editor.view.dispatch(focus ? transaction.scrollIntoView() : transaction);
  if (focus) editor.view.focus();
}

/** 将纸面列宽写入每个单元格占用的逻辑列，合并和跨行单元格共用同一组列宽。 */
export function setTableColumnWidths(editor: Editor, target: TableTarget, widths: number[]) {
  if (!isLiveTable(editor, target) || widths.length !== target.map.width) return;
  const transaction = editor.state.tr;
  for (const offset of new Set(target.map.map)) {
    const { left, right } = target.map.findCell(offset);
    const position = target.start + offset;
    const cell = transaction.doc.nodeAt(position);
    if (cell) transaction.setNodeMarkup(position, undefined, { ...cell.attrs, colwidth: widths.slice(left, right) });
  }
  if (transaction.docChanged) editor.view.dispatch(transaction);
}

/** 识别标准首行表头，保留其位置，避免排序时混入正文记录。 */
export function hasTableHeader(target: TableTarget) {
  return (
    !!target.table.firstChild &&
    target.table.firstChild.content.content.every(
      (cell) => cell.type.spec.tableRole === "header_cell",
    )
  );
}

/** 在无纵向合并的表格中对数据行稳定排序，整行移动以保留记录关联。 */
export function sortTableRows(
  editor: Editor,
  target: TableTarget,
  direction: 1 | -1,
) {
  if (!isLiveTable(editor, target) || !canSortTable(target)) return;
  const rows = target.table.content.content;
  const first = hasTableHeader(target) ? 1 : 0;
  const collator = new Intl.Collator("zh-CN", {
    numeric: true,
    sensitivity: "base",
  });
  const key = (row: ProseMirrorNode, index: number) => {
    const cell = target.table.nodeAt(
      target.map.map[index * target.map.width + target.left],
    );
    return (cell ?? row).textContent.trim();
  };
  const sorted = rows
    .slice(first)
    .map((row, index) => ({ row, text: key(row, first + index) }));
  sorted.sort((a, b) =>
    a.text && b.text
      ? collator.compare(a.text, b.text) * direction
      : Number(!a.text) - Number(!b.text),
  );
  const replacement = target.table.copy(
    Fragment.fromArray([
      ...rows.slice(0, first),
      ...sorted.map(({ row }) => row),
    ]),
  );
  if (replacement.eq(target.table)) return;
  const transaction = editor.state.tr.replaceWith(
    target.pos,
    target.pos + target.table.nodeSize,
    replacement,
  );
  const map = TableMap.get(replacement);
  const $cell = transaction.doc.resolve(target.start + map.map[target.left]);
  editor.view.dispatch(
    transaction.setSelection(CellSelection.colSelection($cell)),
  );
  editor.view.focus();
}

/** 纵向合并关联了同一记录的多行，整行排序会破坏该关联。 */
export function canSortTable(target: TableTarget) {
  return (
    target.map.height - Number(hasTableHeader(target)) > 1 &&
    target.table.content.content.every((row) =>
      row.content.content.every((cell) => cell.attrs.rowspan === 1),
    )
  );
}
