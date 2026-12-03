import { expect, test, type Locator } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createResume } from "@/features/resume/model/model";
import { configSchema } from "@/features/admin/settings/schema";
import { compileResumeTemplate } from "@/features/templates/config/compile-template";
import type {
  AuthorTemplate,
  CommunityCard,
} from "@/types/business/templates/community";

const user = {
  id: "author-1",
  wallet: "0x1234567890123456789012345678901234567890",
  nickname: "林予",
  credits: 1280,
  vip: false,
  admin: false,
};
/** 菜单与收起状态使用不同尺寸，实测图标与样张的两个中心点。 */
async function expectShuffleCentered(control: Locator) {
  const tile = control.locator(".template-style-shuffle");
  await expect(tile).toBeVisible();
  expect(await tile.evaluate(node => {
    const box = node.getBoundingClientRect();
    const icon = node.querySelector("svg")!.getBoundingClientRect();
    return Math.max(Math.abs(box.left + box.right - icon.left - icon.right), Math.abs(box.top + box.bottom - icon.top - icon.bottom)) / 2;
  })).toBeLessThan(1);
}
const resume = createResume(
  "产品设计师",
  "# 林予\n产品设计师\n\n## 项目经历\n\n负责产品体验与设计系统。",
);
const draft = {
  name: "留白 · 产品设计",
  description: "突出设计项目与作品集链接的单栏版式。",
  category: "产品设计",
  price: 12,
  markdown: resume.markdown,
  appearance: resume.appearance,
};

// 模拟作者会话的测试也使用独立额度响应，避免访问开发库。
test.beforeEach(async ({ page }) => {
  await page.route("**/api/platform/ai/quota", route => route.fulfill({ json: { limit: 3, remaining: 3 } }));
});

/** 从两个列表直达生成，账号余额为零时禁用提交；编辑器应用生成版式后保留原稿。 */
test("工作台 AI 模板入口共用额度并保留简历原稿", async ({ page }) => {
  const config = configSchema.parse({ ai: { polish: { enabled: true, name: "测试服务" } } });
  const generated = compileResumeTemplate({
    name: "作品集纸样", heading: "示例姓名", subtitle: "产品设计师", layout: "free",
    appearance: { theme: "minimal", artDirection: "blueprint" },
    sections: ["示例章节", "能力简介"].map(title => ({
      title, blocks: [{ type: "paragraph", text: "完成两轮验证。" }],
    })),
  });
  let remaining = 0;
  let submissions = 0;
  await page.route("**/api/platform/auth/session", route => route.fulfill({ json: { user } }));
  await page.route("**/api/platform/status", route => route.fulfill({ json: {
    database: true,
    config: { ...config, ai: { ...config.ai, polish: { ...config.ai.polish, revision: "a".repeat(64) } } },
  } }));
  await page.route("**/api/platform/ai/quota", route => route.fulfill({ json: { limit: 3, remaining } }));
  await page.route("**/api/platform/community/mine", route => route.fulfill({ json: [] }));
  await page.route("**/api/platform/ai/generate-template", route => {
    submissions++;
    expect(route.request().postDataJSON()).toMatchObject({ role: "产品设计师", brief: "" });
    expect(route.request().postData() ?? "").not.toContain("林予");
    remaining--;
    return route.fulfill({ json: { template: generated } });
  });
  await page.addInitScript((original) => {
    if (!localStorage.getItem("moge.library.v1"))
      localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, resumes: [original], history: {} }));
  }, resume);

  const dialog = page.getByRole("dialog", { name: "AI 生成模板" });
  await page.goto("/templates");
  await page.getByRole("link", { name: "AI 生成模板" }).click();
  await dialog.getByRole("textbox", { name: "目标岗位" }).fill("产品设计师");
  await expect(dialog.getByText(/今日 AI 剩余 0 \/ 3 次/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "生成模板", exact: true })).toBeDisabled();
  expect(submissions).toBe(0);

  await page.setViewportSize({ width: 375, height: 844 });
  await page.goto("/my-templates");
  const authorEntry = page.getByRole("link", { name: "AI 生成模板" });
  await expect(authorEntry).toBeInViewport();
  await authorEntry.click();
  await expect(dialog.getByText(/今日 AI 剩余 0 \/ 3 次/)).toBeVisible();

  remaining = 1;
  await page.goto("/editor/" + resume.id);
  const editorEntry = page.getByRole("button", { name: "AI 生成模板" });
  await expect(editorEntry).toBeInViewport();
  await editorEntry.click();
  await dialog.getByRole("textbox", { name: "目标岗位" }).fill("产品设计师");
  await expect(dialog.getByText(/今日 AI 剩余 1 \/ 3 次/)).toBeVisible();
  await dialog.getByRole("button", { name: "生成模板", exact: true }).click();
  await expect(dialog.getByText(/今日 AI 剩余 0 \/ 3 次/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "重新生成" })).toBeDisabled();
  const paper = dialog.locator("article").first();
  await expect(paper.getByRole("heading", { name: "林予" })).toBeVisible();
  await expect(paper.getByRole("heading", { name: "示例姓名" })).toHaveCount(0);
  await expect(paper.locator(".resume-photo")).toHaveCount(0);
  await dialog.getByRole("button", { name: "应用版式" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("textbox", { name: "简历名称" })).toHaveValue(resume.title);
  await page.getByRole("button", { name: "选择模板" }).click();
  await expect(page.getByRole("dialog", { name: "选择模板" }).getByText(generated.name)).toBeVisible();
  expect(submissions).toBe(1);
});

/** 模拟五章生成结果，在手机验证长列表与跨行并排的预览、应用和保存。 */
test("AI 模板从预览应用到社区草稿", async ({ page }, testInfo) => {
  const config = configSchema.parse({ ai: { polish: { enabled: true, name: "测试服务" } } });
  const revision = "a".repeat(64);
  const brief = "A4 双栏，突出作品集和设计系统";
  const generated = compileResumeTemplate({
    name: "设计系统作品集模板",
    heading: "许亦宁",
    subtitle: "产品设计师 · yining@example.com · 上海",
    layout: "two",
    appearance: { theme: "line", artDirection: "editorial", color: "#1745a0", sidebarWidth: 66, paperSize: "a4" },
    sections: [
      { title: "技能专长", column: "left", blocks: [{ type: "skill", label: "组件设计", value: 76 }] },
      // 模拟模型完成栏位复核后，将多段项目排在右侧宽栏。
      { title: "作品集项目", column: "right", blocks: ["组件库", "表单系统", "协作工作台"].map(title => ({
        type: "entry", title, bullets: ["搭建设计系统，统一六条产品线的交互规范。", "与研发协作建立评审和发布流程，收集一线使用反馈。"],
      })) },
      { title: "教育背景", column: "left", blocks: [{ type: "paragraph", text: "江城大学 · 数字媒体艺术 · 本科" }] },
      { title: "设计方法", column: "right", blocks: [
        { type: "list", items: ["用户访谈", "竞品分析", "信息架构", "交互原型", "视觉规范", "可用性测试", "无障碍设计"] },
        { type: "table", headers: ["阶段", "周期", "关键交付"], rows: [["组件库", "六个月", "主题定制"]] },
      ] },
      { title: "跨团队协作", column: "right", blocks: [{ type: "parallel", columns: 3, items: ["产品", "研发", "测试", "数据", "运营", "客户支持"] }] },
    ],
  });
  await page.route("**/api/platform/auth/session", (route) =>
    route.fulfill({ json: { user } }),
  );
  await page.route("**/api/platform/status", (route) => route.fulfill({
    json: { database: true, config: { ...config, ai: { ...config.ai, polish: { ...config.ai.polish, revision } } } },
  }));
  await page.route("**/api/platform/ai/generate-template", (route) => {
    // 生成请求只接收填写项及服务配置版本。
    expect(route.request().postDataJSON()).toEqual({
      role: "产品设计师", brief, language: "zh-CN", layout: "two", designStyle: "conservative", length: "auto", revision, consent: true,
    });
    return route.fulfill({ json: { template: generated } });
  });
  await page.route("**/api/platform/community/submissions", (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      draft: generated,
      coverImage: expect.stringMatching(/^\/9j\//),
    });
    return route.fulfill({ json: { id: "generated-1" } });
  });
  await page.route("**/api/platform/community/submissions/generated-1", (route) =>
    route.fulfill({ json: { id: "generated-1", status: "draft", draftRevision: 1, draft: { ...draft, ...generated } } }),
  );

  await page.goto("/my-templates/new");
  const trigger = page.getByRole("button", { name: "AI 生成模板" });
  await expect(trigger).toBeVisible();
  await page.setViewportSize({ width: 320, height: 844 });
  await expect(trigger).toBeInViewport();
  await expect(page.getByRole("button", { name: "保存草稿" })).toBeInViewport();
  const editor = page.getByLabel("可视化简历编辑区");
  // 手动创建没有预置照片，AI 结果应用后才使用固定示例照片。
  await expect(page.locator(".resume-photo")).toHaveCount(0);
  const original = await editor.innerText();
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "AI 生成模板" });
  // 窄屏切换分组后，只保留本组候选并恢复按岗位推荐。
  const styles = dialog.getByRole("button", { name: /设计风格/ });
  // 随机创作在生成后展示实际纸面，表单保留篇幅及栏数的选择。
  await styles.click();
  const random = page.getByRole("option", { name: "随机风格", exact: true });
  await expectShuffleCentered(random);
  await random.click();
  await expectShuffleCentered(styles);
  await expect(dialog.getByRole("button", { name: /具体风格/ })).toHaveCount(0);
  await expect(dialog.getByText("生成后预览本次构图")).toBeVisible();
  // 在手机实际选择贴纸风并确认主贴项目和小贴指标进入样张。
  await styles.click();
  await page.getByRole("option", { name: "贴纸风", exact: true }).click();
  await dialog.getByRole("button", { name: /具体风格/ }).click();
  await page.getByRole("option", { name: "贴纸拼贴", exact: true }).click();
  const sticker = dialog.frameLocator("iframe.template-generation-sample");
  await expect(sticker.getByRole("heading", { name: "协作评审工作台" })).toBeVisible();
  await expect(sticker.getByRole("heading", { name: "60% → 79%" })).toBeVisible();
  await styles.click();
  // 从手机样张库末行选新分组，检查首章真的切换到可读的前后对照表。
  await page.getByRole("option", { name: "设计评审", exact: true }).click();
  const proof = dialog.frameLocator("iframe.template-generation-sample");
  await expect(proof.getByRole("columnheader", { name: "改版后" })).toBeVisible();
  await styles.click();
  await page.getByRole("option", { name: "东方", exact: true }).click();
  await dialog.getByRole("button", { name: /具体风格/ }).click();
  await page.getByRole("option", { name: "漆器描金" }).click();
  await expect(dialog.getByText("漆器描金 · 风格示意")).toBeVisible();
  await styles.click();
  await page.getByRole("option", { name: "保守", exact: true }).click();
  await expect(dialog.getByRole("button", { name: /具体风格/ })).toContainText("按岗位推荐");
  await dialog.getByRole("textbox", { name: "目标岗位" }).fill("产品设计师");
  await dialog.getByRole("textbox", { name: "设计要求（可选）" }).fill(brief);
  await dialog.getByRole("button", { name: /模板布局/ }).click();
  await page.getByRole("option", { name: "双栏", exact: true }).click();
  await dialog.getByRole("button", { name: "生成模板", exact: true }).click();
  // 手机生成成功即转到纸面，标题在可视区域且预览承接键盘焦点。
  await expect(dialog.getByRole("region", { name: "模板预览", exact: true })).toBeFocused();
  await expect(dialog.getByRole("heading", { name: generated.name })).toBeInViewport();
  // 紧凑纸面在弹窗中过滤交互，只验证渲染的正文。
  await expect(dialog.locator("article")).toContainText("作品集项目");
  // 依据浏览器实测宽度核对标题所在列，覆盖纸面渲染对左右比例的解释。
  const projectColumns = dialog.locator(".resume-two-column").filter({ hasText: "作品集项目" }).first();
  const mainColumn = projectColumns.locator('[data-column="right"]').first();
  const sideColumn = projectColumns.locator('[data-column="left"]').first();
  await expect(mainColumn.getByRole("heading", { name: "作品集项目" })).toBeVisible();
  expect((await mainColumn.boundingBox())!.width).toBeGreaterThan((await sideColumn.boundingBox())!.width);
  await expect(dialog.locator("article")).toContainText("无障碍设计");
  await expect(dialog.locator("article")).toContainText("客户支持");
  // 核对模板预览中的三列交付表仍是一张表，表头和数据共用相同列结构。
  const deliveryTable = dialog.locator("article table");
  await expect(deliveryTable).toHaveCount(1);
  await expect(deliveryTable.locator("th")).toHaveText(["阶段", "周期", "关键交付"]);
  await expect(deliveryTable.locator("td")).toHaveText(["组件库", "六个月", "主题定制"]);
  // 专业方向也使用完整字级，已编译的规则覆盖主题自带标题装饰。
  await expect(dialog.locator("h1").first()).toHaveCSS("font-size", "50px");
  // 页首与原生双栏共用容器时，版头渐变应在正文之前结束。
  await expect(dialog.locator(".resume-section:has(> .resume-two-column)").first()).toHaveCSS("background-image", "none");
  const portrait = dialog.locator("article .resume-photo");
  await expect(portrait).toHaveAttribute("src", "/templates/sample-portrait.jpg");
  await expect.poll(() => portrait.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect.poll(() => portrait.evaluate((img) => (img as HTMLImageElement).offsetWidth)).toBe(120);
  await expect.poll(() => portrait.evaluate((img) => (img as HTMLImageElement).offsetHeight)).toBe(120);
  await expect(portrait).toHaveCSS("top", "48px");
  await expect(portrait).toHaveCSS("right", "48px");
  // 使用文字字形的实际行框检查，避免将整行标题容器误判为与照片相交。
  const overlapsHeaderText = await portrait.evaluate((img) => {
    const paper = img.closest(".resume-paper");
    const heading = paper?.querySelector("h1");
    if (!paper || !heading) return true;
    const header = heading.closest(".resume-section") ?? heading.parentElement;
    if (!header) return true;
    const photo = img.getBoundingClientRect();
    return [heading, ...header.querySelectorAll("p")].some((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return [...range.getClientRects()].some((text) =>
        text.left < photo.right && text.right > photo.left && text.top < photo.bottom && text.bottom > photo.top,
      );
    });
  });
  expect(overlapsHeaderText).toBe(false);
  expect(await editor.innerText()).toBe(original);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // 以桌面尺寸留存精致方向的真实纸面预览，核对编辑式版头和成果层级。
  await page.setViewportSize({ width: 1440, height: 1000 });
  await dialog.screenshot({ path: testInfo.outputPath("editorial-preview-desktop.png") });
  await page.setViewportSize({ width: 320, height: 844 });
  await dialog.getByRole("button", { name: "应用到草稿" }).click();
  await expect(editor).toContainText("许亦宁");
  await expect(editor).toContainText("组件设计");
  await expect(editor).toContainText("无障碍设计");
  await expect(editor.locator("table td")).toHaveText(["组件库", "六个月", "主题定制"]);
  // 切到纸面预览，确认应用到草稿后的照片仍保留生成尺寸。
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  const appliedPhoto = page.getByTestId("resume-paper").locator(".resume-photo");
  await expect(appliedPhoto).toHaveAttribute("src", "/templates/sample-portrait.jpg");
  await expect.poll(() => appliedPhoto.evaluate((img) => (img as HTMLImageElement).offsetWidth)).toBe(120);
  await expect.poll(() => appliedPhoto.evaluate((img) => (img as HTMLImageElement).offsetHeight)).toBe(120);
  await expect(appliedPhoto).toHaveCSS("top", "48px");
  await expect(appliedPhoto).toHaveCSS("right", "48px");
  await expect(editor.locator("[data-parallel] > *")).toHaveCount(6);
  await page.getByRole("button", { name: "保存草稿" }).click();
  await expect(page).toHaveURL(/\/my-templates\/generated-1$/);
});

/** 从真实风格选择器检查纸边集中线、格言气泡和自由布局的版头避让。 */
test("黑白漫画和格言气泡在工作台可读", async ({ page }, testInfo) => {
  const config = configSchema.parse({ ai: { polish: { enabled: true, name: "测试服务" } } });
  const motto = "从观察开始，用行动验证。把复杂问题讲清楚，再用可以重复的实践检验每一次判断，并把经验交给下一位接手的人。";
  const template = compileResumeTemplate({ name: "纸上观察", heading: "林予", subtitle: "产品设计师", motto,
    layout: "free", appearance: { theme: "minimal", artDirection: "mottoStripe" },
    sections: ["实践", "成果"].map(title => ({ title, blocks: [{ type: "paragraph", text: "完成两轮访谈与迭代。" }] })) });
  // 用较短的 A5 纸装下完整案例，检查连续纸面切成多页后每页仍绘制四边。
  const manga = compileResumeTemplate({ name: "黑白漫画", heading: "林予", subtitle: "产品设计师",
    layout: "single", appearance: { theme: "minimal", artDirection: "penBurst", paperSize: "a5", pagePadding: 24,
      // 模型返回的深色满版背景由固定集中线替换。
      paperBackgroundSvg: "<svg viewBox='0 0 794 1123'><rect width='794' height='1123' fill='black'/></svg>" },
    sections: Array.from({ length: 5 }, (_, index) => ({ title: "项目分镜 " + (index + 1),
      blocks: [{ type: "list", items: Array.from({ length: 4 }, () =>
        "跟随设计师重走评审流程，记录交接中断的位置。修订后邀请原测试者完成同一任务，对比处理时间。") }] })) });
  await page.route("**/api/platform/auth/session", route => route.fulfill({ json: { user } }));
  await page.route("**/api/platform/status", route => route.fulfill({ json: { database: true,
    config: { ...config, ai: { ...config.ai, polish: { ...config.ai.polish, revision: "c".repeat(64) } } } } }));
  await page.route("**/api/platform/ai/generate-template", route => route.fulfill({
    json: { template: route.request().postDataJSON().artDirection === "penBurst" ? manga : template },
  }));
  await page.goto("/my-templates/new");
  await page.getByRole("button", { name: "AI 生成模板" }).click();
  const dialog = page.getByRole("dialog", { name: "AI 生成模板" });
  const styles = dialog.getByRole("button", { name: /设计风格/ });
  await styles.click();
  await page.getByRole("option", { name: "漫画风", exact: true }).click();
  await dialog.getByRole("button", { name: /具体风格/ }).click();
  await page.getByRole("option", { name: "黑白漫画 · 集中线" }).click();
  const specimen = dialog.frameLocator("iframe");
  await expect(specimen.locator(".resume-section svg").first()).toBeVisible();
  await expect(specimen.locator(".edge path")).toHaveAttribute("fill", "#151515");
  expect(await page.evaluate(async () => {
    const img = new Image();
    img.src = "/templates/decorations/print-penburst.png";
    await img.decode();
    return img.naturalWidth;
  })).toBe(720);
  await dialog.screenshot({ path: testInfo.outputPath("manga-paper.png") });
  await styles.click();
  await page.getByRole("option", { name: "人生格言", exact: true }).click();
  await expect(specimen.locator("blockquote p")).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(specimen.locator("blockquote")).toHaveCSS("background-image", /data:image\/svg\+xml/);
  // 样张和正式纸面都要求横幅的下沿位于姓名上方。
  expect(await specimen.locator("blockquote").evaluate(element =>
    element.getBoundingClientRect().bottom < element.ownerDocument.querySelector("h1")!.getBoundingClientRect().top)).toBe(true);
  await dialog.getByRole("textbox", { name: "目标岗位" }).fill("产品设计师");
  await dialog.getByRole("button", { name: "生成模板", exact: true }).click();
  const quote = dialog.locator(".editor-paper-sheet").first().locator("blockquote");
  await expect(quote).toHaveText(motto);
  await expect(quote).toHaveCSS("border-left-width", "0px");
  await expect(quote.locator("p")).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(quote).toHaveCSS("background-image", /motto-masthead-zh\.png/);
  expect(await quote.evaluate(async (element) => {
    const artwork = new Image();
    artwork.src = getComputedStyle(element).backgroundImage.slice(5, -2);
    await artwork.decode();
    const bubble = element.querySelector("p")!.getBoundingClientRect();
    const paper = element.closest(".resume-paper")!;
    const portrait = paper.querySelector(".resume-photo")!.getBoundingClientRect();
    const section = paper.querySelector("[data-avoid-overlap]")!.getBoundingClientRect();
    const heading = paper.querySelector("h1")!.getBoundingClientRect();
    return artwork.naturalWidth > 0 && bubble.left > element.getBoundingClientRect().left
      && bubble.right <= portrait.left && bubble.bottom < heading.top && heading.bottom < section.top
      && element.querySelector("p")!.scrollWidth <= element.querySelector("p")!.clientWidth;
  })).toBe(true);
  await dialog.screenshot({ path: testInfo.outputPath("motto-paper.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(quote).toHaveText(motto);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await styles.click();
  await page.getByRole("option", { name: "漫画风", exact: true }).click();
  await dialog.getByRole("button", { name: /具体风格/ }).click();
  await page.getByRole("option", { name: "黑白漫画 · 集中线" }).click();
  await dialog.getByRole("button", { name: "重新生成", exact: true }).click();
  // 有证件照的稿件收起纸飞机，释放插图原先占用的姓名区域。
  const mangaPage = dialog.locator(".editor-paper-sheet").first();
  await expect(mangaPage.locator(".resume-photo")).toBeVisible();
  const mangaHeader = mangaPage.locator(".resume-section").filter({ has: page.getByRole("heading", { level: 1, name: "林予" }) });
  await expect(mangaHeader).toHaveCSS("background-image", "none");
  await expect(mangaHeader).toHaveCSS("padding-right", "164px");
  const backgrounds = dialog.locator(".editor-paper-sheet .editor-paper-background");
  const continuedBackground = backgrounds.nth(1).locator("[data-paper-images] > div");
  await expect(continuedBackground).toHaveCSS("background-image", /data:image\/svg\+xml.*%23151515/);
  await expect(continuedBackground).toHaveCSS("background-size", "contain");
  await expect(continuedBackground).toHaveCSS("background-position", "50% 0%");
  const pageImages = await backgrounds.evaluateAll(layers => layers.map(layer =>
    [...layer.querySelectorAll("div")].map(node => getComputedStyle(node).backgroundImage).find(image => image.startsWith("url"))));
  expect(pageImages.every(image => image && image === pageImages[0])).toBe(true);
});

/** 核对短稿一页、首页通栏与教育章节贴近页尾时的实际分页位置。 */
test("视觉实验支持首页双栏与续页通栏", async ({ page }, testInfo) => {
  const config = configSchema.parse({ ai: { polish: { enabled: true, name: "测试服务" } } });
  const template = compileResumeTemplate({
    name: "创意技术工程师", heading: "林予", subtitle: "交互装置与创意编程", layout: "splitCover",
    appearance: { theme: "minimal", artDirection: "moire" },
    sections: [...[
      ["职业简介", "与三位舞美设计师完成实时光栅投影，协调搭建、校准与演出交付。"], ["技术专长", "实时渲染、投影映射、时序校准。"],
      ["光场装置", "为双通道投影设计标定流程，将测试图案配准到移动布景。"], ["现场验证", "记录两轮彩排中的丢帧情况，调整采样预算，最终通过连续播放验收。"],
    ].map(([title, text]) => ({ title, blocks: [{ type: "paragraph", text }] })), {
      title: "教育背景", blocks: [{ type: "entry", title: "上海交通大学 · 硕士", detail: "2016.09 — 2019.06",
        bullets: ["研究方向为钢与混凝土组合结构。"] }],
    }],
  });
  await page.route("**/api/platform/auth/session", route => route.fulfill({ json: { user } }));
  await page.route("**/api/platform/status", route => route.fulfill({ json: { database: true,
    config: { ...config, ai: { ...config.ai, polish: { ...config.ai.polish, revision: "c".repeat(64) } } } } }));
  await page.route("**/api/platform/ai/generate-template", route => {
    expect(route.request().postDataJSON()).toMatchObject({ designStyle: "experimental", layout: "splitCover", length: "auto" });
    return route.fulfill({ json: { template } });
  });
  await page.route("**/api/platform/community/submissions", route => {
    expect(route.request().postDataJSON().draft.markdown).toBe(template.markdown);
    return route.fulfill({ json: { id: "split-cover" } });
  });
  await page.route("**/api/platform/community/submissions/split-cover", route => route.fulfill({ json: {
    id: "split-cover", status: "draft", draftRevision: 1, draft: { ...draft, ...template },
  } }));
  await page.goto("/my-templates/new");
  await page.getByRole("button", { name: "AI 生成模板" }).click();
  const dialog = page.getByRole("dialog", { name: "AI 生成模板" });
  await dialog.getByRole("button", { name: /设计风格/ }).click();
  await page.getByRole("option", { name: "视觉实验" }).click();
  await dialog.getByRole("button", { name: /模板布局/ }).click();
  await page.getByRole("option", { name: "摘要双栏 · 正文通栏" }).click();
  await expect(dialog.frameLocator("iframe").locator(".columns")).toHaveCount(1);
  await dialog.locator("iframe").screenshot({ path: testInfo.outputPath("experimental-cover.png") });
  await dialog.getByRole("button", { name: "查看续页样张" }).click();
  await expect(dialog.frameLocator("iframe").getByRole("heading", { name: "评审流程对照" })).toBeVisible();
  await expect(dialog.frameLocator("iframe").locator(".columns")).toHaveCount(0);
  await dialog.locator("iframe").screenshot({ path: testInfo.outputPath("experimental-continuation.png") });
  await dialog.getByRole("textbox", { name: "目标岗位" }).fill("创意技术工程师");
  await dialog.getByRole("button", { name: "生成模板", exact: true }).click();
  const sheets = dialog.locator(".editor-paper-sheet");
  await expect(sheets).toHaveCount(1);
  const chapter = sheets.first().locator("h2").filter({ hasText: "光场装置" });
  await expect.poll(async () => chapter.evaluate(h => {
    const paper = h.closest(".editor-paper-sheet")!.getBoundingClientRect();
    const rect = h.getBoundingClientRect();
    const section = h.closest(".resume-section")!.getBoundingClientRect();
    return rect.top > paper.top && rect.bottom < paper.bottom && section.width > paper.width * 0.8;
  })).toBe(true);
  // 用实测位置把教育标题放到可用高度的最后一行，避免测试依赖机器字体或固定字号。
  const source = page.locator("[data-paper-preview-source] .resume-paper");
  await source.evaluate(paper => {
    const heading = Array.from(paper.querySelectorAll("h2")).find(h => h.textContent === "教育背景")!;
    const spacer = document.createElement("div");
    spacer.dataset.testSpacer = "";
    heading.before(spacer);
    const rect = heading.getBoundingClientRect();
    const boundary = paper.getBoundingClientRect().width * 297 / 210 - parseFloat(getComputedStyle(paper).paddingBottom);
    spacer.style.height = Math.max(0, boundary - (rect.bottom - paper.getBoundingClientRect().top) - 2) + "px";
  });
  await expect(sheets).toHaveCount(2);
  await expect.poll(() => sheets.nth(1).evaluate(sheet => {
    const clip = sheet.querySelector(".editor-paper-slice")!.getBoundingClientRect();
    const nodes = Array.from(sheet.querySelectorAll("h2,h3,p,li")).filter(node =>
      ["教育背景", "上海交通大学 · 硕士", "2016.09 — 2019.06", "研究方向为钢与混凝土组合结构。"].includes(node.textContent ?? ""));
    return nodes.length === 4 && nodes.every(node => {
      const rect = node.getBoundingClientRect();
      return rect.top >= clip.top - 1 && rect.bottom <= clip.bottom + 1;
    });
  })).toBe(true);
  await source.locator("[data-test-spacer]").evaluate(node => node.remove());
  await expect(sheets).toHaveCount(1);
  await dialog.getByRole("button", { name: "应用到草稿" }).click();
  await page.getByRole("button", { name: "保存草稿" }).click();
  await expect(page).toHaveURL(/\/my-templates\/split-cover$/);
  await page.reload();
  // 桌面工作台同时显示编辑器与分页纸面，重载后直接检查持久化结果。
  await expect(page.getByTestId("resume-paper").locator(".resume-two-column")).toHaveCount(1);
});

/** 比较空间方向的纸样，并核对编译后的三联章节确实在纸面并排。 */
test("空间构图样张和生成稿呈现不同章节轨道", async ({ page }, testInfo) => {
  const config = configSchema.parse({ ai: { polish: { enabled: true, name: "测试服务" } } });
  const template = compileResumeTemplate({
    name: "协作产品设计", heading: "林予", subtitle: "资深产品设计师", contact: "上海 · yu.lin@example.com",
    // 大行距与加大的正文能触发估高之外的真实碰撞，通栏末章应越过最高的一栏。
    layout: "free", appearance: { theme: "minimal", artDirection: "triptych", baseCss: "p { font-size: 30px; line-height: 2; }" },
    sections: [
      ["问题", "六个团队的反馈散落在不同版本中。".repeat(4)], ["行动", "将每条反馈关联到设计版本与负责人。"],
      ["验证", "两轮测试中任务完成率从 60% 提升至 79%。"], ["工作经历", "负责协作工作台的研究与设计，协调六个团队试点与推广。"],
    ].map(([title, text]) => ({ title, blocks: [{ type: "paragraph", text }] })),
  });
  await page.route("**/api/platform/auth/session", route => route.fulfill({ json: { user } }));
  await page.route("**/api/platform/status", route => route.fulfill({ json: { database: true,
    config: { ...config, ai: { ...config.ai, polish: { ...config.ai.polish, revision: "c".repeat(64) } } } } }));
  await page.route("**/api/platform/ai/generate-template", route => {
    expect(route.request().postDataJSON()).toMatchObject({ designStyle: "spatial", artDirection: "triptych", layout: "auto" });
    return route.fulfill({ json: { template } });
  });
  await page.goto("/my-templates/new");
  await page.getByRole("button", { name: "AI 生成模板" }).click();
  const dialog = page.getByRole("dialog", { name: "AI 生成模板" });
  await dialog.getByRole("button", { name: /设计风格/ }).click();
  await page.getByRole("option", { name: "空间构图", exact: true }).click();
  const chapters = dialog.frameLocator("iframe").locator("section.resume-section");
  // 在相同岗位和纸型下，至少三种排法应出现完全不同的章节轮廓。
  for (const [id, label] of [["staircase", "阶梯履历"], ["fanFold", "风琴错落"], ["triptych", "三联折页"]]) {
    await dialog.getByRole("button", { name: /具体风格/ }).click();
    await page.getByRole("option", { name: label, exact: true }).click();
    await expect(chapters).toHaveCount(id === "fanFold" ? 5 : 4);
    const boxes = await chapters.evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()));
    expect(boxes[1].x).toBeGreaterThan(boxes[0].x);
    if (id === "triptych") expect(boxes[1].y).toBe(boxes[0].y);
    else expect(boxes[1].y).toBeGreaterThan(boxes[0].y);
    await dialog.locator("iframe").screenshot({ path: testInfo.outputPath(id + ".png") });
  }
  await dialog.getByRole("textbox", { name: "目标岗位" }).fill("产品设计师");
  await dialog.getByRole("button", { name: "生成模板", exact: true }).click();
  const sections = dialog.locator(".editor-paper-sheet").first().locator("[data-section-position]");
  await expect(sections).toHaveCount(4);
  const boxes = await sections.evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()));
  expect(boxes[2].top).toBeCloseTo(boxes[0].top, 0);
  expect(boxes[1].left).toBeGreaterThan(boxes[0].right);
  expect(boxes[2].left).toBeGreaterThan(boxes[1].right);
  expect(boxes[3].top).toBeGreaterThan(Math.max(...boxes.slice(0, 3).map(b => b.bottom)));
});

/** 从可选样张进入真实分页纸面，检查移动章节后曲线节点跟随。 */
test("曲线时间轴从样张到可移动章节", async ({ page }, testInfo) => {
  const config = configSchema.parse({ ai: { polish: { enabled: true, name: "测试服务" } } });
  const generated = compileResumeTemplate({
    name: "产品设计师履历", heading: "林予", subtitle: "产品设计师 · 协作体验",
    contact: "上海 · yu.lin@example.com", layout: "free", portrait: false,
    appearance: { theme: "minimal", artDirection: "curveTimeline" },
    sections: [
      ["2014–2018", "视觉传达 · 江城大学", "主修信息设计与字体排印，毕业项目聚焦公共导视。"],
      ["2018–2022", "产品设计师 · 原点工作室", "负责协作工具的交互设计，梳理从设计评审到研发交付的流程。"],
      ["2022–2024", "设计负责人 · 组件库试点", "与三个产品团队试点共享组件库，建立版本评审机制。"],
      ["2025–2026", "跨团队设计系统", "将组件规范推广到六个团队，评审耗时缩短 32%。"],
    ].map(([title, role, detail]) => ({ title, blocks: [{ type: "entry", title: role, bullets: [detail] }] })),
  });
  await page.route("**/api/platform/auth/session", route => route.fulfill({ json: { user } }));
  await page.route("**/api/platform/status", route => route.fulfill({ json: { database: true,
    config: { ...config, ai: { ...config.ai, polish: { ...config.ai.polish, revision: "c".repeat(64) } } } } }));
  await page.route("**/api/platform/ai/generate-template", route => {
    expect(route.request().postDataJSON()).toMatchObject({ artDirection: "curveTimeline", layout: "auto" });
    return route.fulfill({ json: { template: generated } });
  });
  await page.goto("/my-templates/new");
  await page.getByRole("button", { name: "AI 生成模板" }).click();
  const dialog = page.getByRole("dialog", { name: "AI 生成模板" });
  await dialog.getByRole("button", { name: /设计风格/ }).click();
  await page.getByRole("option", { name: "编年", exact: true }).click();
  await dialog.getByRole("button", { name: /具体风格/ }).click();
  await page.getByRole("option", { name: "曲线时间轴" }).click();
  await expect(dialog.frameLocator("iframe").locator("circle")).toHaveCount(4);
  await dialog.getByRole("textbox", { name: "目标岗位" }).fill("产品设计师");
  await dialog.getByRole("button", { name: "生成模板", exact: true }).click();
  const sheet = dialog.locator(".editor-paper-sheet").first();
  await expect(sheet.locator("[data-timeline-curve] circle")).toHaveCount(4);
  await expect(sheet.locator("[data-timeline-curve] path")).toHaveAttribute("d", /C.*C.*C/);
  // 较窄的桌面预览按宽度缩放纸张，整张 A4 可同时落在滚动窗口内。
  await page.setViewportSize({ width: 810, height: 1150 });
  await expect(sheet).toBeInViewport({ ratio: 0.99 });
  await sheet.screenshot({ path: testInfo.outputPath("curve-timeline.png") });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await dialog.getByRole("button", { name: "应用到草稿" }).click();
  await page.getByText("自由布局", { exact: true }).click();
  const source = page.getByTestId("resume-paper");
  const circle = source.locator("[data-timeline-curve] circle").first();
  const y = Number(await circle.getAttribute("cy"));
  const handle = page.getByRole("button", { name: "自由移动2014–2018", exact: true }).first();
  await handle.press("Shift+ArrowDown");
  await expect.poll(async () => Number(await circle.getAttribute("cy"))).toBeCloseTo(y + 24, 0);
});

/** 大胆设计的配置、跨页内容和纸面素材经预览、应用、保存后保持一致。 */
test("大胆模板保留自由布局、背景装饰和多页 HTML", async ({ page }, testInfo) => {
  const config = configSchema.parse({ ai: { polish: { enabled: true, name: "测试服务" } } });
  const revision = "b".repeat(64);
  const generated = compileResumeTemplate({
    name: "视觉设计作品集",
    heading: "林予",
    subtitle: "视觉设计师 · linyu@example.com",
    layout: "free",
    appearance: {
      theme: "minimal", artDirection: "blueprint", fit: false,
      baseCss: "h4 { color: #1745a0; }",
      // 原创 SVG 经过与服务端相同的编译器，覆盖预览、移动端和封面保存。
      paperBackgroundSvg: "<svg viewBox='0 0 794 1123'><path d='M550 0H794V180Z' fill='#dce9f5'/><circle cx='780' cy='1080' r='120' fill='none' stroke='#b4cce3' stroke-width='4'/></svg>",
      paperBackgroundStyle: { fit: "cover", x: 50, y: 50, zoom: 100, opacity: 12 },
      paperDecorations: [{ svg: "<svg viewBox='0 0 100 100'><circle cx='50' cy='50' r='45' fill='none' stroke='#1745a0' stroke-width='2'/><path d='M5 50H95M50 5V95' stroke='#1745a0'/></svg>", name: "原创轨道", x: 72, y: 3, width: 18, layer: "behind" }],
    },
    sections: [
      { title: "设计价值", position: { x: 0.08, y: 200, width: 0.84 }, blocks: [{ type: "paragraph", text: "八年品牌与数字产品设计经验，擅长把业务目标转化为清晰的品牌叙事和可复用体验。曾负责六条产品线的视觉升级，协同产品、市场与研发团队完成从策略定义到上线验证的完整交付。" }] },
      { title: "成果速览", position: { x: 0.08, y: 430, width: 0.56 }, blocks: [{ type: "html", html: "<div><article><h4>+42%</h4><p>核心流程完成率，经过两轮用户验证</p></article><article><h4>6 条线</h4><p>统一品牌识别与跨端设计规范</p></article></div>" }] },
      { title: "能力与工具", position: { x: 0.68, y: 430, width: 0.24 }, blocks: [{ type: "list", items: ["品牌策略与视觉系统", "交互原型与可用性测试", "Figma · Adobe CC", "设计系统与团队协作"] }] },
      { title: "工作经历", position: { x: 0.08, y: 730, width: 0.56 }, blocks: [{ type: "entry", title: "青禾科技 · 资深视觉设计师", detail: "2021.06—至今", bullets: ["负责企业级协作产品与营销触点的品牌体验，建立跨产品线一致的视觉语言。", "与产品和研发共同重构关键任务流程，使新用户首次完成率提升 42%。", "维护 180 余个组件和图形规范，常规活动页面的设计交付周期缩短 35%。"] }] },
      { title: "代表项目", position: { x: 0.68, y: 730, width: 0.24 }, blocks: [{ type: "paragraph", text: "协作平台品牌焕新 · 2024.02—2024.08 · 品牌策略、产品视觉和发布内容一体推进。" }] },
      { title: "完整项目案例", position: { x: 0.08, y: 1280, width: 0.84 }, blocks: [{ type: "entry", title: "品牌体验升级", detail: "2024.03—2024.12 · 设计负责人", bullets: ["基于访谈、竞品研究和业务目标梳理品牌定位，提出清晰的视觉识别原则。", "将新品牌系统延展至产品界面、官网、活动与销售材料，统一六条产品线的体验。", "建立组件和交付规范，与研发完成分阶段迁移，保证旧版兼容和线上质量。", "通过可用性测试与上线数据复盘，核心流程完成率提升 42%，品牌认知度提升 18%。"] }] },
      { title: "方法与影响", position: { x: 0.08, y: 1740, width: 0.84 }, blocks: [{ type: "entry", title: "设计系统从 0 到 1", detail: "2022.05—2023.01 · 核心设计成员", bullets: ["盘点多端产品中的重复模式，建立颜色、字体、间距与组件的基础规范。", "组织设计评审和使用培训，推动 4 个业务团队共同采用并持续贡献。", "建立组件发布与反馈机制，让常规页面搭建时间减少约三分之一。"] }] },
    ],
  });
  await page.route("**/api/platform/auth/session", (route) => route.fulfill({ json: { user } }));
  await page.route("**/api/platform/status", (route) => route.fulfill({ json: {
    database: true, config: { ...config, ai: { ...config.ai, polish: { ...config.ai.polish, revision } } },
  } }));
  await page.route("**/api/platform/ai/generate-template", (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ layout: "free", designStyle: "bold", artDirection: "blueprint", length: "multi" });
    return route.fulfill({ json: { template: generated } });
  });
  await page.route("**/api/platform/community/submissions", (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ draft: generated, coverImage: expect.stringMatching(/^\/9j\//) });
    return route.fulfill({ json: { id: "bold-template" } });
  });
  await page.route("**/api/platform/community/submissions/bold-template", (route) => route.fulfill({ json: {
    id: "bold-template", status: "draft", draftRevision: 1, draft: { ...draft, ...generated },
  } }));
  await page.goto("/my-templates/new");
  await page.getByRole("button", { name: "AI 生成模板" }).click();
  const dialog = page.getByRole("dialog", { name: "AI 生成模板" });
  const styles = dialog.getByRole("button", { name: /设计风格/ });
  await expect(styles).toContainText("保守");
  await styles.click();
  const gallery = page.getByRole("listbox", { name: "设计风格" });
  // 桌面样张库提供独立贴纸、印刷与叙事风格，随机图标保持居中。
  await expect(gallery.getByRole("option")).toHaveCount(25);
  await expect(gallery.getByRole("option", { name: "人生格言" })).toHaveCount(1);
  await expectShuffleCentered(gallery.getByRole("option", { name: "随机风格" }));
  await expect(gallery.getByRole("option", { name: "保守" })).toHaveAttribute("aria-selected", "true");
  await page.screenshot({ path: testInfo.outputPath("style-gallery-desktop.png") });
  // 方向键在样张间移动，确认后收起；再次打开和取消均保留当前选择。
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(styles).toContainText("大胆");
  await expect(gallery).toBeHidden();
  await styles.click();
  await expect(gallery.getByRole("option", { name: "大胆" })).toHaveAttribute("aria-selected", "true");
  await expect(gallery.getByRole("option", { name: "大胆" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(styles).toHaveAttribute("aria-expanded", "false");
  await expect(styles).toBeFocused();
  // 手选风格进入实际请求，桌面预览从弹窗顶边延伸到底部。
  await dialog.getByRole("button", { name: /具体风格/ }).click();
  await page.getByRole("option", { name: "工程蓝图" }).click();
  await expect(dialog.getByText("工程蓝图 · 风格示意")).toBeVisible();
  expect(await dialog.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const preview = element.querySelector(".template-generation-result")!.getBoundingClientRect();
    return Math.abs(preview.top - bounds.top) < 2 && Math.abs(preview.bottom - bounds.bottom) < 2;
  })).toBe(true);
  await dialog.getByRole("textbox", { name: "目标岗位" }).fill("视觉设计师");
  await dialog.getByRole("button", { name: /模板布局/ }).click();
  await page.getByRole("option", { name: "自由布局", exact: true }).click();
  await dialog.getByRole("button", { name: /目标篇幅/ }).click();
  await page.getByRole("option", { name: "展开多页", exact: true }).click();
  // 矮窗口中设置独立滚动，生成按钮始终露出，风格纸样实际载入所选字体与章节样式。
  await page.setViewportSize({ width: 1180, height: 700 });
  await expect(dialog.getByRole("button", { name: "生成模板", exact: true })).toBeInViewport();
  const sample = dialog.frameLocator("iframe.template-generation-sample");
  await expect(sample.locator("h2").first()).toHaveCSS("border-bottom-style", "dashed");
  await dialog.screenshot({ path: testInfo.outputPath("bold-settings-desktop.png") });
  await dialog.getByRole("button", { name: "生成模板", exact: true }).click();
  const preview = dialog.getByRole("region", { name: "模板分页预览" });
  await expect(preview.locator(".editor-paper-sheet")).toHaveCount(2);
  await expect(preview).toContainText("成果速览");
  await expect(preview).toContainText("完整项目案例");
  await expect(preview.locator('[data-section-position]')).not.toHaveCount(0);
  // 使用未缩放的计算样式验收，防止主题覆盖大字标题或自由章节丢失生成宽度。
  await expect(preview.locator("h1").first()).toHaveCSS("font-size", "62px");
  await expect.poll(() => preview.locator('[data-section-position]').first().evaluate((section: HTMLElement) => section.offsetWidth)).toBe(667);
  const decoration = preview.locator('[data-paper-decorations] img').first();
  await expect(decoration).toHaveAttribute("src", /^data:image\/svg\+xml,/);
  // 图形须实际解码成功，确保封面捕获能够取得可绘制的图片。
  await expect.poll(() => decoration.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await preview.scrollIntoViewIfNeeded();
  await dialog.screenshot({ path: testInfo.outputPath("bold-preview-mobile.png") });
  await dialog.getByRole("button", { name: "应用到草稿" }).click();
  await expect(page.getByLabel("可视化简历编辑区")).toContainText("成果速览");
  await page.getByRole("button", { name: "保存草稿" }).click();
  await expect(page).toHaveURL(/\/my-templates\/bold-template$/);
});

/** 访客可筛选并预览社区模板，匿名获取时显示钱包入口。 */
test("社区模板查找与纸面预览", async ({ page }, testInfo) => {
  const card: CommunityCard = {
    id: "community-1",
    name: draft.name,
    description: draft.description,
    category: draft.category,
    price: 12,
    paperSize: "letter",
    author: { nickname: "林予", avatar: user.wallet },
    versionId: "version-1",
    uses: 20,
    weekUses: 4,
    publishedAt: "2026-11-17T07:00:00Z",
    active: true,
    unlocked: false,
    own: false,
    cover: "/api/platform/community/community-1/cover?version=version-1",
  };

  await page.route("**/api/platform/auth/session", (route) =>
    route.fulfill({ json: { user: null } }),
  );
  await page.route("**/api/platform/status", (route) =>
    route.fulfill({
      json: { database: true, wallet: true, config: configSchema.parse({}) },
    }),
  );
  await page.route("**/api/platform/community?*", (route) => {
    const filter = new URL(route.request().url()).searchParams.get("filter");
    const rows = filter === "free" ? [] : [card];
    return route.fulfill({ json: { rows, total: rows.length, size: 15 } });
  });
  await page.route("**/api/community-paper/community-1?*", (route) => {
    expect(new URL(route.request().url()).searchParams.get("version")).toBe(card.versionId);
    // 发布纸面包含自定义章节样式、GFM 表格与需要滚动查看的续页。
    const html = `<article class="resume-paper theme-minimal compact" data-paper-size="letter"
      data-resume-style="test-paper" style="--resume-width:816px">
      <h1>林予</h1><h2>项目经历</h2>
      <table><thead><tr><th>阶段</th><th>交付</th></tr></thead>
      <tbody><tr><td>验证</td><td>设计系统</td></tr></tbody></table>
      ${"<p>项目成果说明</p>".repeat(90)}
      <h2>最后一节</h2><p>续页内容</p>
      <style>[data-resume-style="test-paper"] h2 { color: rgb(31, 72, 120) }</style>
      </article>`;
    return route.fulfill({ json: { html, paperSize: "letter", fontSize: 14, fit: false } });
  });
  await page.route("**/api/platform/community/community-1/cover?*", async (route) =>
    route.fulfill({ contentType: "image/jpeg", body: await readFile("public/templates/sample-portrait.jpg") }),
  );

  await page.goto("/templates");
  const communityTab = page.getByRole("tab", { name: "社区模板" });
  const platformTab = page.getByRole("tab", { name: "平台精选" });
  // 一级目录支持方向键切换，目录外的筛选与对话框沿用自己的选择状态。
  await communityTab.press("ArrowRight");
  await expect(platformTab).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "平台精选" })).toBeVisible();
  // 系统要求减少动态时，键盘仍能换页且选中线即时更新。
  await page.emulateMedia({ reducedMotion: "reduce" });
  await platformTab.press("ArrowLeft");
  await expect(communityTab).toHaveAttribute("aria-selected", "true");
  await expect(communityTab.locator(".tabs__indicator")).toHaveCSS(
    "transition-duration",
    "0s",
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const trigger = page.getByRole("button", { name: "预览 " + card.name });
  await expect(trigger).toBeVisible();
  // 紧凑排序仍有可访问名称，重建卡片也保留同一模板的纸台压纹。
  const stage = page.locator(".template-folio");
  // 卡片优先显示发布封面，打开详情后仍可浏览完整纸面。
  await expect(stage.locator(".template-cover")).toHaveAttribute("src", card.cover!);
  await expect.poll(() => stage.locator("img").evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  const stageStyle = (await stage.getAttribute("style"))!;
  expect(stageStyle).toContain("--folio-impressions");
  const sort = page.getByRole("button", { name: /社区模板排序/ });
  await sort.click();
  const sorted = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/api/platform/community" && url.searchParams.get("sort") === "latest";
  });
  await page.getByRole("option", { name: "最新上架" }).click();
  await sorted;
  await page.getByRole("radio", { name: "免费", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "没有匹配的社区模板" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "清除筛选" }).click();
  await expect(trigger).toBeVisible();
  await expect(stage).toHaveAttribute("style", stageStyle);
  await page.screenshot({
    path: testInfo.outputPath("template-center.png"),
    fullPage: true,
  });

  // 窄屏同时保留社区搜索、排序和筛选，操作区不会把页面撑宽。
  await page.setViewportSize({ width: 320, height: 844 });
  const search = page.getByRole("searchbox", { name: "搜索社区模板" });
  await expect(search).toBeInViewport();
  expect((await sort.boundingBox())!.y).toBeGreaterThan((await search.boundingBox())!.y);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: testInfo.outputPath("template-center-mobile.png"),
  });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: card.name });
  await expect(dialog.getByText("林予").first()).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "连接钱包并登录" }),
  ).toBeVisible();
  // 打开详情即可从首张纸面滚动到续页，样式仍随发布快照生效。
  const sheets = dialog.locator(".editor-paper-sheet");
  const firstPage = sheets.first();
  await expect(firstPage.getByRole("heading", { name: "项目经历" })).toHaveCSS("color", "rgb(31, 72, 120)");
  await expect(firstPage.getByRole("table").getByRole("cell", { name: "设计系统" })).toBeVisible();
  await expect.poll(() => sheets.count()).toBeGreaterThan(1);
  const continuation = sheets.getByRole("heading", { name: "最后一节" });
  await continuation.scrollIntoViewIfNeeded();
  await expect(continuation).toBeInViewport();
  expect(await firstPage.evaluate((node) => node.getBoundingClientRect().width)).toBeLessThan(390);
  await page.screenshot({
    path: testInfo.outputPath("community-preview-mobile.png"),
    animations: "disabled",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);

});

/** 以云端简历创建隔离草稿，保存后才能预览、确认并提交审核。 */
test("我的模板从云端简历创建并提交审核", async ({ page }, testInfo) => {
  const row: AuthorTemplate = {
    id: "draft-1",
    draft,
    draftRevision: 1,
    status: "draft",
    reviewReason: "",
    publishedVersion: null,
    active: false,
    updatedAt: "2026-11-17T07:00:00Z",
    uses: 0,
    earned: 0,
    subsidies: 0,
  };

  await page.route("**/api/platform/auth/session", (route) =>
    route.fulfill({ json: { user } }),
  );
  await page.route("**/api/platform/status", (route) =>
    route.fulfill({
      json: { database: true, wallet: false, config: configSchema.parse({}) },
    }),
  );
  await page.route("**/api/platform/community/mine", (route) =>
    route.fulfill({ json: [row] }),
  );
  await page.route("**/api/platform/community/submission-options", (route) =>
    route.fulfill({ json: [
      { namespace: "template.role", code: "designer", label: "产品设计师", active: true, metadata: {} },
      { namespace: "template.category", code: "design", label: "设计创意", active: true, metadata: {} },
      { namespace: "template.role", code: "通用", label: "通用", active: true, metadata: {} },
      { namespace: "template.category", code: "通用", label: "通用", active: true, metadata: {} },
    ] }),
  );
  await page.route("**/api/platform/resumes", (route) =>
    route.fulfill({
      json: [
        { id: resume.id, resume, updatedAt: resume.updatedAt, revision: 1 },
      ],
    }),
  );
  await page.route("**/api/platform/community/submissions", (route) => {
    expect(route.request().postDataJSON()).toEqual({ sourceId: resume.id });
    return route.fulfill({ json: { id: row.id } });
  });
  await page.route("**/api/platform/community/submissions/draft-1", (route) => {
    if (route.request().method() === "PATCH") {
      const payload = route.request().postDataJSON();
      expect(payload.revision).toBe(row.draftRevision);
      expect(payload.coverImage).toMatch(/^\/9j\//);
      expect(payload.draft).toMatchObject({ role: "产品设计师", category: "设计创意" });
      // 更新发布设置时，稿件身份仅由 URL 中的已保存 ID 决定。
      expect(payload.draft).not.toHaveProperty("id");
      row.draft = payload.draft;
      row.draftRevision += 1;
      row.hasCover = true;
    }
    return route.fulfill({ json: row });
  });
  await page.route(
    "**/api/platform/community/submissions/draft-1/submit",
    (route) => {
      expect(route.request().postDataJSON()).toEqual({
        confirmed: true,
        revision: row.draftRevision,
      });
      row.status = "pending";
      return route.fulfill({ json: { ok: true } });
    },
  );

  await page.goto("/my-templates");
  await expect(page.getByRole("region", { name: "作品概览" })).toBeVisible();
  await expect(
    page.getByRole("link", { name: /留白 · 产品设计/ }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("author-center.png"),
    fullPage: true,
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: testInfo.outputPath("author-center-mobile.png"),
  });
  await page.getByRole("link", { name: "发布模板", exact: true }).click();
  await expect(page).toHaveURL(/\/my-templates\/new$/);
  // 新建默认进入与后台相同的 V2 工作台，手机仍可切换到纸面。
  await expect(page.getByLabel("可视化简历编辑区")).toBeVisible();
  await expect(page.locator(".mg-workspace")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "返回我的模板" }),
  ).toHaveAttribute("href", "/my-templates");
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await expect(page.getByTestId("resume-paper").first()).toBeVisible();
  await page.getByRole("button", { name: "发布设置" }).click();
  await page.getByRole("link", { name: "从云端简历导入" }).click();
  await page.getByRole("button", { name: /模板来源/ }).click();
  await page.getByRole("option", { name: "产品设计师", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /产品设计师.*模板来源/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "创建独立投稿草稿" }).click();
  await expect(page).toHaveURL(/\/my-templates\/draft-1$/);
  await expect(page.getByLabel("可视化简历编辑区")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("author-workbench-mobile.png") });
  const preview = page.getByRole("button", { name: "提交审核", exact: true });
  await page.getByRole("button", { name: "发布设置" }).click();
  const settings = page.getByRole("dialog", { name: "发布设置" });
  const name = settings.getByRole("textbox", { name: "模板名称" });
  await name.fill("留白 · 产品简历");
  await expect(settings.getByText("唯一标识", { exact: true })).toHaveCount(0);
  await expect(settings.getByText("保存时会自动用模板第一页生成封面。")).toBeVisible();
  await settings.getByRole("button", { name: /^查看全部岗位/ }).click();
  await expect(page.getByRole("option", { name: "通用", exact: true })).toBeVisible();
  await page.getByRole("option", { name: "产品设计师" }).click();
  await settings.getByRole("button", { name: /^查看全部分类/ }).click();
  await expect(page.getByRole("option", { name: "通用", exact: true })).toBeVisible();
  await page.getByRole("option", { name: "设计创意", exact: true }).click();
  await settings.getByRole("button", { name: "关闭", exact: true }).last().click();
  await expect(settings).toBeHidden();
  await expect(preview).toBeDisabled();
  await page.getByRole("button", { name: "发布设置" }).click();
  await settings.getByRole("button", { name: "保存并提审" }).click();
  const dialog = page.getByRole("dialog", { name: "公开材料预览" });
  await expect(dialog.getByText("项目经历")).toBeVisible();
  // 点击可见标签，验证触屏操作能更新原生复选框。
  await dialog.getByText(/我已预览，完成隐私清理/).click();
  await expect(
    page.getByRole("checkbox", { name: /完成隐私清理/ }),
  ).toBeChecked();
  await dialog.getByRole("button", { name: "确认提交审核" }).click();
  const reviewStatus = page.getByRole("button", { name: "查看审核状态" });
  await reviewStatus.click();
  await expect(page.getByText(/当前提交版本已锁定/)).toBeVisible();
  // 管理员通过后的同一修订显示为已发布，并且无法再次进入审核队列。
  Object.assign(row, {
    status: "draft",
    active: true,
    publishedVersion: "published-1",
    publishedRevision: row.draftRevision,
  });
  await page.reload();
  await reviewStatus.click();
  await expect(page.getByText("已发布版本可在模板中心浏览。")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "前往模板中心" }),
  ).toHaveAttribute("href", "/templates");
  await expect(page.getByRole("button", { name: "确认提交审核" })).toHaveCount(0);
  await page
    .getByRole("dialog", { name: "审核状态" })
    .getByRole("button", { name: "关闭" })
    .click();
  await page.setViewportSize({ width: 320, height: 844 });
  await expect(page.getByRole("button", { name: "发布设置" })).toBeInViewport();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);

  // 桌面布局在作者工作台同时保留正文和纸面两栏。
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(page.getByLabel("可视化简历编辑区")).toBeVisible();
  await expect(page.getByTestId("resume-paper").first()).toBeVisible();
  await expect(page.locator(".mg-workspace")).toHaveCount(0);
  const workbench = await page.locator(".editor-page").boundingBox();
  expect(workbench?.width).toBe(1440);
  expect(workbench?.height).toBe(1000);
});
