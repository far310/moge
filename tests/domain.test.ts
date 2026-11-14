import { describe, it, expect } from "vitest";
import {
  addSnapshot,
  createResume,
  emptyLibrary,
  parseLibrary,
  restoreSnapshot,
} from "../lib/model";
import { checkMarkdown, fixIssues } from "../lib/checker";
import { splitLayout, scopeCss } from "../lib/markdown";
import { templates } from "../lib/templates";
describe("简历备份与恢复", () => {
  it("恢复时先保护当前状态，并保留稳定的简历身份", () => {
    const resume = createResume("投递版", "# 第一版");
    let library = { ...emptyLibrary(), resumes: [resume] };
    library = addSnapshot(library, resume);
    const first = library.history[resume.id][0];
    library = { ...library, resumes: [{ ...resume, markdown: "# 第二版" }] };
    const restored = restoreSnapshot(library, resume.id, first);
    expect(restored.resumes[0].markdown).toBe("# 第一版");
    expect(restored.history[resume.id][0].resume.markdown).toBe("# 第二版");
    expect(restored.resumes[0].id).toBe(resume.id);
    expect(restored.resumes[0].createdAt).toBe(resume.createdAt);
  });
  it("相同内容不产生重复快照，保留最近 30 个不同版本", () => {
    const resume = createResume("测试", "# 内容");
    let library = { ...emptyLibrary(), resumes: [resume] };
    library = addSnapshot(library, resume);
    library = addSnapshot(library, { ...resume, updatedAt: "later" });
    expect(library.history[resume.id]).toHaveLength(1);
    for (let i = 0; i < 35; i++)
      library = addSnapshot(library, { ...resume, markdown: `# ${i}` });
    expect(library.history[resume.id]).toHaveLength(30);
    expect(library.history[resume.id][0].resume.markdown).toBe("# 34");
  });
  it("备份保留内容、样式、照片与历史，拒绝不兼容格式", () => {
    const resume = createResume("备份测试", "# 经历", {
      color: "#14816c",
      photo: "data:image/png;base64,test",
    });
    const library = addSnapshot(
      { ...emptyLibrary(), resumes: [resume] },
      resume,
    );
    expect(parseLibrary(JSON.stringify(library))).toEqual(library);
    expect(() => parseLibrary('{"version":9,"resumes":[]}')).toThrow();
    expect(() => parseLibrary("invalid")).toThrow();
  });
});
describe("内容解析与纠错", () => {
  it("左右容器与正文保持顺序，不吃掉后续章节", () => {
    const parts = splitLayout(
      "# 名字\n\n::: left\n**公司**\n:::\n:::right\n2024\n:::\n\n## 技能\nReact",
    );
    expect(parts.map((p) => p.kind)).toEqual([
      "markdown",
      "left",
      "right",
      "markdown",
    ]);
    expect(parts.at(-1)?.content).toContain("React");
  });
  it("按位置逆序修复重复错误，保留其余 Markdown", () => {
    const text = "## Javascript\n熟练撑握 Typescript 和 Javascript";
    expect(checkMarkdown(text)).toHaveLength(4);
    expect(fixIssues(text)).toBe(
      "## JavaScript\n熟练掌握 TypeScript 和 JavaScript",
    );
  });
  it("模板每一份都有岗位、主题和有效内容", () => {
    expect(new Set(templates.map((t) => t.id)).size).toBe(12);
    for (const t of templates) {
      expect(t.markdown).toContain("# 墨格");
      expect(t.markdown).toContain("## 教育背景");
      expect(t.color).toMatch(/^#[a-f0-9]{6}$/);
    }
  });
  it("自定义样式限定到简历，屏蔽外部资源与页面定位", () => {
    const css = scopeCss(
      'h2, p { color: red; position: fixed; background: url(https://example.com); } @import "x";',
    );
    expect(css).toContain(".resume-paper h2,.resume-paper p");
    expect(css).not.toContain("position:");
    expect(css).not.toContain("url(");
    expect(css).not.toContain("@import");
    expect(
      scopeCss("h2 {background-color:u\\72l(https://example.com);color:blue}"),
    ).not.toContain("example.com");
    expect(scopeCss("~ .platform-panel {color:red}")).toBe("");
    expect(scopeCss("h2 {color:blue}")).toContain("color:blue");
  });
});

describe("A4 导出分页", () => {
  it("整数像素的单页不会多出空白页", async () => {
    const { paginate } = await import("../lib/pagination");
    expect(paginate(1123, (794 * 297) / 210, [])).toHaveLength(1);
  });
  it("长文按行边界切分并完整覆盖内容", async () => {
    const { paginate } = await import("../lib/pagination");
    const pages = paginate(2500, 1123, [
      [1060, 1090],
      [2100, 2140],
    ]);
    expect(pages[0].end).toBe(1059);
    expect(pages[1].start).toBe(pages[0].end);
    expect(pages.at(-1)?.end).toBe(2500);
    expect(pages).toHaveLength(3);
  });
});
