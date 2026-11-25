import { Node, mergeAttributes, type Editor } from "@tiptap/core";
import { Fragment, type Node as ProseMirrorNode, type ResolvedPos } from "@tiptap/pm/model";
import { resumeMarkdownLimit } from "@/features/resume/markdown/image";
import { Selection, type Transaction } from "@tiptap/pm/state";
import {
  formatParallelLayout, parallelGridStyle, parallelLayoutSettings, readParallelLayout, readParallelWidths,
} from "@/features/resume/markdown/parallel-layout";

/** 并排单元格复用正文段落和技能条类型，保持文本选区和技能控件可就地编辑。 */
export const ParallelLayoutNode = Node.create({
  name: "parallelBlock",
  group: "block",
  content: "(paragraph | skillProgress)+",
  defining: true,
  addAttributes() {
    return { columns: { default: null }, gap: { default: 16 }, widths: { default: null } };
  },
  parseHTML() {
    return [{
      tag: "div[data-parallel-container]",
      contentElement: "[data-parallel]",
      getAttrs: (element) => {
        const grid = element.querySelector<HTMLElement>(":scope > [data-parallel]");
        const settings = parallelLayoutSettings({ columns: Number(grid?.dataset.parallelColumns), gap: Number(grid?.dataset.parallelGap) });
        try {
          return { ...settings, widths: readParallelWidths(JSON.parse(grid?.dataset.parallelWidths ?? "null")) ?? null };
        } catch {
          return settings;
        }
      },
    }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, {
      "data-parallel-container": "",
      class: "resume-parallel-container",
    }), ["div", parallelGridAttributes(node.attrs), 0]];
  },
  markdownTokenizer: {
    name: "parallelBlock",
    level: "block",
    start: (source) => source.search(/^```moge-parallel-v1[ \t]*\r?$/m),
    tokenize(source, _tokens, lexer) {
      const match = /^```moge-parallel-v1[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*(?:\r?\n|$)/.exec(source);
      const layout = match && readParallelLayout(match[1]);
      if (!match || !layout) return;
      return {
        type: "parallelBlock", raw: match[0], columns: layout.columns, gap: layout.gap, widths: layout.widths,
        items: layout.items.map((text) => ({ text, tokens: lexer.blockTokens(text) })),
      };
    },
  },
  parseMarkdown(token, helpers) {
    const items = token.items as { text: string; tokens: NonNullable<typeof token.tokens> }[];
    const attrs = { ...parallelLayoutSettings({ columns: token.columns, gap: token.gap }), widths: token.widths ?? null };
    return helpers.createNode("parallelBlock", attrs, items.map(({ text, tokens }) => {
      const children = helpers.parseChildren(tokens);
      if (children.length === 1 && ["paragraph", "skillProgress"].includes(children[0].type ?? "")) return children[0];
      // 手工写入无法单独编入一格的内容时，保留源码文字以便直接修订。
      return helpers.createNode("paragraph", {}, text ? [{ type: "text", text }] : []);
    }));
  },
  renderMarkdown(node, helpers) {
    return formatParallelLayout(node.content?.map((item) => helpers.renderChildren([item])) ?? [], node.attrs);
  },
});

/** 编辑节点和序列化 HTML 使用同样的网格属性，手工样式只接受已校验的整数。 */
export function parallelGridAttributes(attrs: ProseMirrorNode["attrs"]) {
  const { columns, gap } = parallelLayoutSettings(attrs);
  const widths = readParallelWidths(attrs.widths);
  return {
    class: "resume-parallel-layout",
    "data-parallel": "",
    "data-parallel-columns": columns,
    "data-parallel-gap": gap,
    "data-parallel-widths": widths ? JSON.stringify(widths) : null,
    style: Object.entries(parallelGridStyle({ gap, widths })).map(([key, value]) => `${key}: ${value}`).join("; "),
  };
}

/** 普通正文与技能进度条可作为单元格。 */
export function isParallelItem(node: ProseMirrorNode) {
  return node.type.name === "paragraph" || node.type.name === "skillProgress";
}

/** 查找光标所在的并排组深度，块选区和文字选区使用相同的边界。 */
export function parallelDepth(position: ResolvedPos) {
  for (let depth = position.depth; depth > 0; depth--) {
    if (position.node(depth).type.name === "parallelBlock") return depth;
  }
  return 0;
}

/** 将同一容器的完整选区编为等宽格；仅有光标时插入两个可编辑空格。 */
function insertParallelLayout(tr: Transaction) {
  const { doc, selection } = tr;
  const { $from, $to } = selection;
  if (parallelDepth($from) || parallelDepth($to)) return false;
  const { parallelBlock, paragraph } = doc.type.schema.nodes;
  const containers = ["doc", "twoColumnLane", "flowColumnBlock", "layoutBlock"];
  const range = $from.blockRange($to, (node) => containers.includes(node.type.name));
  if (!range) return false;

  let { start, end, startIndex, endIndex } = range;
  const items: ProseMirrorNode[] = [];
  if (selection.empty) {
    const current = range.parent.maybeChild(startIndex);
    if (current?.type !== paragraph || current.content.size) {
      start = end;
      startIndex = endIndex;
    }
    items.push(paragraph.create(), paragraph.create());
  } else {
    for (let index = startIndex; index < endIndex; index++) items.push(range.parent.child(index));
    if (!items.length || items.some((item) => !isParallelItem(item))) return false;
    if (items.length === 1) items.push(paragraph.create());
  }
  const node = parallelBlock.create(null, items);
  if (!range.parent.canReplace(startIndex, endIndex, Fragment.from(node))) return false;
  tr.replaceWith(start, end, node);
  tr.setSelection(Selection.near(tr.doc.resolve(start + 1))).scrollIntoView();
  return true;
}

/** 工具栏与块菜单共用选区转换，超出原稿上限时不提交事务。 */
export function applyParallelLayout(editor: Editor, notice: (message: string) => void) {
  if (!editor.isEditable || !editor.markdown) return;
  const tr = editor.state.tr;
  if (!insertParallelLayout(tr)) {
    notice("请选择同一层的正文或技能进度条，或在并排布局外插入");
    return;
  }
  if (editor.markdown.serialize(tr.doc.toJSON()).length > resumeMarkdownLimit) {
    notice("插入并排布局后会超过简历内容上限");
    return;
  }
  editor.view.dispatch(tr);
  editor.view.focus();
}
