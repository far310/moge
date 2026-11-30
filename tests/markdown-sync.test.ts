import { describe, expect, it } from "vitest";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import { EditorState as SourceState } from "@codemirror/state";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { replaceInlineParts, readTextSelection } from "@/components/business/editor/v2/template/simple-inline-ai-target";
import { readSelectionParts } from "@/features/editor/ai/selection-parts";
import { markdownSelectionChanges, preservesMarkdownSelectionStructure, readMarkdownSelection } from "@/features/editor/ai/markdown-selection";
import { prepareDocumentTranslation } from "@/features/resume/translation/translate-document";
import { documentSchema, markdownManager } from "../features/editor/collaboration/collaboration-schema";
import {
  markdownTransaction,
  normalizeMarkdownDocument,
} from "../features/editor/content/markdown-sync";

const schema = documentSchema();
const manager = markdownManager();
const parse = (markdown: string) =>
  schema.nodeFromJSON(manager.parse(markdown));

describe("Markdown 文档同步", () => {
  /** 任意选区的文字按编号映射到原位置，其间的段落、换行和样式不参与替换。 */
  it("应用跨块 AI 建议时保留换行、列表编号、粗体和内容边界", () => {
    const doc = parse('视觉项目<br/>继续\n\n7. <span data-resume-list="A"></span>负责 **产品设计** 的改版');
    const state = EditorState.create({ doc, selection: TextSelection.between(doc.resolve(1), doc.resolve(doc.content.size)) });
    const selected = readTextSelection({ state });
    expect(selected).not.toBeNull();
    const request = { ...selected!, mode: "selection", action: { improvement: "polish" } } as const;
    expect(request.blocks?.flat().map(({ text }) => text)).toEqual(["视觉项目", "继续", "负责", "产品设计", "的改版"]);
    const proposals = ["视觉设计", "续写", "主导", "交互体验", "的升级"].map((text, id) => ({ id, text }));
    const values = readSelectionParts(request.blocks!, JSON.stringify(proposals.reverse()));
    expect(values).toBeTruthy();
    const docAfter = replaceInlineParts(state.tr, request, values!).doc;
    expect(docAfter.eq(parse('视觉设计<br/>续写\n\n7. <span data-resume-list="A"></span>主导 **交互体验** 的升级'))).toBe(true);
    expect(readSelectionParts(request.blocks!, JSON.stringify([...proposals.slice(0, -1), proposals[0]]))).toBeNull();
  });

  /** 表格框选的位置可能不连续，文字更新后仍保留合并单元格和旁边未选择的内容。 */
  it("应用表格框选建议时保留合并和未选中列", () => {
    const cell = (text: string, colspan = 1) => schema.nodes.tableCell.create({ colspan }, schema.nodes.paragraph.create(null, schema.text(text)));
    const row = (label: string, right: string) => schema.nodes.tableRow.create(null, [cell(label, 2), cell(right)]);
    const table = schema.nodes.table.create(null, [row("第一行", "右上"), row("第二行", "右下")]);
    const doc = schema.topNodeType.create(null, table);
    const first = 2;
    const second = first + table.child(0).nodeSize;
    const state = EditorState.create({ doc, selection: CellSelection.create(doc, first, second) });
    const target = readTextSelection({ state })!;
    expect(target.parts.map(({ text }) => text)).toEqual(["第一行", "第二行"]);
    const request = { ...target, mode: "selection", action: { improvement: "polish" } } as const;
    const actual = replaceInlineParts(state.tr, request, ["第一条记录", "第二条记录"]).doc.firstChild;
    expect(actual?.eq(schema.nodes.table.create(null, [row("第一条记录", "右上"), row("第二条记录", "右下")]))).toBe(true);
  });

  /** Markdown 多行选区只暴露正文和链接标签，保留分栏指令、样式标记及链接地址。 */
  it("源码跨双栏取出可改写片段，候选稿结构校验通过", () => {
    const doc = '::: left\n# 原标题\n\n负责 **原工作** [查看项目](/project)\n:::\n\n::: right\n另一栏<br/>第二行\n:::';
    const state = SourceState.create({ doc, selection: { anchor: 0, head: doc.length }, extensions: [markdown({ base: markdownLanguage })] });
    const selection = readMarkdownSelection(state)!;
    expect(selection.parts.map(({ text }) => text)).toEqual(["原标题", "负责", "原工作", "查看项目", "另一栏", "第二行"]);
    const changes = state.changes(markdownSelectionChanges(selection, ["新标题", "主导", "工作升级", "查看详情", "右侧内容", "补充内容"]));
    const candidate = changes.apply(state.doc).toString();
    expect(candidate).toBe('::: left\n# 新标题\n\n主导 **工作升级** [查看详情](/project)\n:::\n\n::: right\n右侧内容<br/>补充内容\n:::');
    expect(preservesMarkdownSelectionStructure(doc, candidate)).toBe(true);
  });

  /** 云端译文以一个事务触达多个文字片段，保护代码块和变化后的协作原稿。 */
  it("逐片段应用译文时保留样式边界、未修改节点和原稿版本", () => {
    const source = "**负责**维护\n\n```js\nconst answer = 42\n```\n\n项目经验";
    const original = parse(source);
    let state = EditorState.create({ doc: original });
    const editor = {
      schema,
      isEditable: true,
      isDestroyed: false,
      get state() { return state; },
      view: { dispatch: (transaction: Transaction) => {
        state = state.apply(transaction);
      } },
    };
    const prepared = prepareDocumentTranslation(source);
    expect(prepared.blocks.flat().map(({ text }) => text)).toEqual(["负责", "维护", "项目经验"]);
    const translated = prepared.apply([
      { id: 0, text: "Responsible for" },
      { id: 1, text: "maintenance" },
      { id: 2, text: "Projects" },
    ]);
    expect(translated.markdown).toContain("**Responsible for** maintenance");
    expect(translated.applyToEditor(editor)).toBe(true);
    expect(state.doc.eq(parse(translated.markdown))).toBe(true);
    expect(state.doc.child(1)).toBe(original.child(1));
    expect(translated.applyToEditor(editor)).toBe(false);
  });

  it.each([
    ["原来的内容", "原来的新内容"],
    ["# 标题\n\n正文", "## 标题\n\n正文"],
    ["正文", "**正文**"],
    ["正文", "++==正文==++"],
    ["第一行\n\n第二行", "- 第一行\n- 第二行"],
    ["- 第一行\n- 第二行", "第一行\n\n第二行"],
    ["原来的内容", ""],
    ["", "新内容"],
    ["正文", "正文\n\n| 姓名 | 职位 |\n| --- | --- |\n| 林墨 | 设计师 |"],
    ["正文", "::: left\n左侧\n:::\n::: right\n右侧\n:::"],
  ])("把 %s 修改为 %s", (before, after) => {
    const state = EditorState.create({ schema, doc: parse(before) });
    const parsed = parse(after);
    const next = parsed.childCount
      ? parsed
      : schema.topNodeType.createAndFill()!;
    const transaction = markdownTransaction(state, next)!;
    expect(state.apply(transaction).doc.eq(next)).toBe(true);
  });

  it("忽略只有源码空白的变化，不生成协作更新", () => {
    const state = EditorState.create({ schema, doc: parse("# 标题\n\n正文") });
    expect(markdownTransaction(state, parse("# 标题\n\n正文\n"))).toBeNull();
  });

  it("只替换变动位置，保留前后未修改节点", () => {
    const state = EditorState.create({
      schema,
      doc: parse("# 标题\n\n中间内容\n\n末尾内容"),
    });
    const transaction = markdownTransaction(
      state,
      parse("# 标题\n\n中间新内容\n\n末尾内容"),
    )!;
    const next = state.apply(transaction).doc;
    expect(next.firstChild).toBe(state.doc.firstChild);
    expect(next.lastChild).toBe(state.doc.lastChild);
    expect(transaction.steps).toHaveLength(1);
    expect(transaction.getMeta("markdownSource")).toBe(true);
  });

  it("逐字符修改未完成的 Markdown 语法仍得到有效文档", () => {
    const original =
      "# 标题\n\n正文 **重点** 和 ++下划线++。\n\n- 第一项\n- 第二项\n\n> 引用\n\n| 姓名 | 职位 |\n| --- | --- |\n| 林墨 | 设计师 |\n\n::: left\n左侧内容\n:::\n::: right\n右侧内容\n:::";
    const state = EditorState.create({ schema, doc: parse(original) });
    for (let index = 0; index < original.length; index++) {
      for (const source of [
        original.slice(0, index),
        original.slice(0, index) + "*" + original.slice(index + 1),
      ]) {
        const parsed = parse(source);
        const next = normalizeMarkdownDocument(parsed);
        const transaction = markdownTransaction(state, next);
        const actual = transaction ? state.apply(transaction).doc : state.doc;
        expect(actual.toJSON(), `字符 ${index}: ${source}`).toEqual(
          next.toJSON(),
        );
        expect(actual.textContent).toBe(parsed.textContent);
        expect(() => actual.check()).not.toThrow();
      }
    }
  });
});
