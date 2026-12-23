"use strict";

// Loads everything the page shows. Forecasts come straight from Open-Meteo;
// the rest are files in data/ that the publish workflow writes.
const Data = (() => {
  const FORECAST = "https://api.open-meteo.com/v1/forecast";
  const DAYS = 14; // The forecast service has up to 16, but counts more than 14 as extra requests.
  const KEEP = 60 * 60 * 1000; // Reuse a forecast for an hour, which spares the free service.
  const CACHE = "ski.forecast"; // Followed by the region.
  const DAILY = "weather_code,snowfall_sum,temperature_2m_max,temperature_2m_min,wind_speed_10m_max,wind_gusts_10m_max,sunrise,sunset";

  async function json(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    return response.json();
  }
  // The published page has a version, so that a browser's old copy of the data isn't reused after an update.
  const { version } = document.documentElement.dataset;
  const file = (name) => json(`data/${name}.json${version ? `?v=${version}` : ""}`);

  const inches = (value, unit) => (missing(value) ? null : Math.round((10 * value) / ({ cm: 2.54, mm: 25.4 }[unit] ?? 1)) / 10);

  async function ask(points, fields) {
    const params = new URLSearchParams({
      latitude: points.map((p) => p.lat).join(","), longitude: points.map((p) => p.lon).join(","),
      elevation: points.map((p) => Math.round(p.feet / 3.28084)).join(","),
      temperature_unit: "fahrenheit", wind_speed_unit: "mph", precipitation_unit: "inch",
      timezone: "auto", forecast_days: DAYS, ...fields,
    });
    return [await json(`${FORECAST}?${params}`)].flat(); // One point comes back bare.
  }

  // The hourly forecast in three-hour blocks: total snow and highest wind.
  function blocks({ hourly, hourly_units: sent }, date) {
    if (!hourly) return []; // An outlook has only whole days.
    const result = [];
    for (let i = 0; i < hourly.time.length; i += 3) {
      if (!hourly.time[i].startsWith(date)) continue;
      const some = (name) => hourly[name].slice(i, i + 3).filter((v) => !missing(v));
      const [snow, wind] = [some("snowfall"), some("wind_speed_10m")];
      result.push({
        time: hourly.time[i],
        snow_in: snow.length ? inches(snow.reduce((sum, v) => sum + v, 0), sent.snowfall) : null,
        wind_mph: wind.length ? Math.max(...wind) : null,
      });
    }
    return result;
  }

  const days = (place) => place.daily.time.map((date, i) => ({
    date, code: place.daily.weather_code[i],
    snow_in: inches(place.daily.snowfall_sum[i], place.daily_units.snowfall_sum),
    high_f: place.daily.temperature_2m_max[i], low_f: place.daily.temperature_2m_min[i],
    wind_mph: place.daily.wind_speed_10m_max[i], gust_mph: place.daily.wind_gusts_10m_max[i],
    sunrise: place.daily.sunrise[i], sunset: place.daily.sunset[i], hours: blocks(place, date),
  }));

  // High, low and every third hour, by date.
  const temperatures = ({ daily, hourly }) => Object.fromEntries(daily.time.map((date, i) => [date, {
    high_f: daily.temperature_2m_max[i], low_f: daily.temperature_2m_min[i],
    hours: Object.fromEntries(hourly.time.map((time, n) => [time, hourly.temperature_2m[n]]).filter(([time], n) => n % 3 === 0 && time.startsWith(date))),
  }]));

  const middleOf = (r) => ({ lat: r.lat, lon: r.lon, feet: (r.base_ft + r.top_ft) / 2 });

  // Whole days at mid-mountain, for any mountains, by name. It asks for a third as
  // much as forecast(), so that every region can show at once.
  async function outlook(resorts) {
    const cache = `${CACHE}.all`;
    let saved = {};
    try {
      saved = Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(cache)) ?? {}).filter(([, { at }]) => Date.now() - at < KEEP));
    } catch { /* Nothing usable is saved. */ }
    const wanted = resorts.filter((r) => !saved[r.name]);
    if (wanted.length) {
      const places = await ask(wanted.map(middleOf), { daily: DAILY });
      wanted.forEach((r, i) => { saved[r.name] = { at: Date.now(), days: days(places[i]) }; });
      try {
        localStorage.setItem(cache, JSON.stringify(saved));
      } catch { /* It is fetched again next time. */ }
    }
    return Object.fromEntries(resorts.map((r) => [r.name, { days: saved[r.name].days }]));
  }

  // The full forecast for one region's mountains, by name. Without a region, it isn't saved.
  async function forecast(region, resorts) {
    const cache = `${CACHE}.${region}`;
    try {
      const saved = JSON.parse(localStorage.getItem(cache));
      if (Date.now() - saved.at < KEEP && resorts.every((r) => saved.areas[r.name]?.days.length === DAYS)) return saved.areas;
    } catch { /* Nothing usable is saved. */ }
    const at = (feet) => (r) => ({ lat: r.lat, lon: r.lon, feet: feet(r) });
    const levels = { daily: "temperature_2m_max,temperature_2m_min", hourly: "temperature_2m" };
    const [middle, base, top] = await Promise.all([
      ask(resorts.map(middleOf), {
        daily: DAILY,
        hourly: "snowfall,wind_speed_10m",
      }),
      ask(resorts.map(at((r) => r.base_ft)), levels),
      ask(resorts.map(at((r) => r.top_ft)), levels),
    ]);
    const areas = Object.fromEntries(resorts.map((r, i) => {
      const [low, high] = [temperatures(base[i]), temperatures(top[i])];
      return [r.name, { days: days(middle[i]), temps: Object.fromEntries(Object.keys(low).map((d) => [d, { base: low[d], top: high[d] }])) }];
    }));
    try {
      if (region) localStorage.setItem(cache, JSON.stringify({ at: Date.now(), areas }));
    } catch { /* It is fetched again next time. */ }
    return areas;
  }

  // Every region's mountains, without their forecasts. Waits for every source,
  // so one that fails leaves the others intact.
  async function load() {
    const regions = await file("regions");
    const names = [...new Set(regions.flatMap((r) => [r.resorts, r.slopes]))];
    const loading = Object.fromEntries(names.map((name) => [name, file(name)]));
    for (const request of Object.values(loading)) request.catch(() => {}); // Each failure is handled where its file is used.
    const sources = { "Drive times": file("drives"), "Snow station readings": file("snow"), "Resort reports": file("reports"), "ZIP code areas": file("places"), "Ticket details": file("tickets"), "Opening and last days": file("season-days") };
    const answers = await Promise.allSettled(Object.values(sources));
    const [drives, snow, reports, places, tickets, seasonDays] = answers.map((a) => (a.status === "fulfilled" ? a.value : null));
    const errors = Object.keys(sources).filter((_, i) => answers[i].status === "rejected").map((name) => `${name} couldn't be loaded.`);

    const passes = [];
    const failed = [];
    const ready = await Promise.all(regions.map(async (region) => {
      let details;
      try {
        details = await loading[region.resorts];
      } catch (error) {
        if (region === regions[0]) throw error;
        failed.push(region.name);
        return null;
      }
      const slopes = await loading[region.slopes].catch(() => null);
      return { ...region, season: details.season, details, slopes };
    }));
    if (failed.length) errors.push(`${failed.join(" and ")} couldn't be loaded.`);
    const loaded = ready.filter(Boolean);
    // A pass's name is in the first file that has it. Every file adds its own mountains.
    for (const { details } of loaded) {
      for (const pass of details.passes) {
        const known = passes.find((p) => p.id === pass.id);
        if (known) Object.assign(known.areas, pass.areas);
        else passes.push({ ...pass, areas: { ...pass.areas } });
      }
    }
    for (const region of loaded) {
      region.areas = region.details.resorts.filter((r) => !region.states || region.states.includes(r.state)).map((resort) => {
        const history = snow?.stations[resort.station?.id]?.map(([date, depth]) => ({ date, inches: depth }));
        return {
          ...resort, region: region.id, abroad: Boolean(region.abroad), report: reports?.areas[resort.name] ?? null, exposure: region.slopes?.areas[resort.name] ?? null,
          tickets: tickets?.mountains[resort.name] ?? null,
          plan: seasonDays?.areas[resort.name] ?? null,
          snow_depth: history?.length ? { ...history.at(-1), history } : null,
          families: [...new Set(passes.filter((p) => p.areas[resort.name]).map((p) => p.family))],
        };
      });
    }
    return { season: loaded[0].season, passes, regions: loaded, drives, places, tickets, seasonDays, errors };
  }

  return { load, forecast, outlook, file };
})();
