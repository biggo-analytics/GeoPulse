import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:8787";
const chromium = "/usr/bin/chromium";

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  workers: 2,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    launchOptions:
      !process.env.CI && existsSync(chromium)
        ? { executablePath: chromium }
        : {},
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run preview",
    url: baseURL + "/api/v1",
    reuseExistingServer: !process.env.CI,
    timeout: 90_000,
  },
});
