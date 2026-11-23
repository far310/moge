import { Fragment, type ResolvedPos } from "@tiptap/pm/model";
import { Selection as ProseMirrorSelection, type Transaction } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";

/** 记录相邻两行之间可切分的范围，可带上右栏有序列表的起始编号。 */
type ColumnBreak = { from: number; to: number; orderedStart?: number };

/** 在已截取的内容中识别段落、硬换行和同级列表项之间的分栏位置。 */
function splitRichColumns(content: Fragment): [Fragment, Fragment | null] {
  const breaks: ColumnBreak[] = [];
  content.forEach((block, offset) => {
    if (offset > 0) breaks.push({ from: offset, to: offset });
    if (block.type.name === "paragraph") {
      block.forEach((inline, inlineOffset) => {
        const from = offset + 1 + inlineOffset;
        if (inline.type.name === "hardBreak" && inlineOffset > 0 && inlineOffset + inline.nodeSize < block.content.size) {
          breaks.push({ from, to: from + inline.nodeSize });
        }
      });
    } else if (["bulletList", "orderedList", "taskList"].includes(block.type.name)) {
      block.forEach((_item, itemOffset, index) => {
        if (index === 0) return;
        const boundary = offset + 1 + itemOffset;
        const orderedStart = block.type.name === "orderedList" ? block.attrs.start + index : undefined;
        breaks.push({ from: boundary, to: boundary, orderedStart });
      });
    }
  });

  // N 个切分点对应 N+1 行，取中间切分点，奇数行由左栏多保留一行。
  const split = breaks[Math.floor(breaks.length / 2)];
  if (!split) return [content, null];
  let right = content.cut(split.to);
  if (split.orderedStart !== undefined && right.firstChild) {
    const list = right.firstChild;
    right = right.replaceChild(0, list.type.create({ ...list.attrs, start: split.orderedStart }, list.content, list.marks));
  }
  return [content.cut(0, split.from), right];
}

/** 将恰好落在块首尾的文本位置移到块外，避免切出只有包装节点的空段。 */
function layoutBoundary(position: ResolvedPos): number {
  if (position.depth === 0) return position.pos;
  const start = position.before(1);
  const end = position.after(1);
  if (position.pos === start + position.depth) return start;
  if (position.pos === end - position.depth) return end;
  return position.pos;
}

/** 将事务中的选区按实际内容行分到两栏，并保留富文本格式。无法安全转换时返回 false。 */
export function wrapSelectionInLayout(tr: Transaction): boolean {
  const { doc, selection } = tr;
  if (selection.empty || selection instanceof CellSelection) return false;
  const from = layoutBoundary(selection.$from);
  const to = layoutBoundary(selection.$to);
  if (from >= to) return false;

  // 既有双栏不能嵌套，选中单元格里的部分内容也不能拆成多张表格。
  let canWrap = true;
  doc.nodesBetween(from, to, (node, pos) => {
    const partialTable = node.type.spec.tableRole === "table" && (pos < from || pos + node.nodeSize > to);
    if (node.type.name === "layoutBlock" || partialTable) canWrap = false;
    return canWrap;
  });
  if (!canWrap) return false;

  const $from = doc.resolve(from);
  const $to = doc.resolve(to);
  const start = $from.depth ? $from.before(1) : from;
  const end = $to.depth ? $to.after(1) : to;
  const { schema } = doc.type;
  const { layoutBlock, paragraph } = schema.nodes;
  const [leftContent, rightContent] = splitRichColumns(doc.content.cut(from, to));
  const left = layoutBlock.create({ side: "left" }, leftContent);
  const right = layoutBlock.create({ side: "right" }, rightContent ?? paragraph.create(null, schema.text("右侧内容")));

  // 双栏是顶层块。只重建两端被切开的块，并在修改事务前校验截取后的列表等结构。
  const before = doc.content.cut(start, from);
  const after = doc.content.cut(to, end);
  const replacement = before.append(Fragment.fromArray([left, right])).append(after);
  try {
    doc.copy(replacement).check();
  } catch {
    return false;
  }
  tr.replaceWith(start, end, replacement);
  // 从右栏末尾向前查找有效光标位置，兼容段落、列表和整块节点。
  const rightEnd = start + before.size + left.nodeSize + right.nodeSize;
  tr.setSelection(ProseMirrorSelection.near(tr.doc.resolve(rightEnd), -1));
  return true;
}
