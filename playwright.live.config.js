// Opens the published site, with its real data. See tests/live/.
const { defineConfig } = require("playwright/test");

module.exports = defineConfig({
  testDir: "tests/live",
  retries: 1, // The forecast service or the network can fail for a moment.
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: { baseURL: process.env.SITE ?? "https://lkwhite.github.io/colorado-ski-dashboard/" },
  projects: ["chromium", "firefox", "webkit"].map((browserName) => ({ name: browserName, use: { browserName } })),
});
