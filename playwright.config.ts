import { defineConfig, devices } from "@playwright/test";

import { databaseUrl } from "./tests/integration/database";

/**
 * End-to-end tests drive a production build in a real browser against a real database.
 *
 *   pnpm test:e2e                      uses Playwright's own Chromium (as CI does)
 *   PW_CHANNEL=chrome pnpm test:e2e    uses the Chrome already installed on this machine
 */
const PORT = 3311;
const baseURL = `http://127.0.0.1:${PORT}`;
const channel = process.env.PW_CHANNEL;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], ...(channel ? { channel } : {}) },
    },
    {
      // A phone-sized, touch viewport: where most participants will open their link.
      name: "phone",
      use: { ...devices["Pixel 7"], ...(channel ? { channel } : {}) },
      testMatch: /(journey|accessibility|gmail)\.spec\.ts/,
    },
  ],
  webServer: {
    command: `pnpm exec tsx tests/e2e/prepare-database.ts && pnpm build && pnpm start --hostname 127.0.0.1 --port ${PORT}`,
    url: `${baseURL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      DATABASE_URL: databaseUrl("grab_bag_e2e"),
      APP_URL: baseURL,
      // Placeholder Google credentials switch the Gmail feature on, so its interface and the
      // start and end of the OAuth flow can be tested. No test ever reaches Google: the browser
      // tests intercept the consent screen, and the token exchange is covered by the
      // integration suite against a scripted stand-in.
      GOOGLE_CLIENT_ID: "e2e-client-id.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "e2e-client-secret",
      OAUTH_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 11).toString("base64"),
    },
  },
});
