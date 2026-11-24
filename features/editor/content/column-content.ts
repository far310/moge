import type { Node as ProseMirrorNode, ResolvedPos } from "@tiptap/pm/model";

/** 按正文量选择分界，优先在最高层级的可用标题前切分；没有合适的分界则全部放左栏。 */
export function chooseColumnSplit(blocks: readonly { weight: number; heading?: number; keepWithNext?: boolean }[]) {
  const midpoint = blocks.reduce((sum, block) => sum + block.weight, 0) / 2;
  let split = blocks.length;
  let bestLevel = Infinity;
  let bestDistance = Infinity;
  let leftWeight = 0;
  for (let index = 1; index < blocks.length; index++) {
    const previous = blocks[index - 1];
    leftWeight += previous.weight;
    if (previous.keepWithNext) continue;
    const level = blocks[index].heading ?? Infinity;
    const distance = Math.abs(leftWeight - midpoint);
    if (level < bestLevel || (level === bestLevel && distance < bestDistance)) {
      split = index;
      bestLevel = level;
      bestDistance = distance;
    }
  }
  return split;
}

/** 获取顶层双栏内的正文容器深度；普通正文和旧左右布局返回 0。 */
export function columnContentDepth(position: ResolvedPos) {
  if (position.depth >= 1 && position.node(1).type.name === "flowColumnBlock") return 1;
  if (position.depth >= 2 && position.node(1).type.name === "twoColumnBlock"
    && position.node(2).type.name === "twoColumnLane") return 2;
  return 0;
}

/** 返回当前正文块之后的插入位置，在双栏内保留当前栏，不改变普通正文的块级插入。 */
export function afterEditorContentBlock(position: ResolvedPos) {
  const depth = columnContentDepth(position) + 1;
  return position.depth >= depth ? position.after(depth) : position.pos;
}

/** 遍历顶层正文及其中双栏的直接正文容器；start 是各容器内容的绝对起点。 */
export function forEachEditorContent(doc: ProseMirrorNode, visit: (parent: ProseMirrorNode, start: number) => void) {
  visit(doc, 0);
  doc.forEach((node, from) => {
    if (node.type.name === "flowColumnBlock") visit(node, from + 1);
    else if (node.type.name === "twoColumnBlock") node.forEach((lane, offset) => visit(lane, from + offset + 2));
  });
}
