// Opening day, last day and the summer in between, each with the clock set to that day.
const { test, expect, regions, colorado, read } = require("./fixtures");

const plans = read("season-days");
const noon = (date) => `${date}T18:00:00Z`; // Late morning in Colorado.
const dayAfter = (date, n) => new Date(Date.parse(date) + n * 864e5).toISOString().slice(0, 10);
const [summer, summerEnds] = plans.off_season;
const noReports = { areas: {} };
const plan = (name, days) => (file) => ({ ...file, areas: { ...file.areas, [name]: { ...file.areas[name], url: "https://example.com/", note: null, may_open_later: false, ...days } } });
const tile = (page, name) => page.locator(`[data-key="tile-${name}"]`);

// Buttermilk stands in for any mountain with a planned last day.
const NAME = "Buttermilk";
const LAST = "2027-04-04";
const withLastDay = plan(NAME, { first: null, last: LAST });

test("the planned last day appears in spring, not before", async ({ site, page }) => {
  for (const [date, count] of [[dayAfter(plans.last_shown_from, -1), 0], [plans.last_shown_from, 1]]) {
    await site.visit({ now: noon(date), files: { "season-days": withLastDay } });
    await tile(page, NAME).click();
    await expect(page.getByText("Planned last day: Apr 4"), date).toHaveCount(count);
  }
});

test("a mountain is open through its last day and closed the day after", async ({ site, page }) => {
  for (const [date, closed] of [[LAST, false], [dayAfter(LAST, 1), true]]) {
    await site.visit({ now: noon(date), files: { "season-days": withLastDay, reports: noReports } });
    await expect(tile(page, NAME).getByText("Closed for the season"), date).toHaveCount(closed ? 1 : 0);
    await expect(tile(page, "Vail").getByText("Closed for the season"), date).toHaveCount(0);
  }
  await tile(page, NAME).click();
  await expect(page.locator("#ski-tiles .selected")).toContainText("The planned last day was Apr 4");
  await site.expectNoBrokenText(NAME);
});

test("the last day ends at midnight at the mountain", async ({ site, page }) => {
  await site.visit({ now: "2027-04-05T05:30:00Z", files: { "season-days": withLastDay, reports: noReports } }); // 11:30 PM on April 4.
  await expect(tile(page, NAME).getByText("Closed for the season")).toHaveCount(0);
});

test("a mountain that reports open lifts after its last day is open", async ({ site, page }) => {
  await site.visit({ now: noon(dayAfter(LAST, 5)), files: { "season-days": withLastDay } });
  await expect(tile(page, NAME).getByText("Closed for the season")).toHaveCount(0);
});

test("a mountain that may add days isn't called closed until summer", async ({ site, page }) => {
  const files = { "season-days": plan(NAME, { first: null, last: LAST, may_open_later: true }), reports: noReports };
  await site.visit({ now: noon(dayAfter(LAST, 5)), files });
  await expect(tile(page, NAME).getByText("Closed for the season")).toHaveCount(0);
});

test("before its opening day, a mountain says when it opens", async ({ site, page }) => {
  const files = { "season-days": plan(NAME, { first: "2026-12-26", last: LAST }), reports: noReports };
  await site.visit({ now: noon("2026-12-25"), files });
  await expect(tile(page, NAME)).toContainText("Opens Dec 26");
  await site.visit({ now: noon("2026-12-26"), files });
  await expect(tile(page, NAME)).not.toContainText("Opens");
});

test("the summer page comes and goes on the right days", async ({ site, page }) => {
  for (const [date, off] of [[dayAfter(summer, -1), false], [summer, true], [summerEnds, true], [dayAfter(summerEnds, 1), false]]) {
    await site.visit({ now: noon(date), files: { reports: noReports } });
    await expect(page.locator(".openings"), date).toHaveCount(off ? 1 : 0);
    await expect(page.locator("#ski-tabs"), date).toBeVisible({ visible: !off });
  }
});

for (const region of regions) {
  test(`${region.name}: every mountain opens in July`, async ({ site, page }) => {
    await site.visit({ region: region.id, now: noon("2027-07-10"), files: { reports: noReports } });
    const rows = page.locator(".opening-list button");
    await expect(rows).toHaveCount(region.resorts.length);
    for (const { name } of region.resorts) {
      await tile(page, name).click();
      await expect(page.locator("#ski-tiles .selected h2")).toHaveText(name);
      await site.expectNoBrokenText(name);
    }
  });
}

test("opening days are listed soonest first, and unknown ones last", async ({ site, page }) => {
  const files = { reports: noReports, "season-days": (file) => plan("Vail", { first: "2027-11-12", last: null })(plan("Keystone", { first: "2027-10-23", last: null })(file)) };
  await site.visit({ now: noon("2027-09-15"), files });
  const names = await page.locator(".opening-list .name").allTextContents();
  expect(names.slice(0, 2)).toEqual(["Keystone", "Vail"]);
  expect(names).toHaveLength(colorado.length);
  await expect(tile(page, "Keystone")).toContainText("Oct 23");
  await expect(tile(page, "Aspen Mountain")).toContainText("Not announced");
});

test("one mountain still open in summer keeps the normal page, with it selected", async ({ site, page }) => {
  const now = noon("2027-06-05");
  const files = { reports: ({ areas }) => ({ areas: { "Arapahoe Basin": areas["Arapahoe Basin"] } }) };
  await site.visit({ now, files });
  await expect(page.locator(".openings")).toHaveCount(0);
  expect(await site.selected()).toBe("Arapahoe Basin");
  await expect(tile(page, "Vail")).toContainText("Closed for the season");
});

test("a saved table view comes back after the summer", async ({ site, page }) => {
  await site.visit({ now: noon("2027-07-10"), files: { reports: noReports }, storage: { "ski.tab": "tableview" } });
  await expect(page.locator(".openings")).toBeVisible();
  await site.open({ now: noon("2027-12-10") });
  await expect(page.locator("#ski-table")).toBeVisible();
});

test("next winter, last season's days are gone", async ({ site, page }) => {
  await site.visit({ now: noon("2027-12-10"), files: { reports: noReports } });
  for (const name of Object.keys(plans.areas).filter((n) => colorado.some((r) => r.name === n))) {
    await tile(page, name).click();
    await expect(page.locator("#ski-tiles"), name).not.toContainText(/Planned last day|Closed for the season/);
  }
});

test("without the file of days, nothing is called closed", async ({ site, page }) => {
  await site.visit({ now: noon("2027-07-10"), files: { "season-days": null, reports: noReports } });
  await expect(page.locator(".openings")).toHaveCount(0);
  await expect(page.locator("#ski-status")).toContainText("Opening and last days couldn't be loaded.");
});
