import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createResume } from "@/features/resume/model/model";
import { configSchema } from "@/features/admin/settings/schema";
import { renderCommunityPreview } from "@/server/services/templates/community-preview";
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

/** 访客可筛选并预览社区模板，匿名获取时显示钱包入口。 */
test("社区模板查找与纸面预览", async ({ page }, testInfo) => {
  const card: CommunityCard = {
    id: "community-1",
    name: draft.name,
    description: draft.description,
    category: draft.category,
    price: 12,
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
  await page.route("**/api/platform/community/community-1/preview*", (route) =>
    route.fulfill({ json: { html: renderCommunityPreview(draft) } }),
  );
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
