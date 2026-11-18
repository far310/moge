import { test, expect, type Page } from "@playwright/test";
import { createResume } from "@/features/resume/model/model";
import type { Library } from "@/types/business/resume/model";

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
