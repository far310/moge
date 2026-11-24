import { test, expect } from "@playwright/test";
import { defaultAppearance } from "@/features/resume/model/model";

for (const mobile of [false, true]) {
  test.describe(mobile ? "手机排版抽屉" : "桌面排版抽屉", () => {
    test.use({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1440, height: 1000 },
      isMobile: mobile,
      hasTouch: mobile,
      reducedMotion: "reduce",
    });
    test("分组、滚动、选择、关闭与保存", async ({ page }) => {
      await page.route("**/api/platform/**", (route) =>
        route.fulfill({
          json: route.request().url().endsWith("auth/session")
            ? { user: null }
            : { database: false, wallet: false },
        }),
      );
      await page.addInitScript((appearance) => {
        if (localStorage.getItem("moge.library.v1")) return;
        const now = new Date().toISOString();
        localStorage.setItem(
          "moge.library.v1",
          JSON.stringify({
            version: 1,
            history: {},
            resumes: [
              {
                id: "settings-drawer",
                title: "排版设置验收",
                appearance,
                markdown:
                  "# 林墨\n产品设计师\n\n## 工作经历\n负责产品体验设计。\n",
                plugins: ["font", "spacing", "size"],
                createdAt: now,
                updatedAt: now,
              },
            ],
          }),
        );
      }, defaultAppearance);
      await page.goto("/editor-v2/settings-drawer");
      await expect(page.getByTestId("markdown-source")).toBeVisible({
        timeout: 30000,
      });
      const trigger = page.getByRole("button", {
        name: "展开排版设置",
        exact: true,
      });
      const drawer = page.getByRole("dialog", {
        name: "简历设置",
        exact: true,
      });
      await expect(drawer).toBeHidden();
      await trigger.click();
      await expect(drawer).toBeVisible();
      await expect(drawer).toHaveAttribute("data-placement", "right");
      const bounds = (await drawer.boundingBox())!;
      expect(
        Math.abs(bounds.x + bounds.width - page.viewportSize()!.width),
      ).toBeLessThan(1);
      expect(bounds.height).toBe(page.viewportSize()!.height);
      expect(bounds.width).toBe(mobile ? 390 : 380);
      const density = drawer.getByRole("group", { name: "排版密度" });
      await density.getByRole("button", { name: "紧凑", exact: true }).click();
      await expect(
        density.getByRole("button", { name: "紧凑", exact: true }),
      ).toHaveAttribute("aria-pressed", "true");
      await drawer.getByRole("button", { name: /纸张大小/ }).click();
      await page.getByRole("option", { name: /^A5 ·/ }).click();
      await drawer.getByText("米白", { exact: true }).click();
      await expect(
        drawer.getByRole("radio", { name: "米白", exact: true }),
      ).toBeChecked();
      await page.screenshot({
        path: `outputs/ui-review/settings-drawer-${mobile ? "mobile" : "desktop"}.png`,
      });

      const header = drawer.locator(".studio-settings-header");
      const footer = drawer.locator(".studio-settings-footer");
      const tabs = drawer.locator(".settings-tabs");
      const before = await Promise.all([
        header.boundingBox(),
        footer.boundingBox(),
        tabs.boundingBox(),
      ]);
      const font = drawer.getByRole("slider", {
        name: "正文大小",
        exact: true,
      });
      await font.press("ArrowRight");
      await expect(font).toHaveValue("11.5");
      await expect(density).toContainText("自定义");
      await drawer
        .getByRole("button", { name: /添加你的照片/ })
        .scrollIntoViewIfNeeded();
      const after = await Promise.all([
        header.boundingBox(),
        footer.boundingBox(),
        tabs.boundingBox(),
      ]);
      expect(after).toEqual(before);
      const overlaps = await drawer
        .locator(".studio-settings-group")
        .evaluateAll((groups) =>
          groups.flatMap((group) => {
            const children = [...group.children].filter(
              (child) => child.getBoundingClientRect().height > 0,
            );
            return children.flatMap((child, index) => {
              if (!index) return [];
              const box = child.getBoundingClientRect();
              const previous = children[index - 1].getBoundingClientRect();
              return box.top < previous.bottom - 1
                ? [
                    {
                      group: group.getAttribute("aria-label"),
                      child: child.className,
                      top: box.top,
                      previous: previous.bottom,
                    },
                  ]
                : [];
            });
          }),
        );
      expect(overlaps).toEqual([]);
      await page.screenshot({
        path: `outputs/ui-review/settings-drawer-typography-${mobile ? "mobile" : "desktop"}.png`,
      });

      await drawer.getByRole("radio", { name: "模板", exact: true }).click();
      await page.screenshot({
        path: `outputs/ui-review/settings-drawer-templates-${mobile ? "mobile" : "desktop"}.png`,
      });
      await drawer
        .getByRole("button", { name: "留白 · 极简", exact: true })
        .click();
      await drawer.getByRole("radio", { name: "偏好", exact: true }).click();
      await drawer
        .getByRole("switch", { name: "自定义 CSS", exact: true })
        .press("Space");
      await drawer.getByRole("radio", { name: "排版", exact: true }).click();
      // 抽屉里的 CodeMirror 修改即时应用，并通过原有的排版保存流程持久化。
      const css = drawer.getByRole("textbox", { name: "自定义 CSS", exact: true });
      await css.fill("h2 { letter-spacing: 3px; }");
      await expect(page.getByTestId("resume-paper").locator("h2").first()).toHaveCSS("letter-spacing", "3px");
      await drawer
        .getByRole("button", { name: "恢复默认排版", exact: true })
        .click();
      const reset = page.getByRole("dialog", {
        name: "恢复默认排版？",
        exact: true,
      });
      await expect(reset).toBeVisible();
      await reset.getByRole("button", { name: "取消", exact: true }).click();
      await expect(drawer).toBeVisible();
      await drawer.getByRole("button", { name: "完成", exact: true }).click();
      await expect(drawer).toBeHidden();
      await expect(trigger).toBeFocused();
      await trigger.click();
      await drawer.press("Escape");
      await expect(drawer).toBeHidden();
      await expect(trigger).toBeFocused();
      await page.reload();
      await trigger.click();
      await expect(
        drawer.getByRole("slider", { name: "正文大小", exact: true }),
      ).toHaveValue("11.5");
      await expect(
        drawer.getByRole("radio", { name: "米白", exact: true }),
      ).toBeChecked();
      await expect(
        drawer.getByRole("button", { name: /纸张大小/ }),
      ).toContainText("A5");
      await expect(css).toContainText("letter-spacing: 3px;");
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    });
  });
}
