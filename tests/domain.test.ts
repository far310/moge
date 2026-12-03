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
import { collectionTemplates } from "../server/services/templates/collection/catalog";
import { readResumeTable, resumeTableLanguage } from "../features/resume/markdown/table";
import { readFileSync } from "node:fs";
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
  /** 通用、首批参考和逐张筛选的纸样都依赖同一原生目录约束。 */
  it("模板符合筛选清单，ID 唯一，纸面样式和表格可解析", () => {
    const catalog = [...templates, ...collectionTemplates];
    expect(new Set(catalog.map((t) => t.id)).size).toBe(catalog.length);
    const screening = readFileSync("server/services/templates/collection/screening.tsv", "utf8")
      .trim().split("\n").slice(1).map((line) => line.split("\t"));
    const included = screening.filter(([, code]) => !["c", "k", "x"].includes(code));
    expect(screening).toHaveLength(661);
    expect(collectionTemplates.map(({ id }) => id)).toEqual(included.map(([source]) => "image-" + source));
    for (const t of catalog) {
      expect(t.role, t.id).toBeTruthy();
      expect(t.theme, t.id).toBeTruthy();
      expect(t.markdown, t.id).toMatch(/^#\s+\S/m);
      expect(t.color, t.id).toMatch(/^#[a-f0-9]{6}$/);
    }
    for (const t of collectionTemplates) {
      expect(scopePaperBaseCss(t.publishedAppearance?.baseCss ?? ""), t.id).not.toBe("");
      const tableJson = t.markdown.split(resumeTableLanguage + "\n")[1]?.split("\n")[0];
      if (tableJson) expect(readResumeTable(tableJson), t.id).not.toBeNull();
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
    // 根节点与后代选择器都必须限定在传入的纸张实例内。
    const scope = '.resume-paper[data-resume-style="sample"]';
    expect(scopeCss(".resume-paper, .resume-paper > h2, p { color: blue }", scope))
      .toBe(`${scope},${scope} > h2,${scope} p{color:blue}`);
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
    // 只允许平台专用目录中的单张 PNG 装饰。
    expect(scopePaperBaseCss('.resume-paper { background-image: url("/templates/decorations/1-009.png"); }'))
      .toContain("/templates/decorations/1-009.png");
    expect(scopePaperBaseCss('.resume-paper { background-image: url("https://example.com/photo.png"); }')).toBe("");
    expect(scopePaperBaseCss('.resume-paper { background-image: url("/templates/decorations/../sample-portrait.png"); }')).toBe("");
    // 装饰可叠在同一纸面的栏底渐变上，后续层也须满足静态 CSS 规则。
    const decoration = 'url("/templates/decorations/1-006.png")';
    expect(scopePaperBaseCss(`.resume-paper { background-image: ${decoration}, linear-gradient(white, #ddeeff); }`))
      .toContain(`${decoration}, linear-gradient(white, #ddeeff)`);
    expect(scopePaperBaseCss(`.resume-paper { background-image: ${decoration}, url("https://example.com/photo.png"); }`))
      .toBe("");
  });
});

describe("纸张设置与导出分页", () => {
  /** 旧稿的独立版头和混排姓名行都按当前照片状态释放印版空间。 */
  it("仅在有证件照时收起旧稿版头印版", () => {
    const print = 'url("/templates/decorations/print-penburst.png")';
    const css = `
      .resume-section:has(h1):not(:has(.resume-two-column)) { background-image: ${print}; padding: 22px 286px 22px 24px; }
      .resume-section:has(> .resume-two-column) > h1 { background-image: ${print}; padding: 20px 221px 8px 24px; }
      .resume-paper { background-image: ${print}; }
    `;
    expect(scopePaperBaseCss(css)).toContain("padding:22px 286px");
    const withPortrait = scopePaperBaseCss(css, ".resume-paper", true);
    expect(withPortrait).toContain("padding:22px 164px");
    expect(withPortrait).toContain("padding:20px 164px");
    expect(withPortrait.split(print)).toHaveLength(2);
  });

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
  /** 项目末尾的两个短要点优先一起换页，过长组合仍在实际行边界切开。 */
  it("项目收尾避免单个短要点落到续页", async () => {
    const { paginate } = await import("../features/resume/rendering/pagination");
    const pair = paginate(1400, 1123, [], 48, 48, undefined, [[991, 1112]]);
    expect(pair[0].end).toBe(990);
    const long = paginate(1800, 1123, [[1060, 1090]], 48, 48, undefined, [[520, 1112]]);
    expect(long[0].end).toBe(1059);
  });
});
