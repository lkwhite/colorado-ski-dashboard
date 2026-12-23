// Visitors with something saved from before, and shared links.
const { test, expect } = require("./fixtures");

test("the page and its scripts come as one file, so versions can't mix", async ({ site }) => {
  await site.visit();
  const own = site.requests.filter((url) => url.startsWith("http://localhost")).map((url) => new URL(url));
  expect(own.filter((url) => /\.(js|css)$/.test(url.pathname)).map(String)).toEqual([]);
  expect(own.filter((url) => url.pathname.endsWith(".json") && url.search !== "?v=test").map(String)).toEqual([]);
});

const OLD = {
  "a pass that no longer exists": { "ski.passes": ["epic-day", "gone"], "ski.region": "colorado" },
  "a region that no longer exists": { "ski.passes": [], "ski.region": "atlantis" },
  "a favorite that no longer exists": { "ski.passes": [], "ski.first": "Gone Mountain" },
  "a ZIP code that no longer exists": { "ski.passes": [], "ski.zip": "00000" },
  "a view that was removed": { "ski.passes": [], "ski.tab": "week" },
  "tile choices that were removed": { "ski.passes": [], "ski.facts": ["freezing", "snow"] },
  "values that aren't JSON": { "ski.passes": { raw: "[" }, "ski.zip": { raw: "80207x" }, "ski.region": { raw: "{" }, units: { raw: "nope" }, "ski.facts": { raw: "" } },
  "a forecast from an earlier version": { "ski.passes": [], "ski.forecast.colorado": { at: Date.parse("2026-12-23T17:50:00Z"), areas: { Vail: { days: [] } } } },
  "a forecast that isn't one": { "ski.passes": [], "ski.forecast.colorado": { raw: "[1,2" } },
};
for (const [what, storage] of Object.entries(OLD)) {
  test(`a browser that kept ${what} still opens the page`, async ({ site, page }) => {
    await site.open({ storage });
    if (await page.locator("#setup").isVisible()) await site.answer({});
    await site.ready();
    await expect(page.locator(".forecast .bar")).not.toHaveCount(0);
    await site.expectNoBrokenText(what);
  });
}

test("a browser that refuses storage still works", async ({ site, page }) => {
  await page.addInitScript(() => {
    for (const method of ["getItem", "setItem"]) Storage.prototype[method] = () => { throw new DOMException("The operation is insecure.", "SecurityError"); };
  });
  await site.open();
  await site.answer({ pass: "ikon", zip: "80207" });
  await site.ready();
});

test("answers are kept for the next visit", async ({ site, page }) => {
  await site.open();
  await site.answer({ pass: "ikon", zip: "80207" });
  await site.ready();
  await page.goto("/");
  await site.ready();
  await expect(page.locator("#edit-pass")).toHaveText("Pass: Ikon");
  await expect(page.locator("#edit-zip")).toHaveText("From 80207");
});

test("a shared link shows its pass and mountain without changing the visitor's own", async ({ site, page }) => {
  await site.open({ url: "?pass=ikon&mountain=Eldora", storage: { "ski.passes": ["epic"] } });
  await site.ready();
  expect(await site.selected()).toBe("Eldora");
  await expect(page.locator("#edit-pass")).toHaveText("Pass: Ikon");
  expect(await page.evaluate(() => localStorage.getItem("ski.passes"))).toBe('["epic"]');
});

test("a shared link to a mountain that isn't on its pass shows it", async ({ site }) => {
  await site.open({ url: "?pass=epic&mountain=Eldora" });
  await site.ready();
  expect(await site.selected()).toBe("Eldora");
});

test("a shared link to another region opens there", async ({ site, page }) => {
  await site.open({ url: "?mountain=Whistler%20Blackcomb" });
  await site.ready();
  expect(await site.selected()).toBe("Whistler Blackcomb");
  await expect(page.locator("#region")).toHaveValue("canada");
});

for (const url of ["?mountain=Vial", "?pass=nope", "?pass=&mountain=", "?pass=epic,epic,%3Cb%3E"]) {
  test(`a misspelled link (${url}) still opens the page`, async ({ site }) => {
    await site.open({ url });
    await site.ready();
  });
}
