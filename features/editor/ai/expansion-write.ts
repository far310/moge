import { Fragment, type Mark, type Node, type ResolvedPos } from "@tiptap/pm/model";

/** 扩写的插入位置和节点由编辑器决定，供预览、可视化写回和源码校验共用。 */
type ExpansionInsertion = {
  kind: "inline" | "paragraph" | "listItems";
  pos: number;
  content: Fragment;
};

/** 为追加到同一段的句子补上句界，英文句子之间保留空格。 */
function expansionSuffix(block: Node, text: string) {
  const original = block.textContent.trimEnd();
  if (!original || /[。！？]$/.test(original)) return text;
  if (/[.!?…]$/.test(original)) return " " + text;
  const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text);
  return (cjk ? "。" : ". ") + text;
}

/** 继承整段正文共有的样式，避开关键词的局部强调以及链接、代码等特定语义。 */
function paragraphMarks(paragraph: Node): readonly Mark[] {
  let common: readonly Mark[] | undefined;
  paragraph.forEach((child) => {
    if (!child.text?.trim()) return;
    common = common
      ? common.filter((mark) => mark.isInSet(child.marks))
      : child.marks.filter((mark) => !["link", "code", "subscript", "superscript"].includes(mark.type.name));
  });
  return common ?? [];
}

/** 以当前文字块决定扩写格式，列表按句新增同级项，段落沿用其共有的文字样式。 */
export function planExpansion($target: ResolvedPos, additions: readonly string[]): ExpansionInsertion | null {
  if (!additions.length) return null;
  const { parent, depth, doc } = $target;
  const schema = doc.type.schema;
  if (parent.type.name === "heading") {
    const $after = doc.resolve($target.after());
    const { paragraph } = schema.nodes;
    if (!$after.parent.canReplaceWith($after.index(), $after.index(), paragraph)) return null;
    const content = paragraph.create({ textAlign: parent.attrs.textAlign }, schema.text(additions.join(" ")));
    return { kind: "paragraph", pos: $after.pos, content: Fragment.from(content) };
  }
  if (parent.type.name !== "paragraph") return null;

  const marks = paragraphMarks(parent);
  const item = $target.node(depth - 1);
  if (item.type.name === "listItem" || item.type.name === "taskItem") {
    const $after = doc.resolve($target.after(depth - 1));
    // 新任务项使用默认的未勾选状态，原项的嵌套内容和完成状态都保留。
    const rows = additions.map((text) => item.type.create(null, parent.copy(Fragment.from(schema.text(text, marks)))));
    const content = Fragment.fromArray(rows);
    if (!$after.parent.canReplace($after.index(), $after.index(), content)) return null;
    return { kind: "listItems", pos: $after.pos, content };
  }
  const suffix = schema.text(expansionSuffix(parent, additions.join(" ")), marks);
  return { kind: "inline", pos: $target.end(), content: Fragment.from(suffix) };
}
