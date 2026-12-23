// The page of past pass prices.
const { test, expect, read } = require("./fixtures");
const { AxeBuilder } = require("@axe-core/playwright");

const prices = read("pass-prices");

test("every pass shows its prices", async ({ site, page }) => {
  await site.open({ url: "passes.html" });
  for (const { id, name } of prices.passes) {
    await page.locator("#pass-picker button", { hasText: name.replace(" Pass", "") }).first().click();
    await expect(page.locator("#pass-history h2").first()).toHaveText(`${name} through the year`);
    const newest = prices.seasons[0].prices[id].filter(([, price]) => price !== null).at(-1)[1];
    await expect(page.locator("#pass-history")).toContainText(`$${newest.toLocaleString("en-US")}`);
    await site.expectNoBrokenText(name);
  }
});

test("a link opens on its pass, and the visitor's own pass comes next", async ({ site, page }) => {
  const [first, second] = prices.passes.slice(-2);
  await site.open({ url: `passes.html?pass=${first.id}`, storage: { "ski.passes": [second.id] } });
  await expect(page.locator("#pass-history h2").first()).toContainText(first.name);
  await site.open({ url: "passes.html" });
  await expect(page.locator("#pass-history h2").first()).toContainText(second.name);
});

test("a missing price file is explained", async ({ site, page }) => {
  await site.open({ url: "passes.html", files: { "pass-prices": null } });
  await expect(page.locator("#pass-status")).toContainText("Pass prices couldn't be loaded.");
});

test("on a phone it fits, with no serious accessibility findings", async ({ site, page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await site.open({ url: "passes.html" });
  await expect(page.locator("#pass-history")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => [v.id, v.nodes[0].html])).toEqual([]);
});
