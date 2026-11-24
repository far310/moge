import { describe, it, expect } from "vitest";
import { MarkdownManager } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { wrapSelectionInLayout } from "../features/editor/content/layout-selection";
import { moveResumeLayoutItem, swapResumeLayout } from "../features/resume/markdown/markdown";
import { getResumeSections } from "../features/resume/model/resume-sections";
import {
  LayoutBlock,
  FlowColumnBlock,
  MarkdownUnderline,
  RawHtml,
  TwoColumnBlock,
  TwoColumnLane,
} from "../features/editor/content/tiptap-extensions";
import { ResumeIconNode as EditorIconNode } from "../components/business/resume/resume-icon-node";
import { ResumeIconNode as SharedIconNode } from "../features/editor/content/resume-icon-node";
import { documentSchema, markdownManager } from "../features/editor/collaboration/collaboration-schema";

/** 局部字体与颜色、加粗共存，嵌套编号和起始值不随原稿投影丢失。 */
it("协作 Markdown 往返保留局部字体和有序列表样式", () => {
  const manager = markdownManager();
  const doc = manager.parse('3. <span data-resume-list="A"></span><span data-resume-color="#123456"><span data-resume-font="serif">**标题**</span></span>\n   1. <span data-resume-list="I"></span>子项\n4. 下一项');
  const output = manager.serialize(doc);
  expect(output).toContain('3. <span data-resume-list="A"></span>');
  expect(output).toContain('1. <span data-resume-list="I"></span>子项');
  expect(output).toContain('<span data-resume-font="serif">');
  // Schema 会统一标记顺序；Markdown 的等价嵌套不应被当作格式变化。
  const schema = documentSchema();
  expect(schema.nodeFromJSON(manager.parse(output)).eq(schema.nodeFromJSON(doc))).toBe(true);
});

/** 服务端投影不依赖 DOM，连续和独立的显式换行都保留原有节点数量。 */
it("协作 Markdown 往返保留显式硬换行", () => {
  const manager = markdownManager();
  const doc = manager.parse("甲<br/><BR />乙\n\n<br/>\n\n`<br/>`");
  expect(doc.content?.map((node) => node.content?.map((inline) => inline.type))).toEqual([
    ["text", "hardBreak", "hardBreak", "text"],
    ["hardBreak"],
    ["text"],
  ]);
  const output = "甲<br/><br/>乙\n\n<br/>\n\n`<br/>`";
  expect(manager.serialize(doc)).toBe(output);
  expect(manager.parse(output)).toEqual(doc);
});

describe.each([
  ["编辑器", EditorIconNode],
  ["服务端", SharedIconNode],
] as const)("%s Markdown 往返", (_environment, ResumeIconNode) => {
  it("保留左右容器内的独立段落、列表与后续章节", () => {
    const manager = new MarkdownManager({
      extensions: [
        StarterKit.configure({ underline: false }),
        LayoutBlock,
        MarkdownUnderline,
        RawHtml,
        ResumeIconNode,
      ],
    });
    const source =
      "# 测试\n\n::: left\nicon:email hello@example.com\n\nicon:phone 13800000000\n\n- 第一项\n- 第二项\n:::\n\n::: right\n上海\n\n五年经验\n:::\n\n## 经历\n++下划线++与正文";
    const parsed = manager.parse(source);
    const output = manager.serialize(parsed);
    expect(output).toMatch(/hello@example\.com\)\n\nicon:phone/);
    expect(output).toContain("上海\n\n五年经验");
    expect(output).toContain("- 第一项\n- 第二项");
    expect(output).toContain("## 经历");
    expect(manager.parse(output)).toEqual(parsed);
  });
  it("保留图标 shortcode 并只解析图标库内的名称", () => {
    const manager = new MarkdownManager({
      extensions: [StarterKit.configure({ underline: false }), ResumeIconNode],
    });
    const source = "icon:email hello@example.com and icon:award";
    const parsed = manager.parse(source);
    const output = manager.serialize(parsed);
    expect(output).toContain("icon:email");
    expect(output).toContain("icon:award");
    expect(manager.serialize(manager.parse("icon:unknown"))).toContain(
      "icon:unknown",
    );
  });
});

/** 清空一栏后，重新解析和序列化仍保留两栏及其边界。 */
it("相邻的空栏与非空栏可以往返", () => {
  const manager = markdownManager();
  const source = "::: left\n\n:::\n\n::: right\nicon:phone 138 0000 0000\n:::";
  const parsed = manager.parse(source);
  expect(parsed.content?.map((node) => [node.type, node.attrs?.side])).toEqual([
    ["layoutBlock", "left"],
    ["layoutBlock", "right"],
  ]);
  expect(parsed.content?.[0].content).toEqual([{ type: "paragraph" }]);
  const output = manager.serialize(parsed);
  expect(output).toBe(source);
  expect(manager.parse(output)).toEqual(parsed);
});

/** 独立可编辑双栏的左右内容分别往返，不应被解析成旧左右布局。 */
it("双栏 Markdown 往返保持独立结构", () => {
  const manager = new MarkdownManager({
    extensions: [StarterKit.configure({ underline: false }), LayoutBlock, TwoColumnLane, TwoColumnBlock],
  });
  const source = "::: columns\n::: column-left\n左栏内容\n::: column-right\n右栏内容\n::: end-columns";
  const parsed = manager.parse(source);
  expect(parsed.content?.map((node) => node.type)).toEqual(["twoColumnBlock"]);
  expect(parsed.content?.[0].content).toHaveLength(2);
  expect(parsed.content?.[0].content?.map((lane) => [lane.type, lane.attrs?.side, lane.content?.[0].content?.[0].text])).toEqual([
    ["twoColumnLane", "left", "左栏内容"],
    ["twoColumnLane", "right", "右栏内容"],
  ]);
  expect(manager.serialize(parsed)).toBe(source);
  expect(manager.parse(manager.serialize(parsed))).toEqual(parsed);
});

/** 自动流排继续以单一内容流往返，并与双栏独立栏位使用不同围栏。 */
it("自动流排 Markdown 往返保持连续内容", () => {
  const manager = new MarkdownManager({
    extensions: [StarterKit.configure({ underline: false }), FlowColumnBlock],
  });
  const source = "::: columns-flow\n第一段\n\n第二段\n::: end-columns-flow";
  const parsed = manager.parse(source);
  expect(parsed.content?.map((node) => node.type)).toEqual(["flowColumnBlock"]);
  expect(parsed.content?.[0].content).toHaveLength(2);
  expect(manager.serialize(parsed)).toBe(source);
  expect(manager.parse(manager.serialize(parsed))).toEqual(parsed);
});

/** 局部左右布局只替换当前栏内的选区，纸面偏移与顶层章节不会拆开双栏围栏。 */
it("独立双栏内的左右布局支持选区、源码往返及纸面操作", () => {
  const manager = markdownManager();
  const schema = documentSchema();
  const source = "## 栏外章\n\n::: columns\n::: column-left\n同名内容\n::: column-right\n## 栏内章\n\n**同名内容**\n\n次行\n::: end-columns";
  const doc = schema.nodeFromJSON(manager.parse(source));
  let from = 0;
  let to = 0;
  doc.descendants((node, pos) => {
    if (node.type.name !== "paragraph") return;
    if (node.firstChild?.marks.some((mark) => mark.type.name === "bold")) from = pos + 1;
    if (node.textContent === "次行") to = pos + node.nodeSize - 1;
  });
  const tr = EditorState.create({ doc, selection: TextSelection.create(doc, from, to) }).tr;
  expect(wrapSelectionInLayout(tr)).toBe(true);
  expect(tr.doc.child(1).child(0).textContent).toBe("同名内容");
  const output = manager.serialize(tr.doc.toJSON());
  expect(schema.nodeFromJSON(manager.parse(output)).eq(tr.doc)).toBe(true);
  expect(getResumeSections(output).map(({ title }) => title)).toEqual(["栏外章"]);

  // 纸面拖动用绝对偏移，只改右栏里的那一组左右布局，不碰另一栏同名的段落。
  const left = output.indexOf("**同名内容**");
  const right = output.indexOf("次行");
  expect(swapResumeLayout(output, left, right)).toContain("::: left\n次行\n:::\n\n::: right\n**同名内容**");
  const moved = moveResumeLayoutItem(output, left, left, "right");
  expect(moved).toContain("::: column-left\n同名内容\n::: column-right");
  expect(moved).toContain("::: right\n次行\n\n**同名内容**");
});

/** 章节栏位附着于标题节点，协作投影中改名后仍保留栏位及对齐。 */
it("章节分栏经过协作 Markdown 往返后随标题保留", () => {
  const manager = markdownManager();
  const source = "# 姓名\n\n::: align=center\n\n## 技能<!--resume:sidebar-->\n\n::: endalign\n\n示例\n\n## 技能\n\n同名章节";
  const doc = manager.parse(source);
  const heading = doc.content?.[1];
  expect(heading?.attrs).toMatchObject({ sidebar: true, textAlign: "center" });
  if (heading) heading.content = [{ type: "text", text: "技术能力" }];
  const output = manager.serialize(doc);
  expect(output).toContain("## 技术能力<!--resume:sidebar-->");
  const schema = documentSchema();
  expect(schema.nodeFromJSON(manager.parse(output)).eq(schema.nodeFromJSON(doc))).toBe(true);
});
