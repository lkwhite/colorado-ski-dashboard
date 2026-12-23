// Browser tests of the built page, with stand-in data. See tests/page/.
const { defineConfig } = require("playwright/test");

module.exports = defineConfig({
  testDir: "tests/page",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: { baseURL: "http://localhost:8123", viewport: { width: 1280, height: 900 } },
  webServer: { command: "python3 -m http.server 8123 --directory _site", port: 8123, reuseExistingServer: !process.env.CI, stdout: "ignore", stderr: "ignore" },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "firefox", use: { browserName: "firefox" } },
    { name: "webkit", use: { browserName: "webkit" } }, // The engine in Safari.
  ],
});
