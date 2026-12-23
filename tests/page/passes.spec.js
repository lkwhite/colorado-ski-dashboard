// The mountains shown for each pass, in the tiles, the table and the map.
const { test, expect, regions, colorado, passes } = require("./fixtures");

const choices = [["no pass"], ...Object.keys(passes).map((id) => [id, id]), ["Epic and Ikon", "epic", "ikon"]];

for (const [label, ...chosen] of choices) {
  test(`${label}: tiles, table and map agree in every region`, async ({ site, page }) => {
    await site.open();
    await site.answer({ pass: chosen });
    await site.ready();
    for (const region of regions) {
      await page.locator("#region").selectOption(region.id);
      await site.ready();
      const all = region.resorts.map((r) => r.name).sort();
      const mine = all.filter((name) => chosen.some((id) => passes[id].areas[name]));
      const start = mine.length ? mine : all; // A pass with nothing here shows everything.
      const others = page.locator("#others");

      const expectShown = async (names, when) => {
        await site.tab("tiles");
        expect((await site.tiles()).sort(), `${region.name} tiles, ${when}`).toEqual(names);
        const stakes = await site.stakes();
        expect(names, `${region.name} map, ${when}`).toEqual(expect.arrayContaining(stakes));
        expect(stakes, `${region.name} map, ${when}`).toEqual(expect.arrayContaining(start));
        await site.tab("tableview");
        expect((await site.rows()).sort(), `${region.name} table, ${when}`).toEqual(names);
        await site.tab("tiles");
      };
      await expectShown(start, "at first");
      if (start.length < all.length) {
        await expect(others).toContainText(`Show ${all.length - start.length} other`);
        await others.click();
        await expectShown(all, "with the others");
        await others.click();
        await expectShown(start, "without them again");
      } else {
        await expect(others).toBeHidden();
      }
    }
  });
}

test("a pass's access and blackout dates are on its tile", async ({ site, page }) => {
  await site.visit({ pass: "epic-local" });
  await page.locator('[data-key="tile-Vail"]').click();
  const { access } = passes["epic-local"].areas.Vail;
  await expect(page.locator("#ski-tiles .selected")).toContainText(`Epic Local Pass: ${access}. Blackout: Dec 26`);
});

test("the pass can be changed and cancelled", async ({ site, page }) => {
  await site.visit({ pass: "epic" });
  const before = await site.tiles();
  await page.locator("#edit-pass").click();
  await page.locator("#setup-cancel").click();
  await site.ready();
  expect(await site.tiles()).toEqual(before);
  await page.locator("#edit-pass").click();
  await site.answer({ pass: "ikon" });
  await site.ready();
  // Epic is still chosen, since only the Ikon answer changed.
  const wanted = colorado.map((r) => r.name).filter((n) => passes.epic.areas[n] || passes.ikon.areas[n]).sort();
  expect((await site.tiles()).sort()).toEqual(wanted);
});
