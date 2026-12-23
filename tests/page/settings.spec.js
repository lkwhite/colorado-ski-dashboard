// The Settings menu, snow totals and open runs.
const { test, expect } = require("./fixtures");

// Remove once https://github.com/lkwhite/colorado-ski-dashboard/pull/8 is merged.
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  test.skip(await page.locator("#settings").count() === 0, "The Settings menu isn't on this version of the page.");
});

test("the menu closes with Escape and with a click elsewhere, and stays open while used", async ({ site, page }) => {
  await site.visit();
  const menu = page.locator("#settings");
  await site.settings();
  await page.locator('[data-key="fact-lifts"]').click();
  await expect(menu).toHaveAttribute("open", "");
  await expect(page.locator('[data-key="tile-Vail"]')).toContainText("Lifts open");
  await page.keyboard.press("Escape");
  await expect(menu).not.toHaveAttribute("open", "");
  await expect(menu.locator("summary")).toBeFocused();
  await site.settings();
  await page.locator("h1:visible").click();
  await expect(menu).not.toHaveAttribute("open", "");
});

test("tile choices are kept for the next visit", async ({ site, page }) => {
  await site.visit();
  await site.setting('[data-key="fact-lifts"]');
  await page.reload();
  await site.ready();
  await expect(page.locator('[data-key="tile-Vail"]')).toContainText("Lifts open");
});

test("snow totals and open runs", async ({ site, page }) => {
  await site.visit();
  await page.locator('[data-key="tile-Vail"]').click();
  const tile = page.locator("#ski-tiles .selected");
  await expect(tile.locator("div", { has: page.locator("dt", { hasText: "Last 7 days" }) }).last()).toContainText("14 in");
  await expect(tile.locator("div", { has: page.locator("dt", { hasText: "This season" }) }).last()).toContainText("90 in");
  await expect(tile).toContainText("5 green, 12 blue, 11 black, 2 other");
  await page.locator('[data-key="tile-Eldora"]').click(); // Its report has no trails.
  await expect(tile).toContainText("90 in");
  await expect(tile).not.toContainText("Open runs");
});

test("on a phone, the other mountains come before the forecast and stay put when one is picked", async ({ site, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await site.visit();
  const top = (selector) => page.locator(selector).first().evaluate((n) => n.getBoundingClientRect().top + window.scrollY);
  expect(await top(".selected")).toBeLessThan(await top(".small-tiles"));
  expect(await top(".small-tiles")).toBeLessThan(await top(".forecast"));
  const row = page.locator(".small-tiles").first();
  await row.evaluate((n) => { n.scrollLeft = 300; });
  const kept = await row.evaluate((n) => n.scrollLeft);
  await page.locator('[data-key="tile-Vail"]').dispatchEvent("click");
  expect(await row.evaluate((n) => n.scrollLeft)).toBe(kept);
});
