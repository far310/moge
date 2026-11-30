import { describe, it, expect } from "vitest";
import { MarkdownManager } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { assignMarkdownToParallel, parallelSourceInsertion } from "../features/editor/content/markdown-layout-selection";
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
import { resumeIconDefinitions } from "../components/business/resume/resume-icons";
import { resumeIconNames } from "../features/resume/config/icon-names";
import { documentSchema, markdownManager } from "../features/editor/collaboration/collaboration-schema";
import { readResumeHtml } from "../features/resume/markdown/safe-html";
import { readImageLayout, writeImageLayout } from "../features/resume/markdown/image-layout";

import { formatSkillProgress, skillProgressLevel } from "../features/resume/markdown/skill-progress";

import { formatParallelLayout, readParallelLayout, replaceParallelWidths } from "../features/resume/markdown/parallel-layout";

/** 新旧图片标题格式可往返，方向、浮动和隐藏图注都保留。 */
it("协作 Markdown 往返保留图片浮层与方向", () => {
  const manager = markdownManager();
  const metadata = writeImageLayout("原图标题", "right", 160, "说明 | 二", false,
    { aboveText: true, rotation: 270, flipX: true, flipY: false })!;
  const source = `![截图](https://example.com/image.png "${metadata}")`;
  const parsed = manager.parse(source);
  const schema = documentSchema();
  expect(parsed.content?.[0]).toMatchObject({
    type: "image", attrs: { aboveText: true, rotation: 270, flipX: true, flipY: false, caption: "说明 | 二", captionVisible: false },
  });
  expect(schema.nodeFromJSON(manager.parse(manager.serialize(parsed))).eq(schema.nodeFromJSON(parsed))).toBe(true);
  // 新坐标和小数角度可以经过协作的解析和序列化，且不丢失隐藏图注。
  const positioned = writeImageLayout("原图标题", "right", 160, "说明 | 二", false,
    { aboveText: true, offsetX: -37, offsetY: 82, rotation: 312.4, frameAngle: 270, flipX: true })!;
  const moved = manager.parse(`![截图](https://example.com/image.png "${positioned}")`);
  expect(moved.content?.[0]?.attrs).toMatchObject({
    aboveText: true, offsetX: -37, offsetY: 82, rotation: 312.4, frameAngle: 270, caption: "说明 | 二", title: "原图标题",
  });
  expect(schema.nodeFromJSON(manager.parse(manager.serialize(moved))).eq(schema.nodeFromJSON(moved))).toBe(true);
  expect(readImageLayout("moge:image:v2:center:160:1:旧图注|原始标题")).toMatchObject({
    title: "原始标题", captionVisible: true, aboveText: false, rotation: 0, flipX: false, flipY: false,
  });
});

/** Markdown 投影保留并排的空格、技能条、正文格式以及整组列数和间距。 */
it("协作 Markdown 往返保留并排布局和每格原稿", () => {
  const manager = markdownManager();
  const items = ["**专业技能**", formatSkillProgress({ label: "英语", level: "", value: 85 }), ""];
  const widths = { 2: [62, 38], 3: [42, 25, 33] };
  const markdown = formatParallelLayout(items, { columns: 3, gap: 8, widths });
  const parsed = manager.parse(markdown);
  const node = documentSchema().nodeFromJSON(parsed).firstChild!;
  expect(node.type.name).toBe("parallelBlock");
  expect(node.content.content.map((item) => item.type.name)).toEqual(["paragraph", "skillProgress", "paragraph"]);
  expect(readParallelLayout(manager.serialize(parsed).split("\n").slice(1, -1).join("\n"))).toEqual({ items, columns: 3, gap: 8, widths });
  expect(readParallelLayout(JSON.stringify({ items, widths: { 2: [99, 1] } }))?.widths).toBeUndefined();
});

/** 纸面按偏移更新重复出现的同一组样式，原稿已移动时拒绝覆盖别处。 */
it("纸面只更新命中的并排围栏", () => {
  const items = ["左侧", "右侧"];
  const fence = formatParallelLayout(items, { widths: { 3: [40, 35, 25] } });
  const markdown = `${fence}\n\n## 章节\n\n${fence}\n`;
  const edit = { start: markdown.lastIndexOf(fence), fence, body: fence.split("\n").slice(1, -1).join("\n"),
    count: 2 as const, sizes: [67, 33] };
  expect(replaceParallelWidths(markdown, edit)).toBe(
    `${fence}\n\n## 章节\n\n${formatParallelLayout(items, { widths: { 2: [67, 33], 3: [40, 35, 25] } })}\n`,
  );
  expect(replaceParallelWidths("# 新内容\n" + markdown, edit)).toBeNull();
});

/** 源码光标与选区按整块操作，光标在技能围栏里也不拆开原有数据。 */
it("源码并排命令保留完整的段落和技能围栏", () => {
  const skill = formatSkillProgress({ label: "英语", level: "", value: 85 });
  const markdown = ["**技能**", skill, "尾段"].join("\n\n");
  const end = markdown.indexOf("尾段") - 2;
  expect(parallelSourceInsertion(markdown, markdown.indexOf("英语"))).toBe(end);
  expect(assignMarkdownToParallel(markdown, 2, end - 1)).toEqual({ start: 0, end, items: ["**技能**", skill] });
});

/** 双栏内技能条保留程度、名称和对齐方式，无效围栏仍作为代码保存。 */
it("协作 Markdown 往返保留栏内技能进度条", () => {
  const manager = markdownManager();
  const attrs = { label: "计算机 & 办公", level: "精通", value: 100 };
  const styled = { ...attrs, labelMarkdown: "**计算机** & 办公", level: "", labelPosition: "above" as const, labelAlign: "center" as const, width: 65, height: 12, font: "serif", fontSize: 18, fillColor: "#256b98" };
  const invalid = formatSkillProgress({ ...attrs, value: 101 });
  const source = `## 技能\n\n::: left\n${formatSkillProgress(attrs)}\n:::\n\n::: right\n${invalid}\n:::`;
  const doc = manager.parse(source);
  expect(doc.content?.[1].content?.[0]).toMatchObject({
    type: "skillProgress", attrs: { level: "", value: attrs.value },
    content: [
      { type: "skillProgressLabel", content: [{ type: "text", text: attrs.label }] },
      { type: "skillProgressLevel", content: [{ type: "text", text: attrs.level }] },
    ],
  });
  expect(doc.content?.[2].content?.[0]).toMatchObject({ type: "codeBlock" });
  expect(documentSchema().nodeFromJSON(doc).toJSON()).toBeDefined();
  expect(manager.parse(manager.serialize(doc))).toEqual(doc);
  const styledDoc = manager.parse(formatSkillProgress(styled));
  expect(styledDoc.content?.[0]).toMatchObject({
    type: "skillProgress", attrs: { labelPosition: "above", labelAlign: "center", width: 65, height: 12, font: "serif" },
    content: [{ type: "skillProgressLabel", content: [{ type: "text", text: "计算机", marks: [{ type: "bold" }] }, { type: "text", text: " & 办公" }] }],
  });
  const schema = documentSchema();
  expect(schema.nodeFromJSON(manager.parse(manager.serialize(styledDoc))).eq(schema.nodeFromJSON(styledDoc))).toBe(true);
  const grade = manager.parse(formatSkillProgress({ ...attrs, levelMarkdown: '<span data-resume-size="18">**精通**</span>' }));
  expect(grade.content?.[0].content?.[1].content?.[0].marks).toEqual(expect.arrayContaining([
    { type: "resumeTextSize", attrs: { size: 18 } }, { type: "bold" },
  ]));
  expect(schema.nodeFromJSON(manager.parse(manager.serialize(grade))).eq(schema.nodeFromJSON(grade))).toBe(true);
  const hidden = manager.parse(formatSkillProgress({ ...attrs, level: "", levelHidden: true }));
  expect(manager.serialize(hidden)).toContain('"levelHidden":true');
  // 原有 Yjs 原稿可能仍将名称作为属性保存，必须能通过 schema 校验和投影。
  const legacy = schema.nodeFromJSON({ type: "doc", content: [{ type: "skillProgress", attrs }] });
  legacy.check();
  expect(manager.serialize(legacy.toJSON())).toContain('"label":"计算机 & 办公"');
  expect([0, 59, 60, 84, 85, 100].map((value) => skillProgressLevel({ ...styled, value })))
    .toEqual(["熟悉", "熟悉", "熟练", "熟练", "精通", "精通"]);
});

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
  /** 图标库、可视化节点和 Markdown 解析使用相同的短码目录。 */
  it("保留图标 shortcode 并只解析图标库内的名称", () => {
    const manager = new MarkdownManager({
      extensions: [StarterKit.configure({ underline: false }), ResumeIconNode],
    });
    const source = "icon:email hello@example.com and icon:award";
    const parsed = manager.parse(source);
    const output = manager.serialize(parsed);
    expect(output).toContain("icon:email");
    expect(output).toContain("icon:award");
    expect(resumeIconDefinitions.map(({ name }) => name).sort()).toEqual(
      [...resumeIconNames].sort(),
    );
    for (const name of ["folder", "file"]) {
      const shortcode = "icon:" + name;
      const parsedIcon = manager.parse(shortcode);
      expect(parsedIcon.content?.[0].content?.[0]).toMatchObject({
        type: "resumeIcon", attrs: { name },
      });
      expect(manager.serialize(parsedIcon)).toBe(shortcode);
    }
    expect(manager.serialize(manager.parse("icon:unknown"))).toContain(
      "icon:unknown",
    );
    const colored = manager.parse("icon:phone{#8b5844} 电话");
    expect(colored.content?.[0].content?.[0]).toMatchObject({ type: "resumeIcon", attrs: { name: "phone", color: "#8b5844" } });
    expect(manager.serialize(colored)).toContain("icon:phone{#8b5844}");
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

/** 手写 HTML 的原稿与可渲染结构各自保留，行内和块级片段都能往返。 */
it("手写 HTML 往返保留原稿并过滤预览属性", () => {
  const manager = markdownManager();
  const inline = '<kbd title="快捷键">Ctrl</kbd>';
  const block = '<div><a href="javascript:void(0)" onclick="void(0)">链接</a><img src="invalid"><style>p{color:red}</style></div>';
  const source = `快捷键 ${inline}\n\n${block}`;
  const parsed = manager.parse(source);
  expect(parsed.content?.[0].content?.[1]).toMatchObject({ type: "resumeInlineHtml", attrs: { raw: inline } });
  expect(parsed.content?.[1]).toMatchObject({ type: "rawHtml", attrs: { raw: block } });
  expect(manager.serialize(parsed).trimEnd()).toBe(source);
  expect(readResumeHtml(block)).toEqual([{ tag: "div", attrs: {}, children: [
    { tag: "a", attrs: {}, children: ["链接"] },
    { tag: "img", attrs: {}, children: [] },
  ] }]);
});
