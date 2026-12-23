// Opens the built page in a browser with stand-in data, and fails any test in
// which a script broke or the page printed something like "undefined".
const { test: base, expect } = require("playwright/test");
const fs = require("fs");
const path = require("path");

const DATA = path.join(__dirname, "../../site/data");
const read = (name) => JSON.parse(fs.readFileSync(path.join(DATA, `${name}.json`), "utf8"));

const regions = read("regions").map((region) => ({
  ...region,
  resorts: read(region.resorts).resorts.filter((r) => !region.states || region.states.includes(r.state)),
}));
const resorts = regions.flatMap((r) => r.resorts);
const colorado = regions[0].resorts;
const files = [...new Set(regions.map((r) => r.resorts && read("regions").find((x) => x.id === r.id).resorts))].map(read);
// Pass id -> its name, family and the mountains it covers.
const passes = {};
for (const file of files) {
  for (const pass of file.passes) {
    passes[pass.id] ??= { id: pass.id, family: pass.family, name: pass.name, areas: {} };
    Object.assign(passes[pass.id].areas, pass.areas);
  }
}

// Late morning in Colorado on an ordinary December Wednesday.
const NOW = "2026-12-23T18:00:00Z";

const dayAfter = (date, n) => new Date(Date.parse(date) + n * 864e5).toISOString().slice(0, 10);
const localDate = (now, timeZone) => new Date(now).toLocaleDateString("en-CA", { timeZone });

// Shaped like Open-Meteo's answer. Every number can be worked out from the
// mountain's place in the list, so tests know what the page should show.
function forecast(url, now) {
  const params = new URL(url).searchParams;
  const list = (name) => params.get(name).split(",");
  const [lats, lons, heights] = ["latitude", "longitude", "elevation"].map(list);
  return lats.map((lat, i) => {
    const resort = resorts.find((r) => String(r.lat) === lat && String(r.lon) === lons[i]);
    const today = localDate(now, resort.timezone ?? "America/Denver");
    const time = Array.from({ length: Number(params.get("forecast_days")) }, (_, n) => dayAfter(today, n));
    const hours = time.flatMap((date) => Array.from({ length: 24 }, (_, hour) => `${date}T${String(hour).padStart(2, "0")}:00`));
    const cooler = Math.round(Number(heights[i]) / 200); // Higher is colder.
    return {
      daily_units: { snowfall_sum: "inch" }, hourly_units: { snowfall: "inch" },
      daily: {
        time, weather_code: time.map((_, n) => [73, 0, 3, 45, 61, 85, 2][n % 7]), snowfall_sum: time.map((_, n) => n % 7),
        temperature_2m_max: time.map(() => 50 - cooler), temperature_2m_min: time.map(() => 32 - cooler),
        wind_speed_10m_max: time.map(() => 12), wind_gusts_10m_max: time.map(() => 30),
        sunrise: time.map((d) => `${d}T07:15`), sunset: time.map((d) => `${d}T16:40`),
      },
      hourly: { time: hours, snowfall: hours.map(() => 0.1), wind_speed_10m: hours.map(() => 9), temperature_2m: hours.map(() => 40 - cooler) },
    };
  });
}

// The files that the publish workflow fetches, which aren't in the repository.
function fetched(now) {
  const today = localDate(now, "America/Denver");
  const stations = Object.fromEntries(resorts.filter((r) => r.station).map((r) => [r.station.id, [[dayAfter(today, -2), 20], [dayAfter(today, -1), 24]]]));
  const near = (list) => list.map((_, i) => [60 + i, 50 + i]);
  const places = read("places");
  return {
    snow: { fetched: now, stations },
    reports: { areas: Object.fromEntries(resorts.filter((r) => r.report_key).map((r) => [r.name,
      { date: today, base_in: 40, last_24h_in: 5, last_7d_in: 14, season_in: 90,
        ...(r.report_key !== "eldora" && { trails_open: 30, trails: 120, lifts_open: 6, lifts: 12, open_runs: { green: 5, blue: 12, black: 11, other: 2 } }) }])) },
    drives: { resorts: colorado.map((r) => r.name), zips: { 80207: [39.76, -104.92, near(colorado)] },
      towns: { "Frisco, CO": [39.574, -106.098, colorado.map((_, i) => [12 + i, 7 + i])] } },
    neighbors: { resorts: colorado.map((r) => r.name), zips: { 82001: [41.14, -104.82, near(colorado)] } },
    ...Object.fromEntries(regions.map((region) => [`far-${region.id}`, {
      resorts: region.resorts.map((r) => r.name),
      areas: Object.fromEntries(Object.entries(places).filter(([, place]) => place[2] === region.id)
        .map(([code]) => [code, region.resorts.map((_, i) => [120 + 10 * i, 100 + 5 * i])])),
    }])),
  };
}

const BROKEN = /undefined|\bNaN\b|\bnull\b|\[object |Infinity|Invalid Date/;

const test = base.extend({
  // site.open({ ... }) opens the page. site.requests has every address it asked for.
  site: async ({ page }, use) => {
    const errors = [];
    const requests = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => requests.push(request.url()));

    const site = {
      page, errors, requests,

      // now: the clock, which stands still. files: replacements for data files, as
      // an object, a function of the usual one, or a string sent as it is, and null for
      // one that's missing. weather: "down", "slow", or a function of the usual answer.
      // storage: what the browser kept from an earlier visit. { raw: "..." } is kept as it is.
      async open({ url = "", now = NOW, files: changed = {}, weather, storage } = {}) {
        await page.clock.setFixedTime(new Date(now));
        const standIns = fetched(now);
        await page.route("**/data/*.json*", (route) => serve(route));
        await page.route("**/data/regions/*.json*", (route) => serve(route));
        async function serve(route) {
          const name = decodeURIComponent(new URL(route.request().url()).pathname).match(/\/data\/(.+)\.json$/)[1];
          let body = standIns[name] ?? read(name);
          if (name in changed) body = typeof changed[name] === "function" ? changed[name](structuredClone(body)) : changed[name];
          if (body === null) return route.fulfill({ status: 404, body: "Not found" });
          return route.fulfill({ contentType: "application/json", body: typeof body === "string" ? body : JSON.stringify(body) });
        }
        await page.route("https://api.open-meteo.com/**", async (route) => {
          if (weather === "down") return route.fulfill({ status: 429, json: { error: true, reason: "Too many requests" } });
          if (weather === "slow") return undefined; // Never answered.
          const answer = forecast(route.request().url(), now);
          return route.fulfill({ json: weather ? weather(answer) : answer });
        });
        if (storage) {
          await page.addInitScript((kept) => {
            if (sessionStorage.getItem("seeded")) return;
            sessionStorage.setItem("seeded", "yes");
            for (const [key, value] of Object.entries(kept)) localStorage.setItem(key, value?.raw ?? JSON.stringify(value));
          }, storage);
        }
        await page.goto(`/${url}`);
        await expect(page.locator("#setup:visible, #ski:visible, #ski-status:visible, #pass-history:visible, #pass-plan:visible, #pass-status:visible").first()).toBeVisible();
      },

      // Answers the opening questions.
      async answer({ pass = [], zip = "" } = {}) {
        for (const id of [pass].flat()) await page.locator(`#pass-choices input[value="${id}"]`).check({ force: true });
        await page.locator("#zip").fill(zip);
        await page.locator(".main-action").click();
      },

      // Opens the dashboard with no questions, as for a returning visitor.
      async visit({ pass = [], zip = null, region = null, storage = {}, ...rest } = {}) {
        await site.open({ ...rest, storage: { "ski.passes": [pass].flat(), "ski.zip": zip, ...(region && { "ski.region": region }), ...storage } });
        await site.ready();
      },

      async ready() {
        await expect(page.locator("#ski-tiles .selected h2")).toBeVisible();
        await expect(page.locator("#ski-status")).not.toContainText("Loading");
      },

      tab: (name) => page.locator(`[data-tab="${name}"]`).click(),
      // The units, photos and tile choices may be inside a menu.
      async settings() {
        const menu = page.locator("#settings");
        if (await menu.count() && !await menu.evaluate((node) => node.open)) await menu.locator("summary").click();
      },
      async setting(selector) {
        await site.settings();
        await page.locator(selector).click();
      },

      tiles: () => page.locator(".small .name").allTextContents(),
      rows: () => page.locator("#ski-table tbody th").evaluateAll((cells) => cells.map((c) => c.firstChild.textContent)),
      stakes: () => page.locator('[data-key^="map-"]').evaluateAll((nodes) => nodes.map((n) => n.dataset.key.slice(4))),
      selected: () => page.locator("#ski-tiles .selected h2").textContent(),

      // Text on the page that a visitor or a screen reader would get by mistake.
      async expectNoBrokenText(where) {
        const text = await page.evaluate(() => {
          const labels = [...document.querySelectorAll("[aria-label], [title], [alt]")].flatMap((n) => ["aria-label", "title", "alt"].map((a) => n.getAttribute(a) ?? ""));
          return [document.body.innerText, ...labels].join("\n");
        });
        expect(text.split("\n").filter((line) => BROKEN.test(line)), where).toEqual([]);
      },
    };
    await use(site);
    expect(errors, "script errors").toEqual([]);
  },
});

module.exports = { test, expect, regions, resorts, colorado, passes, NOW, read };
