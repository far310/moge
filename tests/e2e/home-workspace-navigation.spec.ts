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
