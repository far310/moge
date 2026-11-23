import { describe, expect, it } from "vitest";
import {
  getResumeSections,
  moveResumeSection,
  addResumeSection,
  getSectionTagTitle,
  placeResumeSubsection,
} from "../features/resume/model/resume-sections";

describe("章节标签", () => {
  it("仅保留文字和数字，最多显示四个字符", () => {
    expect(getSectionTagTitle("★ 工作 / 项目经历（精选）🚀")).toBe("工作项目");
    expect(getSectionTagTitle("UI / UX 2026")).toBe("UIUX");
    expect(getSectionTagTitle("★ 𠮷野家设计")).toBe("𠮷野家设");
    expect(getSectionTagTitle("école")).toBe("écol");
    expect(getSectionTagTitle("🎨 # / ★")).toBe("章节");
  });

  /** 高亮与嵌套样式不进入章节名，章节定位仍使用原始 Markdown 偏移。 */
  it("仅从成对的行内样式中提取章节文字", () => {
    const heading = '## <mark data-resume-background="#fef9c3"><span data-resume-color="#90600e"><span data-resume-font="serif">**阿斯顿** #</span></span></mark> ##';
    const markdown = `${heading}\n\n正文\n\n## \`<mark data-resume-background="#fef9c3">文字</mark>\``;
    const [styled, literal] = getResumeSections(markdown);
    expect(styled.title).toBe("阿斯顿 #");
    expect(getSectionTagTitle(styled.title)).toBe("阿斯顿");
    expect(markdown.slice(styled.start, styled.headingEnd)).toBe(heading);
    expect(literal.title).toBe('<mark data-resume-background="#fef9c3">文字</mark>');
  });
});

describe("章节识别与排序", () => {
  /** 跨章节移动整个三级条目，保留代码、对齐围栏和下一份简历的边界。 */
  it("按原稿偏移移动相同页的三级标题及正文", () => {
    const intro = "# 林墨\n\n## 项目经验\n\n";
    const project = "::: align=center\n\n### 视觉系统\n\n::: endalign\n\n```md\n### 代码内容\n```\n\n";
    const work = "## 工作经历\n\n";
    const job = "### 开发工程师\n\n- 完成交付\n\n";
    const otherPage = "# 另一份简历\n\n## 项目经验\n\n### 网站";
    const markdown = intro + project + work + job + otherPage;
    const destination = markdown.indexOf("### 开发工程师");
    expect(placeResumeSubsection(markdown, intro.length, destination, true)).toBe(intro + work + job + project + otherPage);
    expect(placeResumeSubsection(markdown, markdown.indexOf("### 代码内容"), destination)).toBeNull();
    expect(placeResumeSubsection(markdown, intro.length, markdown.indexOf("### 网站"))).toBeNull();
  });

  it("整章移动保留子标题、列表、图片、表格与左右布局", () => {
    const header = "# 林墨\n产品设计师\n\n";
    const work =
      "## 工作经历\n### 公司 A\n- **设计**\n\n![照片](data:image/png;base64,a)\n\n";
    const project = "## 项目经验\n|项目|成果|\n|---|---|\n|A|30%|\n\n";
    const education =
      "## 教育背景\n::: left\n**大学**\n:::\n::: right\n2020\n:::\n\n";
    const moved = moveResumeSection(header + work + project + education, 3, 1)!;
    expect(moved.markdown).toBe(header + education + work + project);
    expect(moved.section.title).toBe("教育背景");
    expect(getResumeSections(moved.markdown).map((s) => s.title)).toEqual([
      "林墨",
      "教育背景",
      "工作经历",
      "项目经验",
    ]);
  });

  it("忽略代码、注释、布局内标题及伪标题，不被代码内不同围栏提前结束", () => {
    const markdown = [
      "# 林墨",
      "",
      "## 工作经历",
      "````md",
      "## 假标题",
      "~~~",
      "```",
      "## 仍在代码里",
      "````",
      "<!--",
      "## 注释",
      "-->",
      "::: left",
      "## 栏内标题",
      ":::",
      "    ## 缩进代码",
      "> ## 引用",
      "##项目不是标题",
      "",
      "## **技能** ###",
      "TypeScript",
    ].join("\n");
    expect(getResumeSections(markdown).map((s) => s.title)).toEqual([
      "林墨",
      "工作经历",
      "技能",
    ]);
    const moved = moveResumeSection(markdown, 2, 1)!;
    expect(moved.markdown).toContain(
      "````md\n## 假标题\n~~~\n```\n## 仍在代码里\n````",
    );
  });

  it("保留个人信息和多份内容的一级标题，不允许越级拖动", () => {
    const markdown =
      "# A\n个人信息\n\n## 经历\na\n\n# B\n其他内容\n\n## 技能\nb";
    expect(moveResumeSection(markdown, 0, 1)).toBeNull();
    expect(moveResumeSection(markdown, 1, 3)).toBeNull();
    expect(moveResumeSection(markdown, 1, 1)).toBeNull();
    expect(moveResumeSection(markdown, 12, 1)).toBeNull();
  });

  it("没有文末换行时增加安全分隔，重复标题仍按位置移动", () => {
    const markdown = "# 人名\n\n## 项目\n第一段\n\n## 项目\n第二段";
    expect(moveResumeSection(markdown, 2, 1)!.markdown).toBe(
      "# 人名\n\n## 项目\n第二段\n\n## 项目\n第一段\n\n",
    );
  });

  it("CRLF 和中文选择位置按原文偏移保留，移动能反向恢复", () => {
    const header = "# 林墨\r\n联系方式\r\n\r\n";
    const first = "## 经历\r\n第一段\r\n\r\n";
    const second = "## 技能\r\n第二段\r\n\r\n";
    const markdown = header + first + second;
    const sections = getResumeSections(markdown);
    expect(markdown.slice(sections[2].start, sections[2].headingEnd)).toBe(
      "## 技能",
    );
    expect(sections[2].line).toBe(6);
    const moved = moveResumeSection(markdown, 1, 2)!;
    expect(moved.markdown).toBe(header + second + first);
    expect(moveResumeSection(moved.markdown, 2, 1)!.markdown).toBe(markdown);
  });
});

describe("添加章节", () => {
  it("在当前章节整段内容后插入，保留后续章节并返回正确写作位置", () => {
    const markdown =
      "# 林墨\n\n## 经历\n### 子标题\n- 成果\n\n## 技能\nTypeScript";
    const added = addResumeSection(markdown, "开源贡献", 1);
    expect(added.markdown).toBe(
      "# 林墨\n\n## 经历\n### 子标题\n- 成果\n\n## 开源贡献\n\n\n## 技能\nTypeScript",
    );
    expect(added.markdown.slice(added.start, added.cursor)).toBe(
      "## 开源贡献\n\n",
    );
    expect(getResumeSections(added.markdown).map((s) => s.title)).toEqual([
      "林墨",
      "经历",
      "开源贡献",
      "技能",
    ]);
  });

  it("空文档也能创建，标题中的 Markdown 字符按文字保留", () => {
    const added = addResumeSection("", "工具 [A] **B**", 0);
    expect(getResumeSections(added.markdown)[0].title).toBe("工具 [A] **B**");
    expect(added.markdown).toContain("工具 \\[A\\] \\*\\*B\\*\\*");
    expect(addResumeSection("", "经历", 0).start).toBe(0);
  });
});
