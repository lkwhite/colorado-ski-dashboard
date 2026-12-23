// The published site as a visitor gets it.
const { test, expect } = require("playwright/test");

// The forecast service allows 600 mountains' forecasts a minute from one address, and
// a visit to every region uses more than half of them. So one engine visits them all
// and the others only open the page, and a second try waits for the limit to pass.
test.beforeEach(async ({}, info) => {
  if (!info.retry) return;
  info.setTimeout(info.timeout + 125_000);
  await new Promise((done) => { setTimeout(done, 120_000); });
});

test("every region loads with a forecast for every mountain", async ({ page, browserName }) => {
  const errors = [];
  const forecasts = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (!request.url().includes("api.open-meteo.com")) return;
    forecasts.push(request.url());
    console.log("Asked for a forecast");
  });

  // The run's log says how the forecast service answered.
  page.on("requestfinished", async (request) => {
    if (!request.url().includes("api.open-meteo.com")) return;
    const response = await request.response();
    const points = new URL(request.url()).searchParams.get("latitude").split(",").length;
    console.log(`Forecast for ${points} points: ${response?.status()} after ${Math.round(request.timing().responseEnd)} ms`);
  });
  page.on("requestfailed", (request) => console.log(`Failed: ${request.url().slice(0, 80)} ${request.failure()?.errorText}`));

  await page.goto("./");
  await page.locator("#zip").fill("80207");
  await page.locator(".main-action").click();
  await expect(page.locator("#ski-tiles .selected h2")).toBeVisible();
  const regions = await page.locator("#region option").evaluateAll((options) => options.map((o) => o.value).filter((id) => id !== "all")); // It would repeat the others' requests.
  expect(regions.length).toBeGreaterThanOrEqual(6);

  for (const region of browserName === "chromium" ? regions : regions.slice(0, 1)) {
    await page.locator("#region").selectOption(region);
    await expect(page.locator("#ski-status"), `${region}: what the page says is missing`).toHaveText("");
    if (await page.locator(".openings").count()) { // Every mountain here is closed for the summer.
      expect(await page.locator(".opening-list button").count(), region).toBeGreaterThan(5);
      continue;
    }
    await page.locator('[data-tab="tableview"]').click();
    const highs = await page.locator("#ski-table tbody tr").evaluateAll((rows) => {
      const at = [...document.querySelectorAll("#ski-table thead th")].findIndex((th) => th.textContent.startsWith("High / low"));
      return rows.map((row) => [row.cells[0].firstChild.textContent, row.cells[at].textContent]);
    });
    expect(highs.length, region).toBeGreaterThan(5);
    expect(highs.filter(([, high]) => !/^-?\d+° \/ -?\d+°/.test(high)), `${region}: mountains without a forecast`).toEqual([]);
    expect((await page.locator("body").innerText()).match(/undefined|\bNaN\b|\[object /g), region).toBeNull();
    await page.locator('[data-tab="tiles"]').click();
  }
  // Three requests a region.
  expect(forecasts.length).toBeLessThanOrEqual(3 * regions.length);
  expect(errors).toEqual([]);
});
