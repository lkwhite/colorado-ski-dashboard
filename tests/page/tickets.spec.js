// Ticket links and the rules for tickets bought through a friend.
const { test, expect, read, regions, passes } = require("./fixtures");

const tickets = read("tickets");
const block = (page) => page.locator("#ski-tiles .selected details");

async function openTickets(site, page, mountain, pass = []) {
  await site.open({ url: `?${pass.length ? `pass=${pass}&` : ""}mountain=${encodeURIComponent(mountain)}` });
  await site.ready();
  await block(page).locator("summary").click();
}

test("tickets stay closed until asked for, then link to the mountain's own page", async ({ site, page }) => {
  await site.visit();
  await page.locator('[data-key="tile-Vail"]').click();
  await expect(block(page)).not.toHaveAttribute("open", /.*/);
  await block(page).locator("summary").click();
  await expect(block(page).locator("a").first()).toHaveAttribute("href", tickets.mountains.Vail.url);
});

test("a mountain on the visitor's own pass has no buddy tickets", async ({ site, page }) => {
  await openTickets(site, page, "Copper Mountain", "ikon");
  await expect(block(page).locator("summary")).toHaveText("Tickets");
  for (const { name } of tickets.buddy) await expect(block(page)).not.toContainText(name);
});

// One mountain for each kind of exception, and one with none.
for (const buddy of tickets.buddy) {
  const covered = regions.flatMap((r) => r.resorts).map((r) => r.name).filter((n) => Object.values(passes).some((p) => p.family === buddy.family && p.areas[n]));
  const plain = covered.find((n) => !buddy.exceptions[n]);
  const kinds = Object.entries(buddy.exceptions).filter(([name], i, all) => all.findIndex(([, k]) => String(k) === String(buddy.exceptions[name])) === i);
  for (const [mountain, limits] of [...(plain ? [[plain, []]] : []), ...kinds]) {
    test(`${buddy.name} at ${mountain} (${[limits].flat().join(", ") || "usual rules"})`, async ({ site, page }) => {
      await openTickets(site, page, mountain);
      const says = { none: `not accepted at ${mountain}`, full: "needs the full Ikon Pass", window: "at the ticket window", unlisted: `leaves out ${mountain}` };
      await expect(block(page)).toContainText(buddy.name);
      await expect(block(page).locator(`a[href="${buddy.url}"]`).first()).toBeVisible();
      for (const limit of [limits].flat()) await expect(block(page)).toContainText(says[limit]);
      await site.expectNoBrokenText(mountain);
    });
  }
}

test("part-day tickets show where the mountain sells them", async ({ site, page }) => {
  const found = Object.entries(tickets.mountains).find(([, t]) => t.part_day);
  await openTickets(site, page, found[0]);
  await expect(block(page)).toContainText(`Part-day tickets: ${found[1].part_day}`);
});
