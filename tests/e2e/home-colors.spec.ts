import { test, expect } from "@playwright/test";

test("首页配色支持单选、键盘切换并同步简历预览", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const group = page.getByRole("group", { name: "试试配色" });
  const blue = group.getByRole("radio", { name: "预览品牌蓝配色" });
  const purple = group.getByRole("radio", { name: "预览紫色配色" });
  const ink = group.getByRole("radio", { name: "预览深墨配色" });
  const preview = page.locator(".b-resume-preview .resume-paper:visible");
  await expect(blue).toBeChecked();
  await purple.check();
  await expect(blue).not.toBeChecked();
  await expect(preview).toHaveCSS("--resume-color", "#8b5cf6");
  await purple.focus();
  await page.keyboard.press("ArrowRight");
  await expect(ink).toBeChecked();
  await expect(preview).toHaveCSS("--resume-color", "#0f172a");
  await page.keyboard.press("ArrowRight");
  await expect(blue).toBeChecked();
  await expect(preview).toHaveCSS("--resume-color", "#4f6ee5");
  await expect(group.locator("input:checked")).toHaveCount(1);
});
