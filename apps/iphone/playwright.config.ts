import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "../../tests/iphone",
  outputDir: "../../test-results/iphone",
  use: {
    baseURL: "http://127.0.0.1:65526",
    viewport: { width: 390, height: 844 },
    launchOptions: {
      executablePath:
        process.env.PEEL_BROWSER_PATH ||
        (process.platform === "darwin"
          ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
          : undefined),
    },
  },
  webServer: {
    command: "pnpm --filter @peel/iphone dev --port 65526",
    url: "http://127.0.0.1:65526",
    reuseExistingServer: false,
  },
  reporter: "list",
});
