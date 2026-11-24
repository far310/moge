import { test, expect, type Page } from "@playwright/test";
import { defaultAppearance } from "@/features/resume/model/model";

test.setTimeout(120000);
test.use({ reducedMotion: "reduce" });

async function openEditor(page: Page, mobile: boolean) {
  if (mobile) await page.setViewportSize({ width: 390, height: 844 });
  // Keep the typography checks independent of wallet and database availability.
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
            id: "editor-sliders",
            title: "滑块排版验证",
            markdown: "# 林墨\n产品设计师\n\n## 工作经历\n负责产品体验设计。\n",
            appearance,
            plugins: ["font", "spacing", "size"],
            createdAt: now,
            updatedAt: now,
          },
        ],
      }),
    );
  }, defaultAppearance);
  await page.goto("/editor-v2/editor-sliders");
  await expect(page.getByTestId("markdown-source")).toBeVisible({
    timeout: 30000,
  });
  await page.getByRole("button", { name: "展开排版设置", exact: true }).click();
}

for (const mobile of [false, true]) {
  test(`${mobile ? "手机" : "桌面"} HeroUI 排版滑块：拖动、键盘、实时预览与保存`, async ({
    page,
  }) => {
    await openEditor(page, mobile);
    const controls = [
      {
        label: "正文大小",
        start: 12,
        next: 12.5,
        css: "--resume-size",
        value: "12.5px",
      },
      {
        label: "行间距",
        start: 1.65,
        next: 1.7,
        css: "--resume-line",
        value: "1.7",
      },
      {
        label: "页面留白",
        start: 44,
        next: 46,
        css: "--resume-padding",
        value: "46px",
      },
    ];
    for (const control of controls) {
      const input = page.getByRole("slider", {
        name: control.label,
        exact: true,
      });
      const root = page.locator('[data-slot="slider"]').filter({ has: input });
      const track = root.locator('[data-slot="slider-track"]');
      const thumb = root.locator('[data-slot="slider-thumb"]');
      await expect(input).toHaveValue(String(control.start));
      await track.scrollIntoViewIfNeeded();
      await expect(track).toBeVisible();
      await expect(thumb).toBeVisible();
      const trackBox = await track.boundingBox();
      // Preserve HeroUI's full-height hit area instead of the previous 5px rail.
      expect(trackBox!.height).toBeGreaterThanOrEqual(8);
      await input.press("ArrowRight");
      await expect(input).toHaveValue(String(control.next));
      await expect(root.locator('[data-slot="slider-output"]')).toContainText(
        String(control.next),
      );
      await expect(page.getByTestId("resume-paper")).toHaveCSS(
        control.css,
        control.value,
      );
    }

    const font = page.getByRole("slider", { name: "正文大小", exact: true });
    const root = page.locator('[data-slot="slider"]').filter({ has: font });
    const track = root.locator('[data-slot="slider-track"]');
    await track.scrollIntoViewIfNeeded();
    const box = (await track.boundingBox())!;
    const thumb = (await root
      .locator('[data-slot="slider-thumb"]')
      .boundingBox())!;
    await page.mouse.move(
      thumb.x + thumb.width / 2,
      thumb.y + thumb.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, {
      steps: 12,
    });
    await page.mouse.up();
    expect(Number(await font.inputValue())).toBeGreaterThan(12.5);
    await font.press("End");
    await expect(font).toHaveValue("18");
    await font.press("Home");
    await expect(font).toHaveValue("9");
    await font.press("ArrowRight");
    await expect(font).toHaveValue("9.5");
    await expect(page.getByTestId("resume-paper")).toHaveCSS(
      "--resume-size",
      "9.5px",
    );
    await page.screenshot({
      path: `outputs/ui-review/editor-sliders-${mobile ? "mobile" : "desktop"}.png`,
    });

    await page.reload({ waitUntil: "domcontentloaded" });
    await page
      .getByRole("button", { name: "展开排版设置", exact: true })
      .click();
    await expect(
      page.getByRole("slider", { name: "正文大小", exact: true }),
    ).toHaveValue("9.5");
    await expect(
      page.getByRole("slider", { name: "行间距", exact: true }),
    ).toHaveValue("1.7");
    await expect(
      page.getByRole("slider", { name: "页面留白", exact: true }),
    ).toHaveValue("46");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });
}
