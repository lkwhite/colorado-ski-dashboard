// ZIP codes near, far, mistyped and missing.
const { test, expect } = require("./fixtures");

const driveTile = (page) => page.locator(".detail-tiles .tile", { hasText: "Drive and roads" });

for (const [zip, region, says] of [
  ["80207", "colorado", "from 80207, without traffic"],
  ["82001", "rockies", "from the 820 ZIP area, without traffic"],
  ["10001", null, "from the 100 ZIP area, without traffic"],
  ["02134", null, "from the 021 ZIP area, without traffic"],
  ["", "colorado", "Add your ZIP code"],
]) {
  test(`${zip || "no ZIP code"} opens the nearest region and explains the drive`, async ({ site, page }) => {
    await site.open();
    await site.answer({ zip });
    await site.ready();
    if (region) await expect(page.locator("#region")).toHaveValue(region);
    else await expect(page.locator("#region")).not.toHaveValue("colorado");
    await expect(driveTile(page)).toContainText(says);
  });
}

test("a neighboring state's ZIP code has its own drive to Colorado", async ({ site, page }) => {
  await site.visit({ zip: "82001", region: "colorado" });
  await expect(driveTile(page)).toContainText("from 82001, without traffic");
});

test("a far ZIP code still gets Colorado, with a reason for no drive time", async ({ site, page }) => {
  await site.visit({ zip: "10001", region: "colorado" });
  await expect(driveTile(page)).toContainText("more than 16 hours' drive from 10001");
});

for (const [zip, message] of [["8020", "Enter a five-digit ZIP code"], ["abcde", "Enter a five-digit ZIP code"], ["00000", "There's no ZIP code like 00000"]]) {
  test(`"${zip}" is explained, and the visitor can still get in`, async ({ site, page }) => {
    await site.open();
    await site.answer({ zip });
    await expect(page.locator("#zip-error")).toContainText(message);
    await expect(page.locator("#zip")).toBeFocused();
    await site.answer({ zip: "" });
    await site.ready();
  });
}

test("a lost drive file is explained", async ({ site, page }) => {
  await site.visit({ zip: "10001", region: "colorado", files: { "far-colorado": null } });
  await expect(driveTile(page)).toContainText("Drive times couldn't be loaded");
});

test("the ZIP code never leaves the browser", async ({ site, page }) => {
  await site.open();
  await site.answer({ pass: "epic", zip: "80207" });
  await site.ready();
  for (const region of ["rockies", "east", "colorado"]) {
    if (await page.locator(`#region option[value="${region}"]`).count()) await page.locator("#region").selectOption(region);
    await site.ready();
  }
  expect(site.requests.length).toBeGreaterThan(10);
  expect(site.requests.filter((url) => url.includes("80207"))).toEqual([]);
  expect(page.url()).not.toContain("80207");
});
