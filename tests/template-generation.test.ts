import { describe, expect, it } from "vitest";
import { documentSchema, markdownManager } from "@/features/editor/collaboration/collaboration-schema";
import { compileResumeTemplate } from "@/features/templates/config/compile-template";
import { templateDesignSchema, type TemplateDesign } from "@/features/templates/config/generation";
import { prepareTemplateGenerationAgent } from "@/server/services/editor/agents/template-generation-agent";
import { templateGenerationExample } from "@/server/services/editor/skills/template-generation";
import { isPaperImage } from "@/features/resume/rendering/paper-images";
import { compilePaperSvg } from "@/features/resume/rendering/paper-svg";
import { readAICompletion } from "@/server/services/editor/ai-stream";
import { configSchema } from "@/features/admin/settings/schema";
import { getTemplateComposition } from "@/features/templates/config/template-compositions";
import { getTemplateDirections, templateArtDirections, templateDesignStyles, type TemplateDesignStyle } from "@/features/templates/config/template-art-catalog";

const design: TemplateDesign = {
  name: "面向设计系统的产品设计简历",
  heading: "[你的姓名]",
  subtitle: "产品设计师 · 作品集地址 · 联系方式",
  layout: "two",
  appearance: { theme: "line", sidebarWidth: 67, headingAccent: "band" },
  sections: [
    {
      title: "设计技能",
      column: "left",
      blocks: [
        { type: "skill", label: "原型设计", value: 75 },
        { type: "parallel", columns: 2, items: ["用户研究", { label: "交互设计", value: 80 }] },
      ],
    },
    {
      title: "项目经历",
      column: "right",
      blocks: [
        { type: "entry", title: "[项目名称]", detail: "[角色与周期]", bullets: ["填写设计决策和成果"] },
        { type: "table", headers: ["目标", "成果"], rows: [["填写项目目标", "填写可核实指标"]] },
      ],
    },
  ],
};

describe("AI 模板生成", () => {
  /** 走实际 Agent 编译入口，检查自选原句及缺省英文都落入可编辑引用节点。 */
  it("格言横幅保留原句并按请求语言补齐缺省引文", async () => {
    const request = { role: "Designer", brief: "", language: "en", layout: "free", artDirection: "mottoStripe" } as const;
    for (const motto of ["把难题拆开，把答案做出来。", undefined]) {
      const { template } = await prepareTemplateGenerationAgent(request).run(async () => ({
        output: JSON.stringify({ ...templateGenerationExample, motto }), finishReason: "stop",
      }));
      const document = documentSchema().nodeFromJSON(markdownManager().parse(template.markdown));
      const quote = document.firstChild;
      expect(quote?.type.name).toBe("blockquote");
      expect(document.child(1).type.name).toBe("heading");
      expect(quote?.textContent).toBe(motto ?? "Start with a question. Let the work answer it.");
      expect(template.appearance.baseCss).toContain("/templates/decorations/motto-masthead-en.png");
    }
  });
  /** 同一份生成结果分别验证默认版头与用户明确要求的局部弱化，同时保留排版。 */
  it("只按本次设计要求弱化个人信息，并保留有效纸面样式和双栏位置", async () => {
    const request = { role: "产品工程师", language: "zh-CN", layout: "auto", designStyle: "bold" } as const;
    const complete = async () => ({
      finishReason: "stop",
      output: JSON.stringify({
        ...templateGenerationExample,
        layout: "two",
        appearance: {
          theme: "line", sidebarWidth: 66,
          baseCss: "h1 { background: red; font-size: 70px; } h2 { font-size: 13px; transform: rotate(2deg); }",
        },
        sections: templateGenerationExample.sections.map(section => ({
          ...section, column: section.title === "技术专长" ? "left" : "right",
        })),
      }),
    });
    const { template: original } = await prepareTemplateGenerationAgent({ ...request, brief: "" }).run(complete);
    expect(original.appearance.baseCss).toContain("font-size: 70px");
    const [left, right] = original.markdown.split("::: column-right");
    expect(left).toContain("## 技术专长");
    expect(right).toContain("## 工作经历");

    for (const brief of ["不要在个人信息那里添加任何样式", "个人信息不要太突出"]) {
      const { template } = await prepareTemplateGenerationAgent({ ...request, brief }).run(complete);
      expect(template.appearance.baseCss).toContain("font-size: 2em");
      expect(template.appearance.baseCss).toContain("font-size: 13px");
      expect(template.appearance.baseCss).not.toMatch(/background: red|font-size: 70px|transform: rotate/);
      expect(template.appearance.sidebarWidth).toBe(66);
      expect(template.markdown.split("::: column-left")[1]).toBe(original.markdown.split("::: column-left")[1]);
    }
  });

  /** 使用非对称布局验证编译器采用模型明确决定的章节栏位和阅读顺序。 */
  it.each([34, 66])("双栏右侧占 %i%% 时保留模型指定的章节栏位和顺序", async (sidebarWidth) => {
    const narrowSide = sidebarWidth < 50 ? "right" : "left";
    const wideSide = narrowSide === "right" ? "left" : "right";
    const [overview, work, project, skills] = templateGenerationExample.sections;
    const { template } = await prepareTemplateGenerationAgent({
      role: "产品工程师", brief: "", language: "zh-CN", layout: "two",
    }).run(async () => ({
      finishReason: "stop",
      output: JSON.stringify({
        ...templateGenerationExample,
        layout: "two",
        appearance: { ...templateGenerationExample.appearance, sidebarWidth },
        sections: [
          { title: "格言", column: wideSide, blocks: [{ type: "paragraph", text: "让实际结果说话。" }] },
          { title: "经历索引", column: wideSide, blocks: [{ type: "list", items: ["近期任职"] }] },
          { ...skills, column: wideSide },
          { ...overview, column: narrowSide },
          { ...work, column: narrowSide, blocks: Array.from({ length: 3 }, (_, index) => ({
            ...work.blocks[0], title: `产品工程师 · 团队 ${index + 1}`,
          })) },
          { ...project, column: narrowSide },
        ],
      }),
    }));
    const layout = template.markdown.split("::: column-left")[1].split("::: column-right");
    const [wide, narrow] = wideSide === "left" ? layout : [...layout].reverse();
    expect(template.appearance.sidebarWidth).toBe(sidebarWidth);
    expect(template.markdown.trimEnd()).toMatch(/::: end-columns$/);
    expect(template.markdown.match(/### 产品工程师 · 团队 /g)).toHaveLength(3);
    expect(narrow.trimStart()).toMatch(/^## 职业简介/);
    expect(wide.trimStart()).toMatch(/^## 格言/);
    expect(wide).toContain("## 经历索引");
    expect(wide).not.toContain("## 工作经历");
    expect(narrow).toContain("## 工作经历");
    expect(narrow.indexOf("## 工作经历")).toBeLessThan(narrow.indexOf("## 架构与可靠性项目"));
  });

  /** 同一份模型双栏输出可编译成两种篇章结构。 */
  it("自动多页把双栏限制在首页，手选双栏保留整篇分栏", async () => {
    const request = { role: "创意工程师", brief: "", language: "zh-CN", length: "multi", artDirection: "moire" } as const;
    const complete = async () => ({ output: JSON.stringify({ ...templateGenerationExample, layout: "two" }), finishReason: "stop" });
    const { template } = await prepareTemplateGenerationAgent({ ...request, layout: "auto" }).run(complete);
    const [opening, continuation] = template.markdown.split("::: end-columns");
    expect(opening).toContain("## 职业简介");
    // 样例将教育独立成章，较短的教育段可以进入首页摘要。
    expect(opening).toContain("## 教育背景");
    expect(continuation).toContain("## 技术专长");
    expect(continuation).toContain("## 工作经历");
    expect(continuation).toContain("## 架构与可靠性项目");
    expect(template.appearance.fit).toBe(false);
    expect(template.appearance.breakAfterOpeningColumns).toBeUndefined();
    expect(isPaperImage(template.appearance.paperBackground!)).toBe(true);
    const fixed = await prepareTemplateGenerationAgent({ ...request, layout: "two" }).run(complete);
    expect(fixed.template.markdown.trimEnd()).toMatch(/::: end-columns$/);
    expect(fixed.template.appearance.breakAfterOpeningColumns).toBeUndefined();
  });
  /** 同一份模型输出在十个方向应形成十种坐标，兼容模型误报栏数和用户自选栏数。 */
  it("空间方向以独立可移动章节落实十种网格", async () => {
    const input = { role: "设计师", brief: "", language: "zh-CN", layout: "auto", designStyle: "spatial" } as const;
    const completion = async () => ({ output: JSON.stringify(templateGenerationExample), finishReason: "stop" });
    const shapes = new Set<string>();
    for (const artDirection of getTemplateDirections("spatial")) {
      const { template } = await prepareTemplateGenerationAgent({ ...input, artDirection }).run(completion);
      const positions = Object.values(template.appearance.sectionPositions!);
      expect(positions).toHaveLength(templateGenerationExample.sections.length);
      shapes.add(JSON.stringify(positions.map(p => [p.x, p.widthPx, p.y! - positions[0].y!])));
      for (const p of positions) {
        expect(p.x! * 794).toBeGreaterThanOrEqual(47);
        expect(p.x! * 794 + p.widthPx!).toBeLessThanOrEqual(747);
      }
      if (artDirection === "triptych") {
        expect(new Set(positions.slice(0, 3).map(p => p.y)).size).toBe(1);
        expect(positions[3].widthPx!).toBeGreaterThan(positions[0].widthPx! * 3);
      }
    }
    expect(shapes.size).toBe(10);
    const fixed = await prepareTemplateGenerationAgent({ ...input, layout: "two", artDirection: "triptych" }).run(completion);
    expect(fixed.template.appearance.sectionPositions).toBeUndefined();
  });
  /** 模型回传普通单栏时，曲线方向仍编译为交错章节，手选单栏优先。 */
  it("曲线时间轴按章节保存节点并尊重显式栏数", async () => {
    const input = { role: "后端工程师", brief: "", language: "zh-CN", artDirection: "curveTimeline" } as const;
    const completion = async () => ({ output: JSON.stringify(templateGenerationExample), finishReason: "stop" });
    const free = await prepareTemplateGenerationAgent({ ...input, layout: "auto" }).run(completion);
    const stops = Object.values(free.template.appearance.sectionPositions!);
    expect(stops).toHaveLength(templateGenerationExample.sections.length);
    expect(stops.every(p => p.x !== undefined && p.timelineStop)).toBe(true);
    expect(stops[1].x).toBeGreaterThan(stops[0].x! + stops[0].widthPx! / 794);
    expect(stops[2].x).toBe(stops[0].x);
    expect(stops[2].y).toBeGreaterThan(stops[1].y!);
    const fixed = await prepareTemplateGenerationAgent({ ...input, layout: "single" }).run(completion);
    expect(fixed.template.appearance.sectionPositions).toBeUndefined();
  });
  /** 按分组独立验收目录及全部纸面，让失败直接定位到对应的风格组。 */
  it.each(Object.keys(templateDesignStyles) as TemplateDesignStyle[])("编译 %s 分组的全部艺术方向", style => {
    const directions = getTemplateDirections(style);
    expect(directions.length).toBeGreaterThanOrEqual(6);
    expect(new Set(directions.map(id => getTemplateComposition(id).kind)).size).toBe(directions.length);
    // 纸面插画组的每款都必须保存独立且可解析的整页图形。
    const illustrated = ["posterArt", "sticker", "brutalist", "anime", "manga", "experimental"].includes(style);
    const backgrounds = new Set<string>();
    for (const id of directions) {
      const direction = templateArtDirections[id];
      const template = compileResumeTemplate({
        ...templateGenerationExample,
        appearance: { theme: "line", artDirection: id, baseCss: "h3 { font-size: 15px; }" },
      });
      expect(template.appearance.baseCss).toContain(`font-size: ${direction.nameSize}px`);
      expect(template.appearance.baseCss).toContain("font-size: 15px");
      expect(template.appearance.baseCss).toContain("border-inline: 0");
      expect(template.appearance.baseCss!.length).toBeLessThanOrEqual(12000);
      expect(template.appearance).not.toHaveProperty("artDirection");
      expect(template.appearance).toMatchObject({ color: direction.accent, paperColor: direction.paper, pagePadding: 48 });
      expect(template.appearance.baseCss).toContain("164px");
      expect(template.appearance.photoScale).toBe(1.5);
      if (direction.style === "bold") expect(isPaperImage(template.appearance.paperBackground!)).toBe(true);
      const doc = documentSchema().nodeFromJSON(markdownManager().parse(template.markdown));
      const headingIndex = id === "mottoStripe" ? 1 : 0;
      expect(doc.child(headingIndex + 1).firstChild?.marks[0].type.name).toBe("bold");
      expect(doc.child(headingIndex + 2).textContent).toBe(templateGenerationExample.contact);
      if (illustrated) {
        expect(isPaperImage(template.appearance.paperBackground!)).toBe(true);
        backgrounds.add(template.appearance.paperBackground!);
      }
    }
    if (illustrated) expect(backgrounds.size).toBe(directions.length);
  });

  /** 模型误选保守方向时恢复用户要求的大胆版头和图形。 */
  it("恢复大胆分组的默认方向", async () => {
    expect(Object.keys(templateDesignStyles)).toHaveLength(24);
    const { template } = await prepareTemplateGenerationAgent({ role: "产品设计师", brief: "", language: "zh-CN", layout: "auto", designStyle: "bold" })
      .run(async () => ({ output: JSON.stringify(templateGenerationExample), finishReason: "stop" }));
    expect(template.appearance.baseCss).toContain("font-size: 68px");
    expect(template.appearance.baseCss).toContain("#D9F279");
    expect(isPaperImage(template.appearance.paperBackground!)).toBe(true);
  });

  /** 模型误选方向时，编译后的字体、配色仍与用户手选风格一致。 */
  it("将手选的工程蓝图风格应用到实际纸面", async () => {
    const { template } = await prepareTemplateGenerationAgent({
      role: "系统架构师", brief: "", language: "zh-CN", layout: "auto", designStyle: "bold", artDirection: "blueprint",
    }).run(async () => ({ output: JSON.stringify(templateGenerationExample), finishReason: "stop" }));
    expect(template.appearance.color).toBe(templateArtDirections.blueprint.accent);
    expect(template.appearance.baseCss).toContain("border-bottom: 2px dashed currentColor");
  });

  /** 检查新增分组的推荐范围，以及模型输出跨组风格时的同组兜底。 */
  it("科技分组只向模型提供本组候选并保留科技版式", async () => {
    const { template } = await prepareTemplateGenerationAgent({
      role: "平台工程师", brief: "", language: "zh-CN", layout: "auto", designStyle: "tech",
    }).run(async ([system]) => {
      expect(system.content).toContain("终端日志");
      expect(system.content).toContain(getTemplateComposition("terminal").brief);
      expect(system.content).not.toContain("漆器描金");
      return { output: JSON.stringify(templateGenerationExample), finishReason: "stop" };
    });
    expect(template.appearance.color).toBe(templateArtDirections.terminal.accent);
  });

  /** 旧配置恢复独立模板额度，管理员设置的润色上限仍按原值读取。 */
  it("从旧配置恢复模板输出额度", () => {
    const config = configSchema.parse({ ai: { polish: { outputLimit: 2000 } } });
    expect(config.ai.polish.outputLimit).toBe(2000);
    expect(config.ai.polish.templateOutputLimit).toBe(8000);
  });

  /** 原创渐变与路径转换为自包含图片，保存入口再次验证相同的图形。 */
  it("编译原创 SVG 背景与装饰并保留图内引用", () => {
    const svg = "<svg viewBox='0 0 794 1123'><defs><linearGradient id='ink'><stop offset='0%' stop-color='#136c63'/><stop offset='100%' stop-color='#d4ebe1'/></linearGradient></defs><path d='M600 0H794V220Z' fill='url(#ink)'/><circle cx='760' cy='1100' r='90' fill='none' stroke='#136c63' stroke-width='2'/></svg>";
    const result = compileResumeTemplate({ ...design, appearance: {
      theme: "minimal", paperBackgroundSvg: svg,
      paperDecorations: [{ svg: "<svg viewBox='0 0 100 100'><circle cx='50' cy='50' r='48' fill='#136c63'/></svg>", x: 80, y: 90, width: 10 }],
    } });
    expect(isPaperImage(result.appearance.paperBackground!)).toBe(true);
    expect(isPaperImage(result.appearance.paperDecorations![0].src)).toBe(true);
    expect(decodeURIComponent(result.appearance.paperBackground!)).toContain('fill="url(#ink)"');
    expect(result.appearance).not.toHaveProperty("paperBackgroundSvg");
    expect(result.appearance.paperDecorations![0]).not.toHaveProperty("svg");
    const unsafe = ["<script>alert(1)</script>", "<image href='https://example.com/a.png'/>", "<foreignObject><div>html</div></foreignObject>", "<rect width='20' onload='alert(1)'/>", "<path fill='url(https://example.com/a)'/>"];
    for (const fragment of unsafe) {
      const raw = "<svg viewBox='0 0 100 100'>" + fragment + "</svg>";
      expect(compilePaperSvg(raw)).toBeNull();
      expect(isPaperImage("data:image/svg+xml," + encodeURIComponent(raw))).toBe(false);
    }
  });

  /** SSE 忽略心跳和推理，截断与无效数据提供准确的失败原因。 */
  it("收集模板流式正文并识别输出上限", async () => {
    /** 用标准响应构造一次性 SSE，覆盖服务商常见结束标记。 */
    const stream = (events: string) => new Response(events).body!;
    const result = await readAICompletion(stream('data: \n\ndata: {"choices":[{"delta":{"reasoning_content":"private","content":"{\\"ok\\":true}"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'), () => {});
    expect(result.choices[0].message.content).toBe('{"ok":true}');
    await expect(readAICompletion(stream('data: {"choices":[{"delta":{"content":"{"},"finish_reason":"length"}]}\n\ndata: [DONE]\n\n'), () => {})).rejects.toMatchObject({ code: "AI_OUTPUT_LIMIT" });
    await expect(readAICompletion(stream('data: invalid\n\n'), () => {})).rejects.toMatchObject({ code: "AI_RESPONSE_INVALID" });
  });

  /** 复现真实服务的一列能力列表与重叠章节，完整保留节点并调整新草稿的初始位置。 */
  it("恢复单列排列并修复自由章节的重叠坐标", async () => {
    const raw = { ...templateGenerationExample, layout: "free", sections: [
      { title: "职业概要", position: { x: 0.06, y: 180, width: 0.88 }, blocks: [{ type: "paragraph", text: "具备八年产品设计经验，负责设计系统和业务产品体验。" }] },
      { title: "核心能力", position: { x: 0.06, y: 190, width: 0.4 }, blocks: [
        { type: "parallel", columns: 1, items: [{ label: "用户研究", value: 90 }, "可用性测试", { label: "交互设计", value: 92 }] },
      ] },
    ] };
    const { template } = await prepareTemplateGenerationAgent({ role: "产品设计师", brief: "", language: "zh-CN", layout: "free" })
      .run(async () => ({ output: JSON.stringify(raw), finishReason: "stop" }));
    const positions = Object.values(template.appearance.sectionPositions!);
    expect(positions[0]).toEqual({ x: 0.06, y: 248, widthPx: 699, avoidOverlap: true });
    expect(positions[1].y).toBeGreaterThan(250);
    expect(positions[1].widthPx).toBe(318);
    const document = documentSchema().nodeFromJSON(markdownManager().parse(template.markdown));
    expect(document.children.filter(({ type }) => type.name === "skillProgress").map((node) => node.textContent)).toEqual(["用户研究", "交互设计"]);
    expect(document.textContent).toContain("可用性测试");
  });
  /** 实际模型把右辅栏宽度误写成横坐标时，网格修复仍保留原生并排与双栏内容。 */
  it("修复互相覆盖的自由双栏网格", () => {
    const template = compileResumeTemplate({ ...design, layout: "free", sections: [
      { ...design.sections[0], position: { x: 0, y: 200, width: 0.66 } },
      { ...design.sections[1], position: { x: 0.34, y: 200, width: 0.33 } },
    ] });
    const [left, right] = Object.values(template.appearance.sectionPositions!);
    expect(left.y).toBe(200);
    expect(right.y).toBe(200);
    expect(left.x).toBeGreaterThan(0);
    expect(left.x! * 794 + left.widthPx!).toBeLessThan(right.x! * 794);
    expect(Math.round(right.x! * 794 + right.widthPx!)).toBeLessThanOrEqual(750);
  });
  /** 自动选版兼容模型缺省值和等价名称，并按已校验的章节结构恢复布局。 */
  it.each([
    { layout: undefined, request: "auto", structure: "plain", expected: "single" },
    { layout: "auto", request: "auto", structure: "columns", expected: "two" },
    { layout: "two-column", request: "auto", structure: "plain", expected: "two" },
    { layout: "free-form", request: "auto", structure: "positions", expected: "free" },
    { layout: "portfolio", request: "auto", structure: "positions", expected: "free" },
    { layout: "single", request: "auto", structure: "columns", expected: "single" },
    { layout: "portfolio", request: "two", structure: "positions", expected: "two" },
  ] as const)("恢复模型版式 $layout，表单 $request，章节 $structure", async ({ layout, request, structure, expected }) => {
    const raw = {
      ...templateGenerationExample,
      layout,
      sections: templateGenerationExample.sections.map((section, index) => ({
        ...section,
        ...(structure === "columns" ? { column: index === 0 ? "left" : "right" } : {}),
        ...(structure === "positions" ? { position: { x: 0.06, y: 180 + index * 350, width: 0.88 } } : {}),
      })),
    };
    const agent = prepareTemplateGenerationAgent({ role: "后端工程师", brief: "", language: "zh-CN", layout: request });
    const { template } = await agent.run(async () => ({ output: JSON.stringify(raw), finishReason: "stop" }));
    expect(template.markdown.includes("::: column-right")).toBe(expected === "two");
    expect(Object.keys(template.appearance.sectionPositions ?? {}).length).toBe(expected === "free" ? raw.sections.length : 0);
    expect((template.markdown.match(/^## /gm) ?? []).length).toBe(raw.sections.length);
  });

  /** 自由坐标、静态 HTML 和纸面图片通过同一编译入口保存，分页由纸面测量。 */
  it("编译带背景、装饰和 HTML 的多页自由布局", async () => {
    const agent = prepareTemplateGenerationAgent({
      role: "产品设计师", brief: "作品集", language: "zh-CN", layout: "free", designStyle: "bold", length: "multi",
    });
    const raw = {
      ...design,
      appearance: {
        theme: "minimal", fit: true, baseCss: "h1 { font-size: 40px; }",
        paperBackground: "/templates/decorations/1-056.png",
        paperBackgroundStyle: { fit: "cover", opacity: 12 },
        paperDecorations: [{ src: "/templates/decorations/1-052.png", x: 70, y: 4, width: 20, layer: "behind" }],
      },
      sections: [
        { title: "项目成果", position: { x: 0.06, y: 180, width: 0.88 }, blocks: [{ type: "html", html: "<div><h4>设计系统</h4><p>覆盖六条产品线</p></div>" }] },
        { ...design.sections[0], position: { x: 0.06, y: 1250, width: 0.88 } },
      ],
    };
    const { template } = await agent.run(async (messages) => {
      expect(messages[0].content).toContain("本次采用大胆设计");
      expect(messages[0].content).toContain("本次目标为多页简历");
      return { output: JSON.stringify(raw), finishReason: "stop" };
    });
    expect(template.appearance.fit).toBe(false);
    expect(template.appearance.paperBackground).toBe(raw.appearance.paperBackground);
    expect(template.appearance.paperBackgroundStyle).toEqual({ fit: "cover", x: 50, y: 50, zoom: 100, opacity: 12 });
    expect(template.appearance.paperDecorations?.[0]).toMatchObject({ name: "装饰图", width: 20 });
    expect(Object.values(template.appearance.sectionPositions ?? {})).toEqual([
      { x: 0.06, y: 306, widthPx: 699, avoidOverlap: true }, { x: 0.06, y: 1250, widthPx: 699, avoidOverlap: true },
    ]);
    const document = documentSchema().nodeFromJSON(markdownManager().parse(template.markdown));
    expect(document.children.some(({ type }) => type.name === "rawHtml")).toBe(true);
    expect(isPaperImage("/templates/decorations/../private.png")).toBe(false);
    expect(isPaperImage("https://example.com/image.png")).toBe(false);
  });

  /** 保留结构化设计里的原生组件和编辑器可加载的外观。 */
  it("编译双栏、并排、技能条和表格", () => {
    const draft = compileResumeTemplate(design);
    const document = documentSchema().nodeFromJSON(markdownManager().parse(draft.markdown));
    const types = new Set<string>();
    document.descendants(({ type }) => { types.add(type.name); });
    expect([...types]).toEqual(expect.arrayContaining(["twoColumnBlock", "parallelBlock", "skillProgress", "table"]));
    expect(draft.appearance).toMatchObject({ layout: "line", color: "#1688ff", sidebarWidth: 67 });
    expect(draft.appearance.baseCss).toContain("color-mix");
    expect(draft.appearance.photo).toBe("/templates/sample-portrait.jpg");
    expect(draft.appearance.photoScale).toBe(1.5);
    expect(compileResumeTemplate({ ...design, portrait: false }).appearance).toMatchObject({ photo: "", photoScale: 1 });
  });

  /** 随机模式可保留任意目录方向，也可完整编译没有预设编号的原创纸面。 */
  it("随机风格保留原创排版与跨组选择", async () => {
    const agent = prepareTemplateGenerationAgent({ role: "品牌设计师", brief: "以展品目录编排", layout: "single", designStyle: "random", length: "multi", language: "zh-CN" });
    const create = (appearance: Record<string, unknown>) => agent.run(async ([system]) => {
      expect(system.content).toContain("原创时省略 appearance.artDirection");
      // 产品 Agent 使用共享规则，包含按岗位区分的章节示例。
      expect(system.content).toContain("资深全栈工程师 · 工业视觉与物联网");
      expect(system.content).toContain("校招数据分析师 · 无全职经历");
      return { output: JSON.stringify({ ...templateGenerationExample, layout: "two", appearance }), finishReason: "stop" };
    });
    const custom = await create({ theme: "minimal", color: "#596A37", baseCss: "h2 { border-left: 7px solid #596A37; }", paperBackgroundSvg: "<svg viewBox='0 0 794 1123'><circle cx='12' cy='12' r='8'/></svg>" });
    expect(custom.template.appearance).toMatchObject({ color: "#596A37", fit: false, templateBaseStyle: "custom" });
    expect(custom.template.appearance.baseCss).toContain("border-left: 7px solid #596A37");
    expect(custom.template.appearance.baseCss).not.toContain("164px");
    expect(custom.template.markdown).not.toContain("::: columns");
    expect(isPaperImage(custom.template.appearance.paperBackground!)).toBe(true);
    const known = await create({ artDirection: "stickerSheet" });
    expect(known.template.appearance.color).toBe(templateArtDirections.stickerSheet.accent);
  });

  /** 同一份履历在六种海报方向中得到不同章节坐标及独立的印刷图形。 */
  it("海报生成使用所选构图和版画", async () => {
    const grids = new Set<string>();
    const graphics = new Set<string>();
    for (const artDirection of getTemplateDirections("posterArt")) {
      const { template } = await prepareTemplateGenerationAgent({ role: "品牌设计师", brief: "", language: "zh-CN", layout: "auto", artDirection })
        .run(async () => ({ output: JSON.stringify(templateGenerationExample), finishReason: "stop" }));
      const positions = Object.values(template.appearance.sectionPositions!);
      expect(positions).toHaveLength(templateGenerationExample.sections.length);
      grids.add(JSON.stringify(positions.map(({ x, widthPx }) => [x, widthPx])));
      expect(isPaperImage(template.appearance.paperBackground!)).toBe(true);
      graphics.add(template.appearance.paperBackground!);
    }
    expect(grids.size).toBe(6);
    expect(graphics.size).toBe(6);
  });

  /** 栏内连续成果卡、带参数的作品集链接及表格空格在反复保存后仍保持原值。 */
  it("双栏生成稿保留成果卡片、作品集地址和单元格文字", () => {
    const url = "https://example.com/brand_work?v=1&lang=zh#main";
    const card = "<article><h4>品牌识别</h4><p>覆盖六条产品线</p></article>";
    const draft = compileResumeTemplate({ ...design, contact: "作品集 " + url, sections: [design.sections[0],
      { title: "项目", column: "right", blocks: [{ type: "html", html: card }, { type: "paragraph", text: url },
        { type: "table", headers: ["项目", "进度"], rows: [["产品   设计", "已交付"]] }] }] });
    const parser = markdownManager();
    const schema = documentSchema();
    const doc = schema.nodeFromJSON(parser.parse(draft.markdown));
    const lane = doc.lastChild!.lastChild!;
    expect(lane.child(1).attrs.raw).toBe(card);
    expect(lane.child(2).firstChild!.marks[0].attrs.href).toBe(url);
    expect(lane.child(3).textContent).toContain("产品   设计");
    const saved = parser.serialize(doc.toJSON());
    expect(schema.nodeFromJSON(parser.parse(saved)).eq(doc)).toBe(true);
    expect(parser.serialize(parser.parse(saved))).toBe(saved);
  });

  /** 复现「陆亦舟」稿件的章节和三列表格，核对原生编辑后所有单元格仍在同一张表。 */
  it("陆亦舟稿件保留任职、独立项目和三列交付表", () => {
    const rows = [
      ["架构拆分与微前端化", "2024.03 — 2024.08", "模块边界定义、基座应用改造"],
      ["组件库与设计体系", "2024.06 — 2024.12", "120+ 组件、主题定制、文档站"],
      ["性能专项优化", "2025.01 — 2025.09", "渲染调度器、性能预算、监控面板"],
    ];
    const headers = ["阶段", "周期", "关键交付"];
    const draft = compileResumeTemplate({ ...design, heading: "陆亦舟", layout: "single",
      sections: [
        { title: "工作经历", blocks: [{ type: "entry", title: "星图互动 · 前端工程师", bullets: ["参与前端监控体系搭建。"] }] },
        { title: "项目经历", blocks: [{ type: "entry", title: "低代码搭建系统性能重构", bullets: ["重构渲染调度器。"] }] },
        { title: "项目交付", blocks: [{ type: "table", headers, rows }] },
      ],
    });
    const parser = markdownManager();
    const schema = documentSchema();
    const doc = schema.nodeFromJSON(parser.parse(draft.markdown));
    const saved = schema.nodeFromJSON(parser.parse(parser.serialize(doc.toJSON())));
    expect(saved.eq(doc)).toBe(true);
    expect(saved.children.filter(node => node.type.name === "heading").map(node => [node.attrs.level, node.textContent])).toEqual([
      [1, "陆亦舟"], [2, "工作经历"], [3, "星图互动 · 前端工程师"],
      [2, "项目经历"], [3, "低代码搭建系统性能重构"], [2, "项目交付"],
    ]);
    const tables = saved.children.filter(node => node.type.name === "table");
    expect(tables).toHaveLength(1);
    expect(tables[0].children.map(row => row.children.map(cell => cell.textContent))).toEqual([headers, ...rows]);
  });

  /** 模型把章节或表格塞进 HTML 时应报告具体章节，避免生成无法按原生结构编辑的草稿。 */
  it("拒绝通过成果卡片写入章节和表格", () => {
    for (const html of ["- 完成监控\n  ##", "<article><h2></h2></article>",
      "<article><table><tr><td>交付</td></tr></table></article>",
      '<article><img src="https://example.com/portrait.jpg"></article>']) {
      expect(() => compileResumeTemplate({ ...design, sections: [design.sections[0], {
        title: "项目交付", blocks: [{ type: "html", html }],
      }] })).toThrow(/「项目交付」/);
    }
  });

  /** 普通段落中的行首符号不会在正文切换时变成列表或分隔线。 */
  it("往返保留与 Markdown 块标记相似的占位文字", () => {
    const draft = compileResumeTemplate({
      ...design,
      subtitle: "1. [作品集地址]",
      sections: [
        {
          title: "填写说明 ##",
          column: "left",
          blocks: [
            { type: "paragraph", text: "- [联系邮箱]" },
            { type: "paragraph", text: "---" },
            { type: "paragraph", text: "::: left" },
            { type: "paragraph", text: "[作品集] https://example.com" },
          ],
        },
        design.sections[1],
      ],
    });
    const parser = markdownManager();
    const document = documentSchema().nodeFromJSON(parser.parse(draft.markdown));
    expect(document.child(1).textContent).toBe("1. [作品集地址]");
    const lane = document.child(2).child(0);
    expect(lane.firstChild?.textContent).toBe("填写说明 ##");
    expect(lane.child(1).textContent).toBe("- [联系邮箱]");
    expect(lane.child(2).textContent).toBe("---");
    expect(lane.child(3).textContent).toBe("::: left");
    expect(lane.child(4).lastChild?.marks[0].attrs.href).toBe("https://example.com");
  });

  /** 确定的用户版式优先于模型回显，缺失栏位与无效外观可直接恢复。 */
  it("接受围栏中的 JSON，并将经历分配到双栏的宽栏", async () => {
    const agent = prepareTemplateGenerationAgent({
      role: "产品设计师", brief: "突出作品集", layout: "two", language: "zh-CN",
    });
    const result = await agent.run(async (messages) => {
      expect(JSON.parse(messages[1].content)).toMatchObject({ role: "产品设计师", layout: "two" });
      const output = JSON.stringify({
        ...design,
        layout: "single",
        rationale: "将案例与辅助信息分栏。",
        appearance: { theme: "line", paperColor: "white", headingAccent: "band" },
        sections: design.sections.map((section) => ({ ...section, column: null })),
      });
      return { output: "```json\n" + output + "\n```", finishReason: "stop" };
    });
    expect(result.template.name).toBe(design.name);
    expect(result.template.appearance).toMatchObject({ theme: "line", paperColor: "#FCFBF7", sidebarWidth: 66 });
    const document = documentSchema().nodeFromJSON(markdownManager().parse(result.template.markdown));
    const columns = document.child(2);
    expect(columns.type.name).toBe("twoColumnBlock");
    expect(columns.child(0).firstChild?.textContent).toBe("设计技能");
    expect(columns.child(1).firstChild?.textContent).toBe("项目经历");
  });

  /** 复现真实模型给第 5 章的表格误加栏位，校验章节及原生表格完整写入。 */
  it("保留五章模板，清理第 5 章表格的多余栏位", async () => {
    const example = templateDesignSchema.parse(templateGenerationExample);
    const agent = prepareTemplateGenerationAgent({
      role: "后端工程师", brief: "第五章用表格", layout: "single", language: "zh-CN",
    });
    // 该复现按用户要求把项目对照表放在第五章，默认样例把它放在所属项目内。
    const table = templateGenerationExample.sections[2].blocks[1];
    const last = { title: "指标对照", blocks: [table] };
    const raw = {
      ...example,
      sections: [
        { ...example.sections[0], note: "岗位简介" },
        { ...example.sections[1], blocks: [{ ...example.sections[1].blocks[0], detail: null }] },
        ...example.sections.slice(2, 4),
        { ...last, blocks: [{ ...last.blocks[0], column: "right" }] },
      ],
    };
    expect(templateDesignSchema.safeParse(raw).success).toBe(false);
    const { template } = await agent.run(async () => ({ output: JSON.stringify(raw), finishReason: "stop" }));
    const document = documentSchema().nodeFromJSON(markdownManager().parse(template.markdown));
    const chapters = document.children.filter(({ type, attrs }) => type.name === "heading" && attrs.level === 2);
    expect(chapters.map(({ textContent }) => textContent)).toEqual(raw.sections.map(({ title }) => title));
    expect(document.lastChild?.type.name).toBe("table");
    expect(document.lastChild?.lastChild?.children.map(cell => cell.textContent)).toEqual(["平均故障定位时间", "40 分钟", "12 分钟"]);

    // 表头缺失时拒绝写回，并指出对应章节和正文块。
    const invalid = { ...example, sections: [
      ...example.sections.slice(0, 4),
      { ...last, blocks: [{ ...last.blocks[0], headers: [] }] },
    ] };
    await expect(agent.run(async () => ({ output: JSON.stringify(invalid), finishReason: "stop" })))
      .rejects.toMatchObject({
        code: "TEMPLATE_DESIGN_INVALID",
        message: "AI 返回的第 5 章第 1 个正文块的表头格式不正确，请重试。",
      });
  });

  /** 复现第 4 章七项列表，确认内容数量和多行并排都不会被当成格式错误。 */
  it("完整保留七项技能列表和六格并排，恢复模型常用文字包装", async () => {
    const names = ["React", "Vue", "TypeScript", "Node.js", "性能优化", "工程化", "测试"];
    const raw = {
      ...templateGenerationExample,
      sections: [
        ...templateGenerationExample.sections.slice(0, 3),
        { title: "技术专长", blocks: [{ type: "list", items: names.map((text) => ({ text })) }] },
        { title: "能力分布", blocks: [
          { type: "parallel", columns: "3", gap: "16", items: [
            { type: "paragraph", text: "前端研发\n交付" },
            { type: "skill", label: "工程化", value: "85%" },
            "性能优化", "协作", "设计", "测试",
          ] },
          { type: "entry", title: "研发成果", bullets: "提升交付质量\n完善回归验证", detail: null },
        ] },
      ],
    };
    const agent = prepareTemplateGenerationAgent({
      role: "前端工程师", brief: "展示完整技能", language: "zh-CN", layout: "single",
    });
    const { template } = await agent.run(async () => ({ output: JSON.stringify(raw), finishReason: "stop" }));
    const parser = markdownManager();
    const schema = documentSchema();
    const document = schema.nodeFromJSON(parser.parse(template.markdown));
    const skillHeading = document.children.findIndex((node) => node.textContent === "技术专长");
    const list = document.child(skillHeading + 1);
    expect(list.type.name).toBe("bulletList");
    expect(list.children.map((node) => node.textContent)).toEqual(names);
    const parallel = document.children.find((node) => node.type.name === "parallelBlock")!;
    expect(parallel.childCount).toBe(6);
    expect(parallel.attrs).toMatchObject({ columns: 3, gap: 16 });
    expect(parallel.firstChild?.textContent).toBe("前端研发 交付");
    expect(parallel.child(1).type.name).toBe("skillProgress");
    expect(parallel.child(1).attrs.value).toBe(85);
    expect(document.textContent).toContain("提升交付质量完善回归验证");
    expect(document.eq(schema.nodeFromJSON(parser.parse(parser.serialize(document.toJSON()))))).toBe(true);
  });

  /** 可恢复包装不会掩盖缺失内容或非法技能值，也不会将技能条偷偷降级为文字。 */
  it("拒绝缺失列表内容与超范围技能值，并提供无正文的诊断路径", async () => {
    const agent = prepareTemplateGenerationAgent({
      role: "前端工程师", brief: "", language: "zh-CN", layout: "single",
    });
    const blocks = [
      { type: "list", items: [] },
      { type: "list", items: [{ unsupported: "不能丢弃的内容" }] },
      { type: "parallel", columns: 2, items: [{ label: "工程化", value: 101 }] },
    ];
    for (const block of blocks) {
      const raw = { ...templateGenerationExample, sections: [
        ...templateGenerationExample.sections.slice(0, 3),
        { title: "技术专长", blocks: [block] },
      ] };
      await expect(agent.run(async () => ({ output: JSON.stringify(raw), finishReason: "stop" })))
        .rejects.toMatchObject({
          code: "TEMPLATE_DESIGN_INVALID",
          detail: { issues: [expect.objectContaining({
            path: expect.arrayContaining(["sections", 3, "blocks", 0, "items"]),
          })] },
        });
    }
  });

  /** 按失败阶段返回错误，保留正文结构检查和模型截断处理。 */
  it("区分输出截断、无效 JSON、无效章节与正文编译错误", async () => {
    const agent = prepareTemplateGenerationAgent({ role: "产品设计师", brief: "", layout: "auto", language: "zh-CN" });
    const brokenTable = {
      ...design, sections: [design.sections[0], {
        title: "成果", blocks: [{ type: "table", headers: ["指标", "成果"], rows: [["目标", "结果", "多余"]] }],
      }],
    };
    const cases = [
      [JSON.stringify(design), "length", "TEMPLATE_OUTPUT_INCOMPLETE"],
      ['{"name":', "stop", "TEMPLATE_JSON_INVALID"],
      [JSON.stringify({ ...design, sections: [] }), "stop", "TEMPLATE_DESIGN_INVALID"],
      [JSON.stringify(brokenTable), "stop", "TEMPLATE_COMPILATION_FAILED"],
    ];
    for (const [output, finishReason, code] of cases) {
      await expect(agent.run(async () => ({ output, finishReason }))).rejects.toMatchObject({ code });
    }
  });
});
