import { defineConfig } from "@playwright/test";

/** Each run starts with an empty server of its own. Build first: npm run build. */
export const SERVER = "http://localhost:4301";
export const BROWSER = "http://localhost:4302";
export const SETUP_CODE = "test-setup-code";
/** Tests run in processes of their own, which inherit this. */
export const DATA_DIR = (process.env.E2E_DATA_DIR ??= `test-results/server-${process.pid}`);

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  timeout: 45_000,
  expect: { timeout: 8_000 },
  workers: 3,
  reporter: "list",
  use: { viewport: { width: 1440, height: 860 }, actionTimeout: 8_000, trace: process.env.CI ? "retain-on-failure" : "off", colorScheme: "light", channel: process.env.CI ? undefined : "chrome" },
  webServer: [
    {
      command: "node dist-server/index.js", url: `${SERVER}/api/health`, reuseExistingServer: false,
      env: { PORT: "4301", BASE_URL: SERVER, SETUP_CODE, DATA_DIR },
    },
    { command: "npx vite preview --port 4302 --strictPort", url: BROWSER, reuseExistingServer: false },
  ],
});
