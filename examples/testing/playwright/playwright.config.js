import { defineConfig, devices } from "@playwright/test";

/**
 * Config for both API and UI tests against the mock server in ../postman/examples.
 * `webServer` auto-starts the mock server before the suite and shuts it down after.
 */
export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [["html", { open: "never" }], ["list"]],

  use: {
    baseURL: process.env.BASE_URL || "http://localhost:3000",
    extraHTTPHeaders: { "Content-Type": "application/json" },
    trace: "on-first-retry", // record a trace when a test retries; view with `playwright show-trace`
    // Slow every browser action down so you can follow along in headed mode.
    // Override per run: SLOWMO=1500 pnpm test:headed   (or SLOWMO=0 for full speed / CI)
    launchOptions: { slowMo: Number(process.env.SLOWMO ?? 800) },
  },

  projects: [
    // API tests need no browser.
    { name: "api", testDir: "./tests/api" },

    // UI tests — drive the demo SPA at /app in a real browser.
    // The `setup` project logs in once and saves the session; `chromium`
    // reuses it via storageState so tests start already authenticated.
    { name: "setup", testMatch: /.*\.setup\.js/ },
    {
      name: "chromium",
      testDir: "./tests/ui",
      testIgnore: /.*\.setup\.js/,
      use: { ...devices["Desktop Chrome"], storageState: ".auth/user.json" },
      dependencies: ["setup"],
    },
  ],

  // Auto-start the mock API. Remove if you run the server yourself.
  webServer: {
    command: "pnpm start",
    cwd: "../postman/examples",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
