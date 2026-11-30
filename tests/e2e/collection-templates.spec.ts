import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createResume } from "@/features/resume/model/model";
import { collectionTemplates } from "@/server/services/templates/collection/catalog";
import type { ResumeTemplate } from "@/types/business/templates/catalog";

/** 平台目录和预览应使用相同的原生纸面，旧 OCR 条目不再对外提供。 */
test("图片参考模板的卡片与详情共用发布样式", async ({ page, request }, testInfo) => {
  const response = await request.get("/api/templates");
  expect(response.ok()).toBeTruthy();
  const templates: ResumeTemplate[] = await response.json();
  expect(
    templates.filter(({ id }: { id: string }) =>
      /^collection-[1-5]-\d{3}$/.test(id),
    ),
  ).toHaveLength(0);

  // 有发布封面的模板也验证图片不可用时的原生纸面回退。
  await page.route("**/api/templates/image-2-001/cover?*", (route) => route.abort());
  // 等待客户端目录请求，避免点击发生在静态页面接管之前。
  const catalogReady = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/templates",
  );
  await page.goto("/templates");
  await catalogReady;
  await page.getByRole("tab", { name: "平台精选", exact: true }).click();
  const filters = page.getByRole("region", { name: "筛选模板" });
  const directions = filters.getByRole("radiogroup", { name: "求职方向" });
  const styles = filters.getByRole("radiogroup", { name: "版式风格" });
  // 求职方向来自新字典，版式风格选项沿用编辑器的基础样式名称。
  const general = directions.getByRole("radio", { name: "通用", exact: true });
  await expect(general).toBeVisible();
  await expect(directions.getByRole("radio", { name: "英文简历", exact: true })).toHaveCount(0);
  const categoryOptions = await directions.getByRole("radio").evaluateAll((radios) =>
    radios.map((radio) => radio.getAttribute("aria-label") ?? ""),
  );
  const styleOptions = await styles.getByRole("radio").evaluateAll((radios) =>
    radios.map((radio) => radio.getAttribute("aria-label") ?? ""),
  );
  expect(categoryOptions.sort()).toEqual(["全部", ...new Set(templates.flatMap((t) => t.catalogCategory ? [t.catalogCategory] : []))].sort());
  expect(styleOptions.sort()).toEqual(["全部风格", ...new Set(templates.map((t) => t.style).filter(Boolean))].sort());
  await expect(styles.getByRole("radio", { name: "表格版式", exact: true })).toHaveCount(0);
  const firstDirection = directions.getByRole("radio", { name: "全部", exact: true });
  const lastDirection = directions.getByRole("radio", { name: "职能管理", exact: true });
  expect((await lastDirection.boundingBox())?.y).toBe((await firstDirection.boundingBox())?.y);
  await general.click();
  await expect(general).toBeChecked();
  const allStyles = styles.getByRole("radio", { name: "全部风格", exact: true });
  await expect(allStyles).toBeChecked();
  // 通用图集使用自定义样式，与极简预设没有交集。
  const minimal = styles.getByRole("radio", { name: "留白 · 极简", exact: true });
  await expect(minimal).toBeDisabled();
  await firstDirection.click();
  await minimal.click();
  await expect(general).toBeDisabled();
  await allStyles.click();
  await page.getByRole("searchbox", { name: "搜索模板" }).fill("英文简历");
  // 模板卡片展示和纸面一致的英文左侧栏名称。
  const card = page.getByRole("button", { name: /浅蓝左侧栏 · 英文简历/ });
  const thumbnail = page
    .locator(".template-card")
    .filter({ has: card })
    .locator(".resume-paper");
  await expect(thumbnail.locator(".resume-two-column")).toBeVisible();
  await expect(thumbnail).toHaveCSS("background-image", /rgb\(216, 233, 234\)/);
  const sources = page.getByRole("tablist", { name: "模板来源" });
  const communityTab = sources.getByRole("tab", { name: "社区模板" });
  const platformTab = sources.getByRole("tab", { name: "平台精选" });
  await sources.scrollIntoViewIfNeeded();
  // 目录页签之间留出独立的点击间距。
  const communityBox = (await communityTab.boundingBox())!;
  const platformBox = (await platformTab.boundingBox())!;
  expect(platformBox.x - communityBox.x - communityBox.width).toBeGreaterThanOrEqual(16);
  await page.screenshot({ path: testInfo.outputPath("platform-desktop.png"), animations: "disabled" });
  // 手机封面保留发布入口，两个来源各占半行并具有足够的触控高度。
  const cover = page.locator(".template-library-cover");
  await expect(cover.getByRole("heading", { level: 1, name: "模板中心" })).toBeVisible();
  const publish = page.getByRole("link", { name: "发布原创模板" });
  await expect(cover.getByRole("link", { name: "发布原创模板" })).toBeVisible();
  await expect(publish).toHaveAttribute("href", "/my-templates/new");
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const sourceBox = (await sources.boundingBox())!;
    const coverBox = (await cover.boundingBox())!;
    const mobileCommunityBox = (await communityTab.boundingBox())!;
    const mobilePlatformBox = (await platformTab.boundingBox())!;
    expect(sourceBox.y).toBeGreaterThanOrEqual(coverBox.y + coverBox.height);
    expect(mobileCommunityBox.y).toBe(mobilePlatformBox.y);
    expect(mobileCommunityBox.height).toBeGreaterThanOrEqual(44);
    expect(mobileCommunityBox.width).toBeGreaterThan(coverBox.width * 0.45);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
  }
  const firstCard = page.locator(".template-card").first();
  await expect(firstCard).toBeInViewport();
  const cardBox = (await firstCard.boundingBox())!;
  // 纸台四周留出卡片边界，搜索排在结果数量左侧。
  const folioBox = (await firstCard.locator(".template-folio").boundingBox())!;
  expect(folioBox.x - cardBox.x).toBeGreaterThanOrEqual(6);
  const searchBox = (await page.getByRole("searchbox", { name: "搜索模板" }).boundingBox())!;
  const countBox = (await page.locator(".template-facet-results").getByRole("status").boundingBox())!;
  expect(searchBox.x + searchBox.width).toBeLessThan(countBox.x);
  // 窄屏选项直接换行，手机首屏能看到长分类和搜索条件。
  await expect(lastDirection).toBeInViewport();
  await expect(styles.getByRole("radio", { name: "自定义", exact: true })).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("platform-mobile.png"), animations: "disabled" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await card.click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("求职方向", { exact: true })).toBeVisible();
  await expect(dialog.getByText("产品运营", { exact: true })).toBeVisible();
  await expect(dialog.getByText("版式风格", { exact: true })).toBeVisible();
  await expect(dialog.getByText("自定义", { exact: true })).toBeVisible();
  const paper = dialog.getByTestId("resume-paper");
  await expect(paper.locator(".resume-two-column")).toBeVisible();
  await expect(paper).toHaveCSS("background-image", /rgb\(216, 233, 234\)/);
  await expect(dialog.getByRole("button", { name: "使用此模板" })).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("platform-preview-desktop.png"), animations: "disabled" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(paper).toBeVisible();
  await expect(dialog.getByRole("button", { name: "使用此模板" })).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("platform-preview-mobile.png"), animations: "disabled" });
  await dialog
    .getByRole("radio", { name: "Markdown 源码", exact: true })
    .click();
  await expect(dialog.locator("pre")).toContainText("::: column-left");
  await expect(dialog.locator("pre")).toContainText("Alex Lin");
  // 已分享的旧图集链接打开同一原图已完成的新版本。
  await page.goto("/templates?template=collection-5-005");
  await expect(dialog).toHaveAccessibleName("经典黑白 · 空白简历表");
  await expect(paper.getByRole("cell", { name: "教育背景" })).toHaveAttribute(
    "rowspan",
    "4",
  );
  // 新筛选出的空白模板保留图片中的原生合并网格。
  await page.goto("/templates?template=image-5-009");
  await expect(dialog).toHaveAccessibleName("五列留白 · 空白简历表");
  await expect(
    paper.locator("table td[colspan], table td[rowspan]").first(),
  ).toBeVisible();
  // 原图竖线不够清晰时仍保留真实表格和可编辑的示例照片。
  await page.goto("/templates?template=image-5-025");
  await expect(paper.getByRole("img", { name: "示例证件照" })).toBeVisible();
});

/** 斜切侧栏随栏宽和纸型变化，并在续页留白处保持填色。 */
test("图片模板的 CSS 侧栏色块跟随拖动和纸型并延伸到续页", async ({ page }) => {
  const template = collectionTemplates.find((item) => item.id === "image-1-052")!;
  const resume = createResume(template.name, template.markdown, template.publishedAppearance);
  await page.addInitScript((value) => {
    if (sessionStorage.getItem("image-template-installed")) return;
    localStorage.setItem(
      "moge.library.v1",
      JSON.stringify({ version: 1, history: {}, resumes: [value] }),
    );
    sessionStorage.setItem("image-template-installed", "1");
  }, resume);
  await page.goto("/editor-v2/" + resume.id);
  const paper = page.getByTestId("resume-paper");
  const columns = paper.locator(".resume-two-column");
  const separator = columns.getByRole("separator", { name: "双栏比例" });
  await expect(paper).toHaveCSS("background-image", /^linear-gradient\(to left bottom,/);
  await expect(paper).toHaveCSS("background-image", /^((?!url\().)*$/);
  const before = Number(await separator.getAttribute("aria-valuenow"));
  await separator.scrollIntoViewIfNeeded();
  const handle = (await separator.boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 + 55, handle.y + handle.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => Number(await separator.getAttribute("aria-valuenow"))).toBeGreaterThan(before);
  const left = Number(await separator.getAttribute("aria-valuenow"));

  /** 读取真实网格边界并比对 CSS 斜切层的宽度。 */
  async function expectAligned() {
    await expect(paper).toHaveCSS("background-size", new RegExp(`^${left}% 40px,`));
    const lane = (await columns.locator('[data-column="left"]').boundingBox())!;
    const pageBox = (await paper.boundingBox())!;
    expect(lane.width / pageBox.width).toBeCloseTo(left / 100, 2);
  }
  await expectAligned();

  await page.getByRole("button", { name: "展开排版设置", exact: true }).click();
  await page.getByRole("button", { name: /纸张大小/ }).click();
  await page.getByRole("option", { name: /^A5 ·/ }).click();
  await page.getByRole("button", { name: "关闭简历设置", exact: true }).click();
  await expect(paper).toHaveAttribute("data-paper-size", "a5");
  await expectAligned();

  const longMarkdown = template.markdown.replace(
    "::: end-columns",
    "\n## icon:folder 项目档案\n\n" +
      "负责项目交付和业务验收，整理阶段资料与进展。\n\n".repeat(62) +
      "::: end-columns",
  );
  await page.getByTestId("markdown-source").fill(longMarkdown);
  const sheets = page.locator(".editor-paper-sheet");
  await expect(sheets.nth(1)).toBeVisible();
  await expect(paper.locator("h2 .resume-icon-inline svg.lucide-folder")).toHaveCount(1);
  // 末页留白沿用侧栏的横向渐变，首屏斜切装饰只保留在原来的位置。
  const lastSheet = sheets.last();
  const background = lastSheet.locator(".editor-paper-background");
  const border = background.locator(":scope > div");
  await expect(background).toHaveCSS("background-image", /^linear-gradient\(to right,.*rgb\(166, 146, 171\)/);
  await expect(border).toHaveCSS("border-right-color", "rgb(224, 217, 226)");
  const bounds = (await background.boundingBox())!;
  expect(((await border.boundingBox())!).width / bounds.width).toBeCloseTo(left / 100, 2);
  const body = (await lastSheet.locator(".editor-paper-slice").boundingBox())!;
  expect(body.y + body.height).toBeLessThan(bounds.y + bounds.height - 4);
});

/** 富表格套用后保留跨格、示例文本和独立 CSS，并支持桌面 PDF 导出。 */
test("原生表格模板在编辑器中保留跨格及纸面样式", async ({ page }) => {
  test.setTimeout(120_000);
  const template = collectionTemplates.find(
    (item) => item.id === "image-5-001",
  )!;
  const resume = createResume(
    template.name,
    template.markdown,
    template.publishedAppearance,
  );
  await page.addInitScript((resume) => {
    if (sessionStorage.getItem("image-template-installed")) return;
    localStorage.setItem(
      "moge.library.v1",
      JSON.stringify({ version: 1, history: {}, resumes: [resume] }),
    );
    sessionStorage.setItem("image-template-installed", "1");
  }, resume);
  await page.goto("/editor-v2/" + resume.id);
  const paper = page.getByTestId("resume-paper");
  await expect(paper.getByRole("cell", { name: "林亦宁" })).toBeVisible();
  await expect(paper.getByRole("cell", { name: /示例证件照/ })).toHaveAttribute(
    "rowspan",
    "4",
  );
  const education = paper.getByRole("cell", { name: /江城大学 · 工商管理/ });
  await expect(education).toHaveAttribute("colspan", "4");
  await expect(education).toHaveCSS("border-right-color", "rgb(140, 142, 145)");
  await page.getByRole("button", { name: "导出简历" }).click();
  await page.getByRole("radio", { name: /PDF 文档/ }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出并下载" }).click();
  const file = await (await download).path();
  const pdf = await readFile(file!);
  expect(pdf.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(1);
});
