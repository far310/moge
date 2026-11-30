import { expect, sourceValue } from "./helpers/markdown-source";
import { test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("工作台首访引导、最近编辑、搜索与卡片菜单", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/resumes");
  await expect(
    page.getByRole("region", { name: "开始准备简历" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "新建简历" }).click();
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
  await page.getByRole("radio", { name: "列表视图" }).click();
  await expect(page.getByRole("grid", { name: "我的简历列表" })).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(3);
  expect(errors).toEqual([]);
});

/** 在减少动态效果的移动端，从官网经过模板中心进入简历库。 */
test("手机导航可关闭并跳转，减少动画时页面可直接阅读", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: /把经历.*能投的纸/ }),
  ).toBeVisible();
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
  await page
    .getByRole("button", { name: "新建简历", exact: true })
    .last()
    .click();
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
  const initial = await sourceValue(page.getByTestId("markdown-source"));
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "可视化简历编辑区" }),
  ).toBeVisible();
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  await expect(page.getByTestId("markdown-source")).toHaveMarkdown(initial);
  await page
    .getByTestId("markdown-source")
    .fill(initial + "\n## 版本恢复验证\n熟练撑握 Javascript 和 Typescript。\n");
  await page.getByTestId("markdown-source").press("ControlOrMeta+End");
  await page.getByRole("button", { name: "保存版本", exact: true }).click();
  await page.getByRole("button", { name: "规则纠错", exact: false }).click();
  await expect(page.getByText("发现 3 处可以改进的表达")).toBeVisible();
  await page.getByRole("button", { name: "修正全部 3 处" }).click();
  await page.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(page.getByTestId("markdown-source")).toHaveMarkdown(
    /熟练掌握 JavaScript 和 TypeScript/,
  );
  await page.getByRole("radio", { name: "模板", exact: true }).click();
  await page.getByRole("button", { name: "留白 · 极简", exact: true }).click();
  await expect(page.getByTestId("resume-paper")).toHaveClass(/theme-minimal/);
  await page.reload();
  await expect(page.getByTestId("markdown-source")).toHaveMarkdown(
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
  await expect(page.getByTestId("markdown-source")).toHaveMarkdown(
    /熟练撑握 Javascript 和 Typescript/,
  );
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  await expect(rich).toBeVisible();
  await rich.press("ControlOrMeta+End");
  await rich.press("Enter");
  await rich.pressSequentially("可视化追加内容");
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  await expect(page.getByTestId("markdown-source")).toHaveMarkdown(
    /可视化追加内容/,
  );
  await expect(page.getByTestId("markdown-source")).toHaveMarkdown(/::: left/);
  await expect(page.getByTestId("markdown-source")).toHaveMarkdown(
    /## 工作经历/,
  );
  expect(errors).toEqual([]);
});
test("MD、PNG、PDF 与完整备份可以下载并重新合并", async ({ page }) => {
  await create(page, "导出验证");
  await page.getByRole("button", { name: "导出简历" }).click();
  await page.getByRole("radio", { name: /Markdown 保留完整源码/ }).click();
  let pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出并下载" }).click();
  let download = await pending;
  let path = await download.path();
  expect(await readFile(path!, "utf8")).toContain("# 墨格");
  await page.getByRole("radio", { name: /高清长图/ }).click();
  pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出并下载" }).click();
  download = await pending;
  path = await download.path();
  const png = await readFile(path!);
  expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(png.length).toBeGreaterThan(20000);
  await page.getByRole("radio", { name: /PDF 文档/ }).click();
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
  await page.getByRole("radio", { name: "列表视图" }).click();
  await expect(page.getByRole("grid", { name: "我的简历列表" })).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(3);
});
/** 用模拟账号验证平台筛选、源码切换及创建请求。 */
test("模板筛选、源码详情与创建", async ({ page }) => {
  const template = {
    id: "design-template",
    name: "作品集 · 双栏",
    role: "UI / UX 设计师",
    category: "设计创意",
    style: "双栏",
    theme: "moge",
    color: "#4f6ee5",
    description: "设计师简历",
    markdown: "# UI / UX 设计师",
  };
  await page.route("**/api/templates", (route) => route.fulfill({ json: [template] }));
  await page.route("**/api/platform/auth/session", (route) =>
    route.fulfill({ json: { user: { id: "template-test", wallet: "0x1234567890123456789012345678901234567890", credits: 0, vip: false } } }),
  );
  await page.route("**/api/platform/resumes", (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON()).toMatchObject({ templateId: template.id });
    return route.fulfill({ json: { id: "template-created" } });
  });

  await page.goto("/templates");
  await page.getByRole("tab", { name: "平台精选", exact: true }).click();
  await page.getByRole("searchbox", { name: "搜索模板", exact: true }).fill("UI / UX");
  const filters = page.getByRole("region", { name: "筛选模板" });
  const direction = filters.getByRole("radiogroup", { name: "求职方向" });
  const layout = filters.getByRole("radiogroup", { name: "版式风格" });
  // 两组筛选同时生效；清除筛选同时还原搜索和两组选项。
  await direction.getByRole("radio", { name: "设计创意", exact: true }).click();
  await layout.getByRole("radio", { name: "极简", exact: true }).click();
  await expect(page.getByRole("tabpanel", { name: "平台精选" }).getByRole("status")).toHaveText("0 款模板");
  await page.getByRole("button", { name: "清除筛选" }).click();
  await expect(layout.getByRole("radio", { name: "全部风格", exact: true })).toBeChecked();
  await expect(direction.getByRole("radio", { name: "全部", exact: true })).toBeChecked();
  await direction.getByRole("radio", { name: "设计创意", exact: true }).click();
  await layout.getByRole("radio", { name: "双栏", exact: true }).click();
  await expect(direction.getByRole("radio", { name: "设计创意", exact: true })).toBeChecked();
  await expect(layout.getByRole("radio", { name: "双栏", exact: true })).toBeChecked();
  await expect(page.getByRole("tabpanel", { name: "平台精选" }).getByRole("status")).toHaveText("1 款模板");
  await expect(page.getByRole("searchbox", { name: "搜索模板", exact: true })).toHaveValue("");
  await page.getByRole("button", { name: "预览 作品集 · 双栏" }).click();
  await page.getByRole("radio", { name: "Markdown 源码", exact: true }).click();
  await expect(page.locator(".template-detail-preview pre")).toContainText(template.markdown);
  await page.getByRole("button", { name: "使用此模板" }).click();
  await expect(page).toHaveURL(/\/editor-v2\/template-created$/);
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
  await expect(
    page.getByRole("button", { name: "展开排版设置" }),
  ).toBeVisible();
  await expect(page.getByTestId("markdown-source")).toBeVisible();
  await page
    .getByTestId("markdown-source")
    .fill("# 手机墨格\n## 个人简介\n移动端编辑验证");
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await expect(page.getByTestId("resume-paper")).toContainText("手机墨格");
  await expect(page.getByTestId("resume-paper")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("radio", { name: "编辑", exact: true }).click();
  await expect(page.getByTestId("markdown-source")).toHaveMarkdown(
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

test("重命名、跨视图排序和视图偏好保持一致", async ({ page }) => {
  await create(page, "A 投递版本");
  await page.getByRole("link", { name: "返回我的简历" }).click();
  await page
    .getByRole("button", { name: "新建简历", exact: true })
    .last()
    .click();
  await page
    .getByRole("textbox", { name: "简历名称（可选）" })
    .fill("B 投递版本");
  await page.getByRole("button", { name: "创建并开始编辑" }).click();
  await expect(page.getByTestId("markdown-source")).toBeVisible();
  await page.getByRole("link", { name: "返回我的简历" }).click();
  await page.getByRole("button", { name: "B 投递版本的更多操作" }).click();
  await page.getByRole("menuitem", { name: "重命名", exact: true }).click();
  const rename = page.getByRole("dialog", { name: "重命名简历", exact: true });
  await rename.getByRole("textbox", { name: "简历名称" }).fill("   ");
  await expect(rename.getByRole("button", { name: "保存名称" })).toBeDisabled();
  await rename.getByRole("textbox", { name: "简历名称" }).fill("C 新名称");
  await rename.getByRole("button", { name: "保存名称" }).click();
  await expect(
    page.getByRole("link", { name: "编辑 C 新名称", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /简历排序/ }).click();
  await page.getByRole("option", { name: "名称 A → Z" }).click();
  await expect(page.locator(".resume-card h3")).toHaveText([
    "A 投递版本",
    "C 新名称",
  ]);
  await page.getByRole("radio", { name: "列表视图" }).click();
  await expect(page.locator(".mg-resume-table .table-title")).toHaveText([
    "A 投递版本",
    "C 新名称",
  ]);
  await page.reload();
  await expect(page.getByRole("radio", { name: "列表视图" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.locator(".mg-resume-table .table-title")).toHaveText([
    "A 投递版本",
    "C 新名称",
  ]);
});

test("导入正文先确认，取消不修改，确认可从历史恢复", async ({ page }) => {
  await create(page, "安全导入");
  const source = page.getByTestId("markdown-source"),
    original = await sourceValue(source);
  const imported = "# 导入的标题\n\n## 经历\n导入确认验收";
  const upload = () =>
    page.locator('input[type="file"][accept=".md,.markdown"]').setInputFiles({
      name: "confirm.md",
      mimeType: "text/markdown",
      buffer: Buffer.from(imported),
    });
  await upload();
  const confirm = page.getByRole("dialog", { name: "替换当前简历正文？" });
  await expect(confirm).toBeVisible();
  await expect(source).toHaveMarkdown(original);
  await confirm.getByRole("button", { name: "取消", exact: true }).click();
  await expect(source).toHaveMarkdown(original);
  await upload();
  await confirm.getByRole("button", { name: "确认替换正文" }).click();
  await expect(source).toHaveMarkdown(imported);
  await page.getByRole("button", { name: "历史版本", exact: true }).click();
  await page.getByRole("button", { name: /导入前备份/ }).click();
  await expect(page.locator(".history-preview pre")).toHaveText(original);
  await page.getByRole("button", { name: "恢复此版本" }).click();
  await expect(source).toHaveMarkdown(original);
});

test("手机设置抽屉键盘可关闭，恢复排版取消后保留修改", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await create(page, "手机设置验收");
  await page.getByRole("button", { name: "展开排版设置", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "简历设置", exact: true });
  await settings.getByRole("radio", { name: "排版", exact: true }).click();
  const slider = settings.getByRole("slider", {
    name: "正文大小",
    exact: true,
  });
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("12.5");
  await settings
    .getByRole("button", { name: "恢复默认排版", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "恢复默认排版？" })
    .getByRole("button", { name: "取消", exact: true })
    .click();
  await expect(slider).toHaveValue("12.5");
  await settings.press("Escape");
  await expect(settings).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "展开排版设置" }),
  ).toBeFocused();
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await expect(page.getByTestId("resume-paper")).toBeVisible();
});
