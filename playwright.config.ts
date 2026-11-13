import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 45000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.MOGE_BASE_URL || "http://127.0.0.1:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: process.env.MOGE_CHROMIUM_PATH
      ? { executablePath: process.env.MOGE_CHROMIUM_PATH }
      : {},
  },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 1000 },
      },
    },
  ],
  webServer: process.env.MOGE_EXTERNAL_SERVER
    ? undefined
    : {
        command: "pnpm dev --port 3000",
        url: "http://127.0.0.1:3000",
        reuseExistingServer: true,
      },
});
