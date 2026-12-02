import type { Node } from "@tiptap/pm/model";

/** 润色和扩写可使用当前整份简历正文作为参考。 */
export function usesSelectionContext(improvement: string | undefined) {
  return improvement === "polish" || improvement === "expand";
}

/** 按原有顺序读取完整正文和标题，保留段落边界，跳过图片节点、链接地址和版式属性。 */
export function readResumeContext(doc: Node) {
  const blocks: string[] = [];
  doc.descendants((block) => {
    if (!block.isTextblock) return;
    const text = block.textBetween(0, block.content.size, "", (leaf) =>
      leaf.type.name === "hardBreak" ? "\n" : "",
    ).replace(/data:image\/[^\s"'<>]+/gi, "").trim();
    if (text) blocks.push(block.type.name === "heading" ? `## ${text}` : text);
    return false;
  });
  return blocks.join("\n\n");
}
