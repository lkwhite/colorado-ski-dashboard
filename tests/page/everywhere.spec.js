// "All regions" in the region menu.
const { test, expect, regions, resorts, passes } = require("./fixtures");

const locations = (site) => site.requests.filter((url) => url.includes("api.open-meteo.com"))
  .reduce((sum, url) => sum + new URL(url).searchParams.get("latitude").split(",").length, 0);

test("All regions shows every mountain, and asks for few forecasts", async ({ site, page }) => {
  await site.visit({ region: "all" });
  expect((await site.tiles()).sort()).toEqual(resorts.map((r) => r.name).sort());
  // One each, and three for the selected mountain. The service allows 600 a minute.
  expect(locations(site)).toBeLessThanOrEqual(resorts.length + 3);
  await expect(page.locator(".small-tiles.by-region")).toHaveCount(regions.length);
  await site.expectNoBrokenText("tiles");
  for (const { name } of regions.map((r) => r.resorts.at(-1))) {
    await page.locator(`[data-key="tile-${name}"]`).click();
    await site.ready();
    expect(await site.selected()).toBe(name);
    await site.expectNoBrokenText(name);
  }
  await site.tab("tableview");
  expect((await site.rows()).length).toBe(resorts.length);
  await site.expectNoBrokenText("table");
});

test("All regions follows the pass, and is remembered", async ({ site, page }) => {
  await site.visit({ pass: "epic-local", zip: "80207" });
  await page.locator("#region").selectOption("all");
  await site.ready();
  const mine = resorts.map((r) => r.name).filter((name) => name in passes["epic-local"].areas).sort();
  expect((await site.tiles()).sort()).toEqual(mine);
  await page.locator('[data-key="tile-Stowe"]').click();
  await page.reload();
  await site.ready();
  expect(await site.selected()).toBe("Stowe");
  expect((await site.tiles()).sort()).toEqual(mine);
});

for (const weather of ["down", "slow"]) {
  test(`All regions still opens when the forecast is ${weather}`, async ({ site, page }) => {
    await site.open({ weather, storage: { "ski.passes": [], "ski.region": "all" } });
    await expect(page.locator("#ski-tiles .selected h2")).toBeVisible();
    expect((await site.tiles()).length).toBe(resorts.length);
    await expect(page.locator("#ski-status")).toContainText(weather === "down" ? "couldn't be loaded" : "Loading");
    await site.expectNoBrokenText("tiles");
  });
}

test("All regions fits a phone", async ({ site, page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await site.visit({ region: "all" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
