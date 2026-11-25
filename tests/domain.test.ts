import { describe, it, expect } from "vitest";
import {
  addSnapshot,
  createResume,
  emptyLibrary,
  parseLibrary,
  restoreSnapshot,
} from "../features/resume/model/model";
import { checkMarkdown, fixIssues } from "../features/resume/markdown/checker";
import { createPaperBaseCss, scopePaperBaseCss } from "../features/resume/rendering/paper-styles";
import { splitLayout, scopeCss } from "../features/resume/markdown/markdown";
import { templates } from "../features/templates/config/templates";
import { getPaperSize, paperSizes } from "../features/resume/rendering/paper";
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
      photoScale: 12,
      photoScaleY: 28,
      photoPosition: { x: 320, y: 180, unit: "px" },
    });
    const library = addSnapshot(
      { ...emptyLibrary(), resumes: [resume] },
      resume,
    );
    expect(parseLibrary(JSON.stringify(library))).toEqual(library);
    expect(() => parseLibrary('{"version":9,"resumes":[]}')).toThrow();
    expect(() => parseLibrary("invalid")).toThrow();
  });
  it("旧版照片数据和历史版本补齐尺寸与位置默认值", () => {
    const resume = createResume("旧版照片", "# 经历", {
      photo: "data:image/png;base64,test",
      photoScale: 1.5,
    });
    const library = addSnapshot(
      { ...emptyLibrary(), resumes: [resume] },
      resume,
    );
    for (const appearance of [
      library.resumes[0].appearance,
      library.history[resume.id][0].resume.appearance,
    ]) {
      Reflect.deleteProperty(appearance, "photoScaleY");
      Reflect.deleteProperty(appearance, "photoPosition");
    }
    const restored = parseLibrary(JSON.stringify(library));
    for (const appearance of [
      restored.resumes[0].appearance,
      restored.history[resume.id][0].resume.appearance,
    ]) {
      expect(appearance).toMatchObject({
        photoScale: 1.5,
        photoScaleY: null,
        photoPosition: null,
      });
    }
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
  /** 基础编辑记录差异，并阻止选择器越过当前纸面。 */
  it("基础样式仅保存改动并限定在当前纸面", () => {
    const defaults = ".resume-paper { --resume-color: #365179; } .resume-paper h2 { font-size: 1.16em; }";
    const before = createPaperBaseCss(defaults, defaults);
    const after = createPaperBaseCss(defaults, defaults.replace("1.16em", "1.3em"));
    expect(before).toBe("");
    expect(after).toBe(".resume-paper h2 {\n  font-size: 1.3em;\n}");
    expect(createPaperBaseCss(defaults, "")).toBe("");
    expect(scopePaperBaseCss(after!, ".paper-a")).toBe(":is(.resume-paper h2):where(.paper-a, .paper-a *){font-size:1.3em;}");
    expect(scopePaperBaseCss("h2), body, :is(h2 { color: red; }")).toBe("");
    expect(scopePaperBaseCss('h2 { background: image-set("x"); color: blue; }')).not.toContain("image-set");
  });
});

describe("纸张设置与导出分页", () => {
  it("旧简历和历史版本默认使用纯白 A4，导入后仍可恢复", () => {
    const resume = createResume("旧版简历", "# 经历");
    const library = addSnapshot(
      { ...emptyLibrary(), resumes: [resume] },
      resume,
    );
    for (const appearance of [
      library.resumes[0].appearance,
      library.history[resume.id][0].resume.appearance,
    ]) {
      Reflect.deleteProperty(appearance, "paperSize");
      Reflect.deleteProperty(appearance, "paperColor");
    }
    const restored = parseLibrary(JSON.stringify(library));
    expect(restored.resumes[0].appearance).toMatchObject({
      paperSize: "a4",
      paperColor: "#ffffff",
    });
    expect(restored.history[resume.id][0].resume.appearance).toMatchObject({
      paperSize: "a4",
      paperColor: "#ffffff",
    });
  });
  it("备份和历史恢复保留纸张大小与底色", () => {
    const resume = createResume("纸张设置", "# 经历", {
      paperSize: "letter",
      paperColor: "#fffcf5",
    });
    const library = addSnapshot(
      { ...emptyLibrary(), resumes: [resume] },
      resume,
    );
    const backup = parseLibrary(JSON.stringify(library));
    expect(backup.resumes[0].appearance).toMatchObject({
      paperSize: "letter",
      paperColor: "#fffcf5",
    });
    const changed = {
      ...backup,
      resumes: [
        {
          ...resume,
          appearance: { ...resume.appearance, paperSize: "a5" as const },
        },
      ],
    };
    expect(
      restoreSnapshot(changed, resume.id, backup.history[resume.id][0])
        .resumes[0].appearance,
    ).toEqual(resume.appearance);
  });
  it.each(paperSizes)(
    "$label 的单页不会因毫米到像素的取整多出空白页",
    async ({ id }) => {
      const { paginate } = await import("../features/resume/rendering/pagination");
      const paper = getPaperSize(id);
      expect(
        paginate(
          paper.height,
          (paper.width * paper.heightMm) / paper.widthMm,
          [],
        ),
      ).toHaveLength(1);
    },
  );
  it("整数像素的单页不会多出空白页", async () => {
    const { paginate } = await import("../features/resume/rendering/pagination");
    expect(paginate(1123, (794 * 297) / 210, [])).toHaveLength(1);
  });
  it("长文按行边界切分并完整覆盖内容", async () => {
    const { paginate } = await import("../features/resume/rendering/pagination");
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
