"use strict";

// Loads everything the page shows. Forecasts come straight from Open-Meteo;
// the rest are files in data/ that the publish workflow writes.
const Data = (() => {
  const FORECAST = "https://api.open-meteo.com/v1/forecast";
  const KEEP = 60 * 60 * 1000; // Reuse a forecast for an hour, which spares the free service.
  const CACHE = "ski.forecast";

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
      timezone: "America/Denver", forecast_days: 7, ...fields,
    });
    return [await json(`${FORECAST}?${params}`)].flat(); // One point comes back bare.
  }

  // The hourly forecast in three-hour blocks: total snow and highest wind.
  function blocks({ hourly, hourly_units: sent }, date) {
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

  async function forecast(resorts) {
    try {
      const saved = JSON.parse(localStorage.getItem(CACHE));
      if (Date.now() - saved.at < KEEP && resorts.every((r) => saved.areas[r.name])) return saved.areas;
    } catch { /* Nothing usable is saved. */ }
    const at = (feet) => (r) => ({ lat: r.lat, lon: r.lon, feet: feet(r) });
    const levels = { daily: "temperature_2m_max,temperature_2m_min", hourly: "temperature_2m" };
    const [middle, base, top] = await Promise.all([
      ask(resorts.map(at((r) => (r.base_ft + r.top_ft) / 2)), {
        daily: "weather_code,snowfall_sum,temperature_2m_max,temperature_2m_min,wind_speed_10m_max,wind_gusts_10m_max,sunrise,sunset",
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
      localStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), areas }));
    } catch { /* It is fetched again next time. */ }
    return areas;
  }

  // Waits for every source, so one that fails leaves the others intact.
  async function load() {
    const { season, passes, resorts } = await file("resorts");
    const sources = {
      "The forecast": forecast(resorts), "Drive times": file("drives"), "Snow station readings": file("snow"),
      "Resort reports": file("reports"), "Slope directions": file("slopes"),
    };
    const answers = await Promise.allSettled(Object.values(sources));
    const [weather, drives, snow, reports, slopes] = answers.map((a) => (a.status === "fulfilled" ? a.value : null));
    const errors = Object.keys(sources).filter((_, i) => answers[i].status === "rejected").map((name) => `${name} couldn't be loaded.`);
    const areas = resorts.map((resort) => {
      const history = snow?.stations[resort.station?.id]?.map(([date, depth]) => ({ date, inches: depth }));
      return {
        ...resort, ...weather?.[resort.name], report: reports?.areas[resort.name] ?? null, exposure: slopes?.areas[resort.name] ?? null,
        snow_depth: history?.length ? { ...history.at(-1), history } : null,
        families: [...new Set(passes.filter((p) => p.areas[resort.name]).map((p) => p.family))],
      };
    });
    return { season, passes, areas, drives, errors };
  }

  return { load, file };
})();
