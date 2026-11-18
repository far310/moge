import { expect, test } from "@playwright/test";

test("Lit 钱包头像在账号页渲染并响应 seed 更新", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/platform/auth/session", (route) =>
    route.fulfill({ json: { user: null } }),
  );
  await page.goto("/account");
  const avatar = page.locator("moge-wallet-avatar");
  await expect(avatar.locator("svg")).toBeVisible();
  await expect(
    page.getByRole("img", { name: "钱包生成头像", exact: true }),
  ).toBeVisible();
  const initial = await avatar.locator("svg").innerHTML();
  await avatar.evaluate(async (element) => {
    const reactive = element as HTMLElement & {
      seed: string;
      updateComplete: Promise<boolean>;
    };
    reactive.seed = "0x1234567890123456789012345678901234567890";
    await reactive.updateComplete;
  });
  await expect.poll(() => avatar.locator("svg").innerHTML()).not.toBe(initial);
  const changed = await avatar.locator("svg").innerHTML();
  await avatar.evaluate(async (element) => {
    element.setAttribute("seed", "moge");
    await (element as HTMLElement & { updateComplete: Promise<boolean> })
      .updateComplete;
  });
  await expect.poll(() => avatar.locator("svg").innerHTML()).not.toBe(changed);
  await expect(avatar.locator("svg")).toHaveAttribute("viewBox", "0 0 7 7");
  expect(errors).toEqual([]);
});
