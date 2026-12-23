// Units, photos and access for everyone.
const { test, expect, read } = require("./fixtures");
const { AxeBuilder } = require("@axe-core/playwright");

test("inches and centimeters, Fahrenheit and Celsius", async ({ site, page }) => {
  await site.visit({ zip: "80207" });
  await page.locator('[data-key="tile-Vail"]').click();
  const tile = page.locator("#ski-tiles .selected");
  await expect(tile).toContainText("40 in");
  await expect(tile).toContainText("5 in");
  const high = await tile.locator("svg text", { hasText: "High" }).first().textContent();
  await site.setting('[data-unit="snow"][value="cm"]');
  await site.setting('[data-unit="temp"][value="C"]');
  await expect(tile).toContainText("102 cm"); // 40 in
  await expect(tile).toContainText("13 cm"); // 5 in
  const fahrenheit = Number(high.match(/-?\d+/)[0]);
  await expect(tile.locator("svg text", { hasText: "High" }).first()).toHaveText(`High ${Math.round((fahrenheit - 32) / 1.8)}°`);
  await expect(page.locator(".map")).toContainText("61 cm"); // 24 in at the station
  await site.tab("tableview");
  const row = page.locator("#ski-table tr", { has: page.locator("th", { hasText: /^Vail/ }) });
  await expect(row).toContainText("102 cm");
  await expect(row).toContainText("station: 61 cm");
  await expect(row).toContainText("53 cm"); // 21 in over the week
  await expect(row).not.toContainText(" in");
  await page.reload();
  await expect(page.locator('[data-unit="snow"][value="cm"]')).toHaveAttribute("aria-pressed", "true");
});

test("photos on and off leave the tiles where they were, with the right credit", async ({ site, page }) => {
  await site.visit();
  await page.locator('[data-key="tile-Vail"]').click();
  const top = () => page.locator("#ski-tiles .selected").evaluate((n) => Math.round(n.getBoundingClientRect().top + window.scrollY));
  const photo = page.locator("#backdrop img");
  await expect(photo).toHaveCount(1);
  const shown = (await photo.getAttribute("src")).replace("photos/", "");
  const { title, by } = read("photos").find((p) => p.image === shown);
  await expect(page.locator("#photo-credit")).toContainText(title);
  await expect(page.locator("#photo-credit")).toContainText(by);
  const before = await top();
  await site.setting("#photos-on");
  await expect(photo).toHaveCount(0);
  await expect(page.locator("#photo-credit")).toBeEmpty();
  expect(await top()).toBe(before);
});

test("a mountain without a photo of its own never gets another mountain's", async ({ site, page }) => {
  const photos = read("photos");
  await site.visit({ region: "canada" });
  const shown = (await page.locator("#backdrop img").getAttribute("src")).replace("photos/", "");
  const { of } = photos.find((p) => p.image === shown);
  expect(["mountains", "riders", await site.selected()]).toContain(of);
});

for (const [where, prepare] of Object.entries({
  "the opening questions": (site) => site.open(),
  "the tiles": async (site) => { await site.visit({ pass: "epic-local", zip: "80207" }); await site.setting("#photos-on"); },
  "the table": async (site) => { await site.visit({ pass: "epic-local", zip: "80207" }); await site.setting("#photos-on"); await site.tab("tableview"); },
})) {
  test(`an accessibility scan of ${where} finds nothing serious`, async ({ site, page }) => {
    await prepare(site);
    const { violations } = await new AxeBuilder({ page })
      // A forecast day is read out as a sentence, in place of its column of bare numbers.
      .disableRules("label-content-name-mismatch").analyze();
    const serious = violations.filter((v) => ["serious", "critical"].includes(v.impact));
    expect(serious.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.target} ${n.failureSummary}`).join(" | ")}`)).toEqual([]);
  });
}

test("the page works from the keyboard, and focus isn't lost", async ({ site, page, browserName }) => {
  test.skip(browserName === "webkit", "Safari tabs to buttons only when the person turns that on.");
  await site.open();
  await page.locator("#zip").focus();
  await page.keyboard.type("80207");
  await page.keyboard.press("Enter");
  await site.ready();
  const vail = page.locator('[data-key="tile-Vail"]');
  await vail.focus();
  await page.keyboard.press("Enter");
  expect(await site.selected()).toBe("Vail");
  await expect(vail).toBeFocused();
  const day = page.locator('.forecast [data-key^="day-"]').nth(1);
  const key = await day.getAttribute("data-key");
  await day.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(`[data-key="${key}"]`)).toBeFocused();
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);
});

for (const width of [1000, 1280, 1440]) {
  test(`a day without snow leaves no tall gap in the chart at ${width} pixels`, async ({ site, page }) => {
    await page.setViewportSize({ width, height: 900 });
    await site.visit({ pass: "epic-local", zip: "80207", weather: (places) => {
      for (const { daily, hourly } of places) {
        daily.snowfall_sum.fill(0);
        hourly.snowfall.fill(0);
      }
      return places;
    } });
    for (const days of [1, 3, 7, 14]) {
      await page.locator(`[data-key="Forecast length-${days}"]`).click();
      expect((await page.locator(".forecast .bar-room").first().boundingBox()).height, `${days} days`).toBeLessThan(120);
    }
  });
}
