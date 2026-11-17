import { test, expect, type Page } from "@playwright/test";
import { createResume, type Library } from "../../lib/model";

const markdown = "# 本地迁移验收\n\n## 个人简介\n旧浏览器里的内容";

async function stubAnonymousPlatform(page: Page) {
  await page.route("**/api/platform/auth/session", (route) =>
    route.fulfill({ json: { user: null } }),
  );
  await page.route("**/api/platform/status", (route) =>
    route.fulfill({
      json: {
        database: false,
        wallet: false,
        collaboration: false,
        storage: false,
        config: {},
      },
    }),
  );
}

async function seedLegacy(page: Page) {
  const resume = createResume("本地迁移验收", markdown);
  resume.id = "storage-migration";
  const library: Library = {
    version: 1,
    resumes: [resume],
    history: {
      [resume.id]: [
        {
          id: "old-version",
          savedAt: resume.createdAt,
          label: "迁移前的版本",
          resume: { ...resume, markdown: "# 历史正文" },
        },
      ],
    },
  };
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify(value));
  }, library);
  return resume;
}

test("旧数据保留在浏览器中，编辑链接改为显式迁移入口", async ({ page }) => {
  await stubAnonymousPlatform(page);
  const resume = await seedLegacy(page);

  await page.goto("/editor/" + resume.id);
  await expect(
    page.getByRole("heading", { name: "迁移旧简历", exact: true }),
  ).toBeVisible();
  await expect(page.getByText(resume.title, { exact: true })).toBeVisible();
  await expect(page.getByText("签名登录后再选择迁入账号。")).toBeVisible();
  await expect(page.getByTestId("markdown-source")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "下载完整旧备份", exact: true }),
  ).toBeVisible();

  const stored = await page.evaluate(() =>
    localStorage.getItem("moge.library.v1"),
  );
  expect(stored).toContain(markdown);
});

test("匿名工作台不展示旧本地简历，提示先连接钱包", async ({ page }) => {
  await stubAnonymousPlatform(page);
  const resume = await seedLegacy(page);

  await page.goto("/resumes");
  await expect(page.getByRole("heading", { name: "我的简历" })).toBeVisible();
  await expect(
    page.getByText("用钱包签名登录，创建简历、实时协作，也能发布自己的模板。"),
  ).toBeVisible();
  await expect(page.getByText(resume.title, { exact: true })).toHaveCount(0);
  await expect(page.getByText("云端原稿", { exact: true })).toHaveCount(0);
});

test("迁移页刷新后仍能看到原始条目并提供备份", async ({ page }) => {
  await stubAnonymousPlatform(page);
  const resume = await seedLegacy(page);

  await page.goto("/account/migration");
  await expect(page.getByText(resume.title, { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText(resume.title, { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "下载完整旧备份", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("旧浏览器数据继续保留，可随时下载备份。"),
  ).toBeVisible();
});
