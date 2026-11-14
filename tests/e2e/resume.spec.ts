import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("工作台首访引导、最近编辑、搜索与卡片菜单", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/resumes");
  await expect(
    page.getByRole("region", { name: "开始准备简历" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "开始写第一份" }).click();
  await page
    .getByRole("textbox", { name: "简历名称（可选）" })
    .fill("产品设计师");
  await page.getByRole("button", { name: "创建并开始编辑" }).click();
  await expect(page.getByTestId("markdown-source")).toBeVisible();
  await page.getByRole("link", { name: "返回我的简历" }).click();
  await expect(page.getByRole("region", { name: "最近编辑" })).toContainText(
    "产品设计师",
  );
  await expect(page.getByRole("region", { name: "开始准备简历" })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "产品设计师的更多操作" }).click();
  await page.getByRole("menuitem", { name: "复制简历" }).click();
  await expect(page.locator(".resume-card")).toHaveCount(2);
  const search = page.getByRole("searchbox", { name: "搜索简历" });
  await search.fill("不存在的简历");
  await expect(page.locator(".empty-search")).toContainText("不存在的简历");
  await expect(page.locator(".new-resume-card")).toHaveCount(0);
  await page.getByRole("button", { name: "清除搜索简历" }).click();
  await expect(page.locator(".resume-card")).toHaveCount(2);
  await page.getByRole("button", { name: "列表视图" }).click();
  await expect(page.getByRole("grid", { name: "我的简历列表" })).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(3);
  expect(errors).toEqual([]);
});

test("手机导航可关闭并跳转，减少动画时页面可直接阅读", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "打开主导航" }).click();
  const siteNavigation = page.getByRole("dialog", { name: "探索墨格" });
  await expect(siteNavigation).toBeVisible();
  await siteNavigation.getByRole("link", { name: "简历模板" }).click();
  await expect(page).toHaveURL(/\/templates$/);
  await expect(siteNavigation).toHaveCount(0);
  await page.getByRole("button", { name: "打开工作台导航" }).click();
  const workspaceNavigation = page.getByRole("dialog", {
    name: "墨格 · 创作空间",
  });
  await workspaceNavigation.getByRole("link", { name: "我的简历" }).click();
  await expect(page).toHaveURL(/\/resumes$/);
  await expect(workspaceNavigation).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

async function create(page: Page, title = "功能验证简历") {
  await page.goto("/resumes");
  await page.getByRole("button", { name: "新建简历", exact: true }).click();
  await page
    .getByRole("textbox", { name: "简历名称（可选）", exact: true })
    .fill(title);
  await page.getByRole("button", { name: "创建并开始编辑" }).click();
  await expect(page.getByTestId("markdown-source")).toBeVisible();
}
test("新建、自动保存、双模式编辑、主题与历史恢复", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await create(page);
  const initial = await page.getByTestId("markdown-source").inputValue();
  await page.getByRole("button", { name: "可视化", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "可视化简历编辑区" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Markdown", exact: true }).click();
  await expect(page.getByTestId("markdown-source")).toHaveValue(initial);
  await page
    .getByTestId("markdown-source")
    .fill(initial + "\n## 版本恢复验证\n熟练撑握 Javascript 和 Typescript。\n");
  await page.getByRole("button", { name: "保存版本", exact: true }).click();
  await page.getByRole("button", { name: "规则纠错", exact: false }).click();
  await expect(page.getByText("发现 3 处可以改进的表达")).toBeVisible();
  await page.getByRole("button", { name: "修正全部 3 处" }).click();
  await page.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(page.getByTestId("markdown-source")).toHaveValue(
    /熟练掌握 JavaScript 和 TypeScript/,
  );
  await page.getByRole("button", { name: "留白 · 极简", exact: true }).click();
  await expect(page.getByTestId("resume-paper")).toHaveClass(/theme-minimal/);
  await page.reload();
  await expect(page.getByTestId("markdown-source")).toHaveValue(
    /## 版本恢复验证/,
  );
  await expect(page.getByTestId("resume-paper")).toHaveClass(/theme-minimal/);
  await page.getByRole("button", { name: "历史版本", exact: true }).click();
  await page
    .getByRole("button", { name: /手动保存/ })
    .first()
    .click();
  // Identical snapshots are deduplicated: the manual save already protects
  // the same pre-correction text, so a second backup label is not added.
  await expect(page.locator(".history-preview pre")).toContainText(
    "熟练撑握 Javascript 和 Typescript",
  );
  await page.getByRole("button", { name: "恢复此版本" }).click();
  await expect(page.getByTestId("markdown-source")).toHaveValue(
    /熟练撑握 Javascript 和 Typescript/,
  );
  await page.getByRole("button", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  await expect(rich).toBeVisible();
  await rich.press("ControlOrMeta+End");
  await rich.press("Enter");
  await rich.pressSequentially("可视化追加内容");
  await page.getByRole("button", { name: "Markdown", exact: true }).click();
  await expect(page.getByTestId("markdown-source")).toHaveValue(
    /可视化追加内容/,
  );
  await expect(page.getByTestId("markdown-source")).toHaveValue(/::: left/);
  await expect(page.getByTestId("markdown-source")).toHaveValue(/## 工作经历/);
  expect(errors).toEqual([]);
});
test("MD、PNG、PDF 与完整备份可以下载并重新合并", async ({ page }) => {
  await create(page, "导出验证");
  await page.getByRole("button", { name: "导出简历" }).click();
  await page.getByRole("button", { name: /Markdown 保留完整源码/ }).click();
  let pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出并下载" }).click();
  let download = await pending;
  let path = await download.path();
  expect(await readFile(path!, "utf8")).toContain("# 墨格");
  await page.getByRole("button", { name: /高清长图/ }).click();
  pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出并下载" }).click();
  download = await pending;
  path = await download.path();
  const png = await readFile(path!);
  expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(png.length).toBeGreaterThan(20000);
  await page.getByRole("button", { name: /PDF 文档/ }).click();
  pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出并下载" }).click();
  download = await pending;
  path = await download.path();
  const pdf = await readFile(path!);
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  expect(pdf.length).toBeGreaterThan(20000);
  await page.getByRole("button", { name: "关闭", exact: true }).click();
  await page.getByRole("link", { name: "返回我的简历" }).click();
  pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载完整备份", exact: true }).click();
  download = await pending;
  path = await download.path();
  const backup = JSON.parse(await readFile(path!, "utf8"));
  expect(backup.resumes).toHaveLength(1);
  await page.locator("input[type=file]").setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: await readFile(path!),
  });
  await expect(page.locator(".resume-card")).toHaveCount(2);
  await page.getByRole("button", { name: "列表视图" }).click();
  await expect(page.getByRole("grid", { name: "我的简历列表" })).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(3);
});
test("模板筛选、源码详情与创建", async ({ page }) => {
  await page.goto("/templates");
  await expect(page.locator(".template-card")).toHaveCount(12);
  await page.getByRole("button", { name: "设计创意", exact: true }).click();
  await expect(page.locator(".template-card")).toHaveCount(2);
  await page.getByRole("button", { name: "双栏", exact: true }).click();
  await expect(page.locator(".template-card")).toHaveCount(1);
  await page.locator(".template-card").click();
  await page
    .getByRole("button", { name: "Markdown 源码", exact: true })
    .click();
  await expect(page.locator(".template-detail-preview pre")).toContainText(
    "UI / UX 设计师",
  );
  await page.getByRole("button", { name: "使用此模板" }).click();
  await expect(page.getByTestId("markdown-source")).toHaveValue(
    /UI \/ UX 设计师/,
  );
  await expect(page.getByTestId("resume-paper")).toHaveClass(/theme-columns/);
});
test("手机可编辑与预览，无页面水平溢出", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "开始制作简历", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await create(page, "手机简历");
  await expect(page.getByRole("button", { name: "展开设置" })).toBeVisible();
  await expect(page.getByTestId("markdown-source")).toBeVisible();
  await page
    .getByTestId("markdown-source")
    .fill("# 手机墨格\n## 个人简介\n移动端编辑验证");
  await page.getByRole("button", { name: "预览", exact: true }).click();
  await expect(page.getByTestId("resume-paper")).toContainText("手机墨格");
  await expect(page.getByTestId("resume-paper")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "编辑", exact: true }).click();
  await expect(page.getByTestId("markdown-source")).toHaveValue(
    /移动端编辑验证/,
  );
});

test("名称可留空并从 Markdown 标题获取，后续正文修改不重命名", async ({
  page,
}) => {
  await create(page, "");
  await expect(
    page.getByRole("textbox", { name: "简历名称", exact: true }),
  ).toHaveValue("墨格");
  await page.getByTestId("markdown-source").fill("# 新标题\n\n新的经历");
  await page.reload();
  await expect(
    page.getByRole("textbox", { name: "简历名称", exact: true }),
  ).toHaveValue("墨格");
});
