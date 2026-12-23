// Towns and addresses as the starting point.
const { test, expect } = require("./fixtures");

const driveTile = (page) => page.locator(".detail-tiles .tile", { hasText: "Drive and roads" });
const from = (page) => page.locator("#edit-zip");
const choices = (page) => page.locator("#zip-choices button");

test("a name in several states asks which, nearest to skiing first", async ({ site, page }) => {
  await site.open();
  await site.answer({ pass: "epic-local", zip: "Frisco" });
  await expect(choices(page)).toHaveText(["Frisco, CO", "Frisco, NC", "Frisco, TX"]);
  await expect(choices(page).first()).toBeFocused();
  await page.keyboard.press("Enter");
  await site.ready();
  await expect(from(page)).toHaveText("From Frisco, CO");
  await expect(driveTile(page)).toContainText("from Frisco, CO, without traffic");
});

test("a town is kept for the next visit, and a ZIP code replaces it", async ({ site, page }) => {
  await site.visit({ zip: "80443", region: "colorado", storage: { "ski.town": "Frisco, CO" } });
  await expect(from(page)).toHaveText("From Frisco, CO");
  await from(page).click();
  await expect(page.locator("#zip")).toHaveValue("Frisco, CO");
  await site.answer({ zip: "80207" });
  await site.ready();
  await expect(from(page)).toHaveText("From 80207");
  await expect(driveTile(page)).toContainText("from 80207, without traffic");
});

test("a town has its own drive with every region showing", async ({ site, page }) => {
  await site.visit({ zip: "80443", region: "all", storage: { "ski.town": "Frisco, CO" } });
  await expect(driveTile(page)).toContainText("from Frisco, CO, without traffic");
});

test("a far town goes by its area", async ({ site, page }) => {
  await site.open();
  await site.answer({ zip: "Stowe, VT" });
  await site.ready();
  await expect(page.locator("#region")).toHaveValue("east");
  await expect(driveTile(page)).toContainText("from the Stowe, VT area, without traffic");
});

test("an address never leaves the browser, and isn't kept", async ({ site, page }) => {
  await site.open();
  await site.answer({ zip: "123 Granite Street, Frisco, CO" });
  await site.ready();
  await expect(from(page)).toHaveText("From Frisco, CO");
  expect([page.url(), ...site.requests].filter((url) => /granite|frisco/i.test(url))).toEqual([]);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/granite/i);
});

test("a place that can't be found is explained", async ({ site, page }) => {
  await site.open();
  for (const [text, message] of [["Nowhereville", "no US town"], ["1200 Broadway", "Add the town and state"], ["Springfield", "add the state"]]) {
    await site.answer({ zip: text });
    await expect(page.locator("#zip-error")).toContainText(message);
  }
});

test("without the town names, a ZIP code still works", async ({ site, page }) => {
  await site.open({ files: { towns: null } });
  await site.answer({ zip: "Frisco" });
  await expect(page.locator("#zip-error")).toContainText("couldn't be loaded");
  await site.answer({ zip: "80207" });
  await site.ready();
});
