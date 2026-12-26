import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;

// Builds the real static site in local mode and serves it the way Cloudflare does, headers included.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 2,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "desktop",
      testIgnore: /phone/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    { name: "phone", testMatch: /phone|still/, use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: `npm run build && npx wrangler dev --port ${PORT} --show-interactive-dev-session=false`,
    url: `http://127.0.0.1:${PORT}`,
    env: { NEXT_PUBLIC_LOCAL_MODE: "1", WRANGLER_SEND_METRICS: "false" },
    timeout: 240_000,
    reuseExistingServer: false,
  },
});
