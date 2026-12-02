import { expect, test } from "@playwright/test";

test("首页进入工作台不会被全局过渡拦截", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.evaluate(() =>
    sessionStorage.setItem("moge:brand-entry:v1", "seen"),
  );
  await page.reload({ waitUntil: "domcontentloaded" });

  await expect(
    page.getByRole("link", { name: /开始制作简历/ }).first(),
  ).toBeVisible();

  await page.getByRole("link", { name: /进入工作台/ }).click();
  await expect(page).toHaveURL(/\/resumes$/, { timeout: 3000 });
  await expect(page.locator(".b-route-mask")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "我的简历" })).toBeVisible({
    timeout: 5000,
  });
});

/** 在手机宽度验证首页和指南共用的导航与页脚。 */
test("移动端通过菜单进入公共页面和工作台", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() =>
    sessionStorage.setItem("moge:brand-entry:v1", "seen"),
  );
  await page.goto("/");

  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: "墨格首页" })).toBeVisible();
  await expect(header.getByRole("navigation", { name: "主导航" })).toBeHidden();
  await expect(header.getByRole("link", { name: "进入工作台" })).toBeHidden();
  await expect(page.getByRole("button", { name: "分享此页" })).toHaveCount(0);

  await header.getByRole("button", { name: "打开主导航" }).click();
  const mobileNav = page.getByRole("navigation", { name: "移动端主导航" });
  await expect(mobileNav.getByRole("link", { name: "首页" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await mobileNav.getByRole("link", { name: "使用指南" }).click();
  await expect(page).toHaveURL(/\/help$/);
  await expect(mobileNav).toBeHidden();
  await expect(page.getByRole("button", { name: "分享此页" })).toHaveCount(0);
  await header.getByRole("button", { name: "打开主导航" }).click();
  await mobileNav.getByRole("link", { name: "进入工作台" }).click();
  await expect(page).toHaveURL(/\/resumes$/);
});
