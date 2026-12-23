// The passes page: what each pass covers, past prices, and the planner.
const { test, expect, read, regions, passes } = require("./fixtures");
const { AxeBuilder } = require("@axe-core/playwright");

const prices = read("pass-prices");
const timeline = (page) => page.locator("#pass-history h2", { hasText: "through the year" });

test("every pass shows its prices", async ({ site, page }) => {
  await site.open({ url: "passes.html" });
  for (const { id, name } of prices.passes) {
    await page.locator("#pass-history").getByRole("button", { name: name.replace(" Pass", ""), exact: true }).click();
    await expect(timeline(page)).toHaveText(`${name} through the year`);
    const newest = prices.seasons[0].prices[id].filter(([, price]) => price !== null).at(-1)[1];
    await expect(page.locator("#pass-history")).toContainText(`$${newest.toLocaleString("en-US")}`);
    await site.expectNoBrokenText(name);
  }
});

test("a link opens on its pass, and the visitor's own pass comes next", async ({ site, page }) => {
  const [first, second] = prices.passes.slice(-2);
  await site.open({ url: `passes.html?pass=${first.id}`, storage: { "ski.passes": [second.id] } });
  await expect(timeline(page)).toContainText(first.name);
  await site.open({ url: "passes.html" });
  await expect(timeline(page)).toContainText(second.name);
});

test("a missing price file is explained", async ({ site, page }) => {
  await site.open({ url: "passes.html", files: { "pass-prices": null } });
  await expect(page.locator("#pass-status")).toContainText("Pass prices couldn't be loaded.");
});

test("the comparison counts each pass's mountains by region", async ({ site, page }) => {
  await site.open({ url: "passes.html" });
  const row = (name) => page.locator(".coverage tr", { has: page.getByRole("rowheader", { name, exact: true }) }).locator("td");
  const count = (names) => prices.passes.map(({ id }) => String(names.filter((name) => passes[id].areas[name]).length));
  await expect(row("All mountains")).toHaveText(count(regions.flatMap((r) => r.resorts.map((x) => x.name))));
  for (const region of regions) await expect(row(region.name)).toHaveText(count(region.resorts.map((r) => r.name)));
});

test("the planner shows what each pass covers, and keeps the season", async ({ site, page }) => {
  await site.open({ url: "passes.html?view=plan" });
  await page.getByLabel("Add a mountain").selectOption({ label: "Vail" });
  await page.getByLabel("Days at Vail", { exact: true }).fill("4");
  await page.getByLabel("Peak days at Vail").fill("1");
  const result = (name) => page.locator(".mixes > li", { has: page.getByText(name, { exact: true }) });
  await expect(result("Epic Local")).toContainText("Covers 3 of 4 days");
  await expect(result("Epic")).toContainText("Covers 4 of 4 days");
  await site.expectNoBrokenText("planner");
  await page.reload();
  await expect(page.getByLabel("Days at Vail", { exact: true })).toHaveValue("4");
});

for (const [view, id] of [["", "#pass-history"], ["?view=plan", "#pass-plan"]]) {
  test(`on a phone ${id} fits, with no serious accessibility findings`, async ({ site, page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await site.open({ url: `passes.html${view}` });
    await expect(page.locator(id)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => [v.id, v.nodes[0].html])).toEqual([]);
  });
}
