// Files, services and details that aren't there.
const { test, expect, regions } = require("./fixtures");

// What the page says when a file is missing. The first two are the page itself.
const FILES = {
  regions: "The page couldn't load", resorts: "The page couldn't load",
  drives: "Drive times couldn't be loaded", snow: "Snow station readings couldn't be loaded", reports: "Resort reports couldn't be loaded",
  places: "ZIP code areas couldn't be loaded", tickets: "Ticket details couldn't be loaded",
  slopes: null, outlines: null, photos: null,
};
for (const [name, says] of Object.entries(FILES)) {
  for (const [how, body] of [["missing", null], ["cut off", '{"areas": {"Vail'], ["empty", ""]]) {
    test(`${name}.json ${how}`, async ({ site, page }) => {
      await site.open({ files: { [name]: body }, storage: { "ski.passes": [], "ski.zip": "80207" } });
      if (says) await expect(page.locator("#ski-status")).toContainText(says);
      if (says === "The page couldn't load") return;
      await site.ready();
      await site.expectNoBrokenText(name);
      await expect(page.locator(".tile.small")).toHaveCount(regions[0].resorts.length);
    });
  }
}

test("a region's file missing leaves the other regions", async ({ site, page }) => {
  await site.visit({ files: { "regions/canada": null } });
  await expect(page.locator("#ski-status")).toContainText("Canada couldn't be loaded");
  await expect(page.locator("#region option")).toHaveCount(regions.length); // One fewer region, and "All regions".
});

test("the forecast service refusing", async ({ site, page }) => {
  await site.visit({ weather: "down" });
  await expect(page.locator("#ski-status")).toContainText("The forecast couldn't be loaded");
  await expect(page.locator("#ski-tiles .selected")).toContainText("Base depth");
  await site.expectNoBrokenText("no forecast");
  await site.tab("tableview");
  await site.expectNoBrokenText("no forecast, table");
});

test("the forecast service slow: everything else shows meanwhile", async ({ site, page }) => {
  await site.open({ weather: "slow", storage: { "ski.passes": [] } });
  await expect(page.locator("#ski-tiles .selected")).toContainText("Base depth", { timeout: 5000 });
});

test("gaps inside the forecast", async ({ site, page }) => {
  await site.visit({
    weather: (places) => places.map((p) => ({ ...p, daily: Object.fromEntries(Object.entries(p.daily).map(([k, v]) => [k, k === "time" ? v : v.map((x, i) => (i % 2 ? null : x))])) })),
  });
  await site.expectNoBrokenText("gaps, week");
  await page.locator('[data-key^="day-"]').nth(1).click();
  await site.expectNoBrokenText("gaps, one day");
});

// One mountain without a detail must not stop the page, as one without a snow station once did.
for (const field of ["station", "lift_hours", "parking", "report_key", "slopes", "tickets", "report", "drive"]) {
  test(`a mountain without ${field}`, async ({ site, page }) => {
    const without = (r) => ({ ...r, resorts: r.resorts.map((x) => (x.name === "Vail" ? { ...x, [field]: null } : x)) });
    const drop = (key) => (data) => { delete data[key].Vail; return data; };
    const files = {
      slopes: { slopes: drop("areas") }, tickets: { tickets: drop("mountains") }, report: { reports: drop("areas") },
      drive: { drives: (d) => { d.zips["80207"][2][d.resorts.indexOf("Vail")] = null; return d; } },
    }[field] ?? { resorts: without };
    await site.visit({ zip: "80207", files });
    await page.locator('[data-key="tile-Vail"]').click();
    expect(await site.selected()).toBe("Vail");
    await expect(page.locator("#ski-tiles .selected a", { hasText: "own page" })).toHaveAttribute("href", /^https:/);
    await site.expectNoBrokenText(field);
    await site.tab("tableview");
    await site.expectNoBrokenText(`${field}, table`);
  });
}

test("a missing resort number says so and links to the resort", async ({ site, page }) => {
  await site.visit({ files: { reports: (r) => { delete r.areas.Vail; return r; } } });
  await page.locator('[data-key="tile-Vail"]').click();
  const tile = page.locator("#ski-tiles .selected");
  await expect(tile).toContainText("We don't have the resort's base depth");
  await expect(tile).toContainText("Snow station depth");
});

test("a number that was left out for looking wrong says that", async ({ site, page }) => {
  await site.visit({ files: { reports: (r) => { const { base_in: _, ...rest } = r.areas.Vail; r.areas.Vail = { ...rest, left_out: ["base_in"] }; return r; } } });
  await page.locator('[data-key="tile-Vail"]').click();
  const tile = page.locator("#ski-tiles .selected");
  await expect(tile).toContainText("The resort's base depth didn't look right, so we left it out");
  await expect(tile).not.toContainText("We don't have");
});

test("a count of none is shown as none, not as missing", async ({ site, page }) => {
  await site.visit({ files: { reports: (r) => { Object.assign(r.areas.Vail, { base_in: 0, last_24h_in: 0, trails_open: 0, lifts_open: 0 }); return r; } } });
  await page.locator('[data-key="tile-Vail"]').click();
  const tile = page.locator("#ski-tiles .selected");
  await expect(tile).toContainText("0 of 120");
  await expect(tile).not.toContainText("We don't have");
});
