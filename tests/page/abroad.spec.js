// Regions people fly to: Europe and Asia.
const { test, expect, regions } = require("./fixtures");

for (const region of regions.filter((r) => r.abroad)) {
  test(`${region.name}: no drives or parking, even with a ZIP code`, async ({ site, page }) => {
    await site.visit({ region: region.id, zip: "80207" });
    await expect(page.locator(".detail-tiles")).not.toContainText("Drive");
    await expect(page.locator(".detail-tiles")).not.toContainText("Parking");
    await expect(page.locator(".small .fact", { hasText: "Drive" })).toHaveCount(0);
  });
}

test("nothing abroad shows a column or a tile line with no numbers", async ({ site, page }) => {
  await site.visit({ region: "asia" });
  await expect(page.locator(".small").first()).not.toContainText("n/a");
  await expect(page.locator(".map h2")).toHaveText("Snow forecast, next 7 days");
  await expect(page.locator(".map")).not.toContainText("Depth");
  await site.tab("tableview");
  await expect(page.locator("#ski-table")).not.toContainText("n/a");
});

test("with all regions, the map shows the selected mountain's part of the world", async ({ site, page }) => {
  const abroad = (id) => regions.find((r) => r.id === id).resorts.map((r) => r.name);
  await site.visit({ region: "all" });
  await page.locator('[data-key="tile-Vail"]').click();
  await expect(page.locator('[data-key="map-Vail"]')).toBeVisible();
  expect((await site.stakes()).filter((name) => [...abroad("europe"), ...abroad("asia")].includes(name))).toEqual([]);
  await page.locator('[data-key="tile-Zermatt"]').click();
  await expect(page.locator('[data-key="map-Zermatt"]')).toBeVisible();
  expect((await site.stakes()).sort()).toEqual(abroad("europe").sort());
});

test("a destination says its country, and which part the forecast is for", async ({ site, page }) => {
  await site.visit({ region: "europe", pass: "ikon-base" });
  await page.locator('[data-key="tile-Dolomiti Superski"]').click();
  await expect(page.locator("#ski-tiles .selected")).toContainText("Italy. Ikon Base Pass: 5 days, November 15 to April 15.");
  await expect(page.locator(".forecast h2")).toHaveText("Next 7 days, Val Gardena");
});

test("Epic Local has its own dates at Verbier", async ({ site, page }) => {
  await site.visit({ region: "europe", pass: "epic-local", now: "2027-02-08T12:00:00Z" });
  expect((await site.tiles()).sort()).toEqual(["Andermatt-Sedrun-Disentis", "Crans-Montana", "Verbier 4 Vallées"]);
  await expect(page.locator(".small .blackout")).toHaveCount(1);
  await expect(page.locator('[data-key="tile-Verbier 4 Vallées"] .blackout')).toHaveText("Blackout today");
});

// At 11 AM on December 25 in Denver it's 3 AM on the 26th in Japan, the first blackout day.
test("with all regions, each mountain has its own today", async ({ site, page }) => {
  await site.visit({ region: "all", pass: "ikon-base", now: "2026-12-25T18:00:00Z" });
  const niseko = page.locator('[data-key="tile-Niseko United"]');
  const steamboat = page.locator('[data-key="tile-Steamboat"]');
  for (const tile of [steamboat, niseko]) {
    await tile.click();
    await site.ready();
    await expect(niseko.locator(".blackout")).toHaveText("Blackout today");
    await expect(steamboat.locator(".blackout")).toHaveCount(0);
    await expect(niseko).toContainText("21.0 in"); // All seven days of snow.
    await expect(steamboat).toContainText("21.0 in");
  }
  await expect(page.locator(".forecast")).toContainText("Dec 26");
});
