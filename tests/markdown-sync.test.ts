import { describe, expect, it } from "vitest";
import { EditorState } from "@tiptap/pm/state";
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
