import { Fragment, type ResolvedPos } from "@tiptap/pm/model";
import { Selection as ProseMirrorSelection, type Transaction } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import { resumeHeaderMarker } from "@/features/resume/markdown/section-column";
import { chooseColumnSplit, columnContentDepth } from "./column-content";

/** 将选区覆盖的完整顶层块分入独立左右栏，保留章节顺序、节点格式及成对的左右布局。 */
export function assignSelectionToColumns(tr: Transaction): boolean {
  const { doc, selection } = tr;
  if (selection.empty || selection instanceof CellSelection) return false;
  const from = layoutBoundary(selection.$from, 0);
  const to = layoutBoundary(selection.$to, 0);
  if (from >= to) return false;
  const range = doc.resolve(from).blockRange(doc.resolve(to), (node) => node === doc);
  if (!range) return false;

  let { start, end, startIndex, endIndex } = range;
  // 选区碰到成对旧布局的外边缘时补齐另一侧，防止一半留在双栏外。
  const leftNeighbor = doc.maybeChild(startIndex - 1);
  const first = doc.maybeChild(startIndex);
  if (leftNeighbor?.type.name === "layoutBlock" && leftNeighbor.attrs.side === "left"
    && first?.type.name === "layoutBlock" && first.attrs.side === "right") {
    start -= leftNeighbor.nodeSize;
    startIndex--;
  }
  const rightNeighbor = doc.maybeChild(endIndex);
  const last = doc.maybeChild(endIndex - 1);
  if (last?.type.name === "layoutBlock" && last.attrs.side === "left"
    && rightNeighbor?.type.name === "layoutBlock" && rightNeighbor.attrs.side === "right") {
    end += rightNeighbor.nodeSize;
    endIndex++;
  }
  const blocks = doc.content.cut(start, end).content;
  // 已有双栏不能嵌套，只选中布局内部时也不自动移动整个容器。
  if (blocks.some((block) => ["twoColumnBlock", "flowColumnBlock"].includes(block.type.name))) return false;
  if ([selection.$from, selection.$to].some(($pos) => $pos.depth > 0 && $pos.node(1).type.name === "layoutBlock")) return false;
  let movable = true;
  doc.nodesBetween(start, end, (node) => {
    if (node.type.name === "imageUpload" || (node.type.name === "rawHtml" && String(node.attrs.raw).trim() === resumeHeaderMarker)) movable = false;
    return movable;
  });
  if (!movable) return false;

  const split = chooseColumnSplit(blocks.map((block, index) => {
    const next = blocks[index + 1];
    const heading = block.type.name === "heading" ? Number(block.attrs.level) : undefined;
    return {
      // 用内容量粗估版面，不依赖当前编辑器宽度或字体渲染。
      weight: 24 + block.nodeSize,
      heading,
      keepWithNext: heading !== undefined
        || (block.type.name === "layoutBlock" && block.attrs.side === "left"
          && next?.type.name === "layoutBlock" && next.attrs.side === "right"),
    };
  }));
  const { twoColumnLane, twoColumnBlock } = doc.type.schema.nodes;
  const left = twoColumnLane.createAndFill({ side: "left" }, blocks.slice(0, split));
  const right = twoColumnLane.createAndFill({ side: "right" }, blocks.slice(split));
  if (!left || !right) return false;
  const columns = twoColumnBlock.create(null, [left, right]);
  const replacement = Fragment.from(columns);
  if (!doc.canReplace(startIndex, endIndex, replacement)) return false;
  tr.replaceWith(start, end, replacement);
  tr.setSelection(ProseMirrorSelection.near(tr.doc.resolve(start + 2)));
  return true;
}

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

/** 将块首尾的光标移到块外，边界不能越过所在正文容器。 */
function layoutBoundary(position: ResolvedPos, parentDepth: number): number {
  if (position.depth === parentDepth) return position.pos;
  const start = position.before(parentDepth + 1);
  const end = position.after(parentDepth + 1);
  const distance = position.depth - parentDepth;
  if (position.pos === start + distance) return start;
  if (position.pos === end - distance) return end;
  return position.pos;
}

/** 将事务中的选区按实际内容行分到两栏，并保留富文本格式。无法安全转换时返回 false。 */
export function wrapSelectionInLayout(tr: Transaction): boolean {
  const { doc, selection } = tr;
  if (selection.empty || selection instanceof CellSelection) return false;
  const depth = columnContentDepth(selection.$from);
  const parentStart = selection.$from.start(depth);
  const parent = selection.$from.node(depth);
  // 只允许在当前栏内分配选区，不跨栏拆分，也不移动双栏容器本身。
  if (columnContentDepth(selection.$to) !== depth || selection.$to.start(depth) !== parentStart) return false;
  const from = layoutBoundary(selection.$from, depth);
  const to = layoutBoundary(selection.$to, depth);
  if (from >= to) return false;

  // 既有左右布局不能重复包裹，选中单元格里的部分内容也不能拆成多张表格。
  let canWrap = true;
  parent.nodesBetween(from - parentStart, to - parentStart, (node, offset) => {
    const pos = parentStart + offset;
    const partialTable = node.type.spec.tableRole === "table" && (pos < from || pos + node.nodeSize > to);
    if (["layoutBlock", "twoColumnBlock", "flowColumnBlock"].includes(node.type.name) || partialTable) canWrap = false;
    return canWrap;
  });
  if (!canWrap) return false;

  const $from = doc.resolve(from);
  const $to = doc.resolve(to);
  const start = $from.depth > depth ? $from.before(depth + 1) : from;
  const end = $to.depth > depth ? $to.after(depth + 1) : to;
  const { schema } = doc.type;
  const { layoutBlock, paragraph } = schema.nodes;
  const [leftContent, rightContent] = splitRichColumns(parent.content.cut(from - parentStart, to - parentStart));
  const left = layoutBlock.create({ side: "left" }, leftContent);
  const right = layoutBlock.create({ side: "right" }, rightContent ?? paragraph.create(null, schema.text("右侧内容")));

  // 只重建当前容器里两端被切开的块，并先校验截取后的列表等结构。
  const before = parent.content.cut(start - parentStart, from - parentStart);
  const after = parent.content.cut(to - parentStart, end - parentStart);
  const replacement = before.append(Fragment.fromArray([left, right])).append(after);
  try {
    parent.copy(replacement).check();
  } catch {
    return false;
  }
  tr.replaceWith(start, end, replacement);
  // 从右栏末尾向前查找有效光标位置，兼容段落、列表和整块节点。
  const rightEnd = start + before.size + left.nodeSize + right.nodeSize;
  tr.setSelection(ProseMirrorSelection.near(tr.doc.resolve(rightEnd), -1));
  return true;
}
