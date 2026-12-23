// Every mountain, column and button, in every region.
const { test, expect, regions } = require("./fixtures");

for (const region of regions) {
  test(`${region.name}: every mountain opens`, async ({ site, page }) => {
    test.slow();
    await site.visit({ region: region.id });
    expect((await site.tiles()).sort()).toEqual(region.resorts.map((r) => r.name).sort());
    await page.locator('[data-key="tickets"]').click(); // They stay open from one mountain to the next.
    for (const { name, base_ft: base, top_ft: top } of region.resorts) {
      await page.locator(`[data-key="tile-${name}"]`).click();
      expect(await site.selected()).toBe(name);
      const tile = page.locator("#ski-tiles .selected");
      await expect(tile).toContainText(`${top.toLocaleString("en-US")} ft`);
      await expect(tile).toContainText(`${base.toLocaleString("en-US")} ft`);
      if (!region.abroad) await expect(tile.locator("details a", { hasText: "ticket page" })).toHaveAttribute("href", /^https:/);
      await site.expectNoBrokenText(name);
    }
  });

  test(`${region.name}: every table column sorts`, async ({ site, page }) => {
    await site.visit({ region: region.id });
    await site.tab("tableview");
    const heads = page.locator("#ski-table thead button");
    for (let i = 0; i < await heads.count(); i += 1) {
      for (const _ of ["one way", "the other"]) {
        await heads.nth(i).click();
        await expect(page.locator("#ski-table tbody tr")).toHaveCount(region.resorts.length);
      }
    }
    await site.expectNoBrokenText("table");
  });
}

test("the table sorts numbers as numbers, with gaps last", async ({ site, page }) => {
  const depths = { Vail: 9, Keystone: 100, Breckenridge: 25 };
  await site.visit({ files: { reports: (r) => ({ areas: Object.fromEntries(Object.entries(depths).map(([n, base_in]) => [n, { ...r.areas[n], base_in }])) }) } });
  await site.tab("tableview");
  const head = page.locator("#ski-table thead button", { hasText: "Base depth" });
  await head.click();
  expect((await site.rows()).slice(0, 3)).toEqual(["Keystone", "Breckenridge", "Vail"]);
  await head.click();
  expect((await site.rows()).slice(0, 3)).toEqual(["Vail", "Breckenridge", "Keystone"]);
});

test("every button on the dashboard works", async ({ site, page }) => {
  await site.visit({ pass: "epic-local", zip: "80207" });
  const keys = await page.locator("#ski-tiles button[data-key]").evaluateAll((nodes) => nodes.map((n) => n.dataset.key));
  expect(keys.length).toBeGreaterThan(20);
  for (const key of keys) {
    const button = page.locator(`#ski-tiles [data-key="${key}"]`);
    // A day's own button moves when it opens. Map stakes can overlap, as people find too.
    if (await button.count()) await button.dispatchEvent("click");
    await site.expectNoBrokenText(key);
  }
  const facts = page.locator('[data-key^="fact-"]');
  await site.settings();
  for (let i = 0; i < await facts.count(); i += 1) await facts.nth(i).setChecked(true);
  await site.expectNoBrokenText("every fact shown");
});

for (const width of [375, 768, 1280]) {
  test(`nothing spills sideways at ${width} pixels`, async ({ site, page }) => {
    await page.setViewportSize({ width, height: 800 });
    const spill = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await site.open();
    expect(await spill(), "opening questions").toBeLessThanOrEqual(0);
    for (const region of regions) {
      await site.visit({ region: region.id });
      expect(await spill(), `${region.name} tiles`).toBeLessThanOrEqual(0);
      await site.tab("tableview");
      expect(await spill(), `${region.name} table`).toBeLessThanOrEqual(0);
      await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    }
  });
}
