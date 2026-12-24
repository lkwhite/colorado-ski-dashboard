// "Today" is the mountain's own day, wherever the visitor is.
const { test, expect, regions } = require("./fixtures");

const firstDay = (page) => page.locator('.forecast [data-key^="day-"]').first();

for (const timezoneId of ["America/New_York", "Australia/Sydney", "America/Denver"]) {
  test.describe(`a browser set to ${timezoneId}`, () => {
    test.use({ timezoneId });

    for (const [when, now, date, blackout] of [
      ["late on the evening before a blackout", "2026-12-26T06:30:00Z", "Dec 25", false],
      ["on the first blackout day", "2026-12-26T18:00:00Z", "Dec 26", true],
      ["late on the last blackout day", "2027-01-01T06:30:00Z", "Dec 31", true],
      ["on New Year's Day", "2027-01-01T18:00:00Z", "Jan 1", false],
    ]) {
      test(when, async ({ site, page }) => {
        await site.visit({ pass: "epic-local", now });
        await page.locator('[data-key="tile-Vail"]').click();
        await expect(firstDay(page)).toContainText("Today");
        await expect(firstDay(page)).toContainText(date);
        await expect(page.locator('[data-key="tile-Vail"] .blackout')).toHaveCount(blackout ? 1 : 0);
        await expect(firstDay(page).locator(".blackout")).toHaveText(blackout ? "Blackout" : "");
      });
    }

    test("across the March clock change, no day is skipped or doubled", async ({ site, page }) => {
      await site.visit({ now: "2027-03-12T18:00:00Z" });
      const days = await page.locator('.forecast [data-key^="day-"] small').allTextContents();
      expect(days).toEqual(["Mar 12", "Mar 13", "Mar 14", "Mar 15", "Mar 16", "Mar 17", "Mar 18"]);
    });
  });
}

// Around midnight, two mountains in one region can be on different days.
for (const region of regions) {
  const zones = [...new Set(region.resorts.map((r) => r.timezone ?? "America/Denver"))];
  if (zones.length < 2) continue;
  test(`${region.name}: each mountain keeps its own day around midnight`, async ({ site, page }) => {
    // Half past midnight in the zone farthest east.
    const offset = (zone) => Number(new Date("2026-12-23T12:00Z").toLocaleString("en-US", { timeZone: zone, hour: "2-digit", hourCycle: "h23" }));
    const east = zones.reduce((a, b) => (offset(a) > offset(b) ? a : b));
    const now = new Date(Date.UTC(2026, 11, 23, 12 - offset(east), 30) + 864e5).toISOString();
    await site.visit({ region: region.id, now, storage: { "ski.facts": ["snow", "summit", "bottom"] } });
    for (const zone of zones) {
      const { name } = region.resorts.find((r) => (r.timezone ?? "America/Denver") === zone);
      await page.locator(`[data-key="tile-${name}"]`).click();
      const date = new Date(now).toLocaleDateString("en-US", { timeZone: zone, month: "short", day: "numeric" });
      await expect(firstDay(page), `${name} (${zone})`).toContainText("Today");
      await expect(firstDay(page), `${name} (${zone})`).toContainText(date);
      await expect(page.locator(".forecast"), name).not.toContainText("n/a");
      // The others are on their own day too, in the table and on their tiles.
      await expect(page.locator(".small", { hasText: "n/a / n/a" }), name).toHaveCount(0);
      await site.tab("tableview");
      await expect(page.locator("#ski-table tbody tr", { hasText: /n\/a \/ n\/a|n\/a mph/ }), name).toHaveCount(0);
      await site.tab("tiles");
    }
  });
}

test("weekend lift hours start on Saturday", async ({ site, page }) => {
  const { read } = require("./fixtures");
  const early = read("resorts").resorts.find((r) => r.lift_hours?.weekend_open);
  test.skip(!early, "No mountain opens earlier on weekends.");
  const clock = (t) => new Date(`2026-01-01T${t}Z`).toLocaleString("en-US", { timeZone: "UTC", hour: "numeric", minute: "2-digit" });
  await site.visit({ now: "2026-12-26T18:00:00Z" });
  await page.locator(`[data-key="tile-${early.name}"]`).click();
  await expect(page.locator(".detail-tiles .tile", { hasText: "Lift hours" })).toContainText(clock(early.lift_hours.weekend_open));
});

// Before the season, on a spring day and in summer, with whatever numbers there are.
for (const now of ["2026-10-15T18:00:00Z", "2027-04-20T18:00:00Z", "2027-07-04T18:00:00Z"]) {
  test(`every region opens on ${now.slice(0, 10)}, with and without reports`, async ({ site, page }) => {
    await site.visit({ now, pass: "epic-local", files: now.includes("04-20") ? {} : { reports: { areas: {} }, snow: { fetched: now, stations: {} } } });
    for (const { id, name } of regions) {
      await page.locator("#region").selectOption(id);
      await site.ready();
      await site.expectNoBrokenText(name);
      if (await page.locator(".openings").count()) continue; // The summer page has no table.
      await site.tab("tableview");
      await site.expectNoBrokenText(`${name}, table`);
      await site.tab("tiles");
    }
  });
}
