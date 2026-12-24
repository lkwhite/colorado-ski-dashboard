"use strict";

// The data, the visitor's choices and the formatting that the two views
// share, and the tabs between them. Uses the helpers in core.js.
const Ski = (() => {
  const views = {}; // name -> function that redraws the view
  const state = {
    regions: [],
    everywhere: null, // A region made of all the others.
    region: null, // The one that is showing.
    asked: null, // What fill() has asked for since the region opened, and how it went.
    areas: [], // Its mountains.
    places: null, // Where each three-digit ZIP area is, and its nearest region.
    errors: [],
    passes: [],
    seasonDays: null, // When the opening and last days were checked, and the months between seasons.
    tickets: null, // The rules for tickets bought through a friend, and when they were checked.
    dates: [], // The forecast days, "2026-12-22" first.
    drives: null, // Minutes and miles from every ZIP code in Colorado.
    chosen: [], // Ids of the visitor's passes, such as "epic-local".
    zip: null,
    town: null, // "Frisco, CO", if the visitor gave a town or address.
    home: null, // Where that is, and the drives from there.
    showsOthers: false, // With a pass, whether the mountains it doesn't cover are shown too.
    selected: null, // Name of the mountain in the large tile.
  };

  // What the visitor's passes say about a mountain, or null if they don't cover it.
  const passFor = (area) => {
    const pass = state.passes.find((p) => state.chosen.includes(p.id) && p.areas[area.name]);
    return pass ? { name: pass.name, ...pass.areas[area.name] } : null;
  };
  // Mountains on the visitor's passes, or every one if they haven't chosen a pass
  // or if their passes cover nothing in this region.
  const covered = () => state.chosen.length > 0 && state.areas.some(passFor);
  const mine = () => (covered() ? state.areas.filter(passFor) : state.areas);
  const others = () => (covered() ? state.areas.filter((a) => !passFor(a)) : []);
  const showsOthers = () => state.showsOthers;
  const visible = () => (showsOthers() ? [...mine(), ...others()] : mine());

  const minesFirst = (a, b) => (state.chosen.length ? Boolean(b.pass) - Boolean(a.pass) : 0);

  // Sets the ZIP code, and the town if that's what the visitor gave. False if there is no such three-digit area.
  function setZip(zip, town = null) {
    if (zip && state.places && !state.places[zip.slice(0, 3)]) return false;
    state.zip = zip;
    state.town = town;
    return true;
  }

  const files = {}; // Drive files that have been asked for, by name.
  const driveFile = (name) => (files[name] ??= Data.file(name).catch(() => {
    files[name] = null; // Try again next time.
    return null;
  }));

  const start = () => state.town ?? state.zip;
  // What drives that go by three-digit area are measured from.
  const startArea = () => (state.town ? `the ${state.town} area` : `the ${state.zip.slice(0, 3)} ZIP area`);

  // Finds the drives from the ZIP code to one region's mountains. Colorado has them
  // for its own towns, because the middle of a ZIP code can be ten miles away, and
  // for each ZIP code there and in the states around it, which is a larger file
  // that is loaded only when needed. Everything else goes by three-digit area.
  async function drivesTo(region, zip, town, place) {
    if (region.id === "colorado") {
      const own = state.drives?.towns?.[town];
      if (own) return { point: own.slice(0, 2), drives: state.drives.resorts.map((name, i) => [name, own[2][i]]) };
      const inside = ([lat, lon]) => lat > 31 && lat < 46 && lon > -115 && lon < -94;
      const exact = state.drives?.zips[zip] ? state.drives : place && inside(place) ? await driveFile("neighbors") : null;
      const found = exact?.zips[zip];
      if (found) return { point: found.slice(0, 2), drives: exact.resorts.map((name, i) => [name, found[2][i]]) };
    }
    const far = await driveFile(`far-${region.id}`);
    return { about: true, failed: !far, drives: far?.resorts.map((name, i) => [name, far.areas[zip.slice(0, 3)]?.[i]]) ?? [] };
  }

  async function locate() {
    const { zip, town, region, places } = state;
    state.home = null;
    if (!zip) return;
    const place = places?.[zip.slice(0, 3)];
    const parts = await Promise.all((region.parts ?? [region]).map((part) => drivesTo(part, zip, town, place)));
    if (state.region !== region || state.zip !== zip || state.town !== town) return; // The visitor has moved on.
    const exact = parts.find((p) => p.point);
    state.home = { point: exact?.point ?? place?.slice(0, 2), about: !exact, failed: parts.every((p) => p.failed),
      drives: new Map(parts.flatMap(({ about, drives }) => drives.map(([name, drive]) => [name, drive && { minutes: drive[0], miles: drive[1], about }]))) };
  }

  const home = () => state.home;
  const driveTo = (area) => state.home?.drives.get(area.name) ?? null;
  const hasDrives = () => state.areas.some((a) => a.drive);

  // The region with the mountain nearest the ZIP code.
  const nearest = () => state.places?.[state.zip?.slice(0, 3)]?.[2] ?? "colorado";
  const regionOf = (name) => state.regions.find((r) => r.areas.some((a) => a.name === name))?.id;

  // "All" is every region at once.
  const findRegion = (id) => (id === "all" ? state.everywhere : state.regions.find((r) => r.id === id) ?? state.regions[0]);

  const status = (text) => { $("ski-status").textContent = [...state.errors, text].filter(Boolean).join(" "); };
  const FAILED = "The forecast couldn't be loaded.";

  // Shows a region. Its forecast loads the first time.
  async function openRegion(id) {
    const region = findRegion(id);
    state.region = region;
    state.areas = region.areas;
    state.asked = { mountains: new Set(), loading: 0, failed: false };
    status("Loading the forecast…");
    if (region.parts) {
      await locate();
      if (state.region !== region) return;
      status(null);
      draw(); // Which also asks for the forecasts it needs.
      return;
    }
    const forecast = region.areas.every((a) => a.temps) ? null : Data.forecast(region.id, region.areas).catch(() => "failed");
    await locate();
    if (state.region !== region) return; // The visitor has moved on.
    // A slow forecast doesn't hold up everything else.
    const wait = new Promise((done) => { setTimeout(done, 1500, "slow"); });
    if (await Promise.race([forecast, wait]) === "slow" && state.region === region) draw();
    const weather = await forecast;
    if (state.region !== region) return;
    if (weather && weather !== "failed") for (const area of region.areas) Object.assign(area, weather[area.name]);
    status(weather === "failed" && FAILED);
    draw();
  }

  // With every region showing, only the selected mountain gets its full forecast,
  // and only the mountains in view get their daily one, because the free service
  // limits how much a visitor can ask for in a minute.
  async function fill() {
    const { region, asked } = state;
    if (!region.parts) return;
    const levels = ["summit", "bottom"].some((fact) => recall("facts", []).includes(fact)); // Tiles that show more need more.
    const ask = async (areas, load) => {
      if (!areas.length) return;
      areas.forEach((a) => asked.mountains.add(a));
      status("Loading the forecast…");
      asked.loading += 1;
      const weather = await load(areas).catch(() => null);
      asked.loading -= 1;
      asked.failed ||= !weather;
      if (weather) for (const area of areas) if (!area.temps) Object.assign(area, weather[area.name]);
      if (state.region !== region || state.asked !== asked) return;
      status(asked.loading ? "Loading the forecast…" : asked.failed && FAILED);
      draw();
    };
    const full = visible().filter((a) => (levels || a.name === state.selected) && !a.temps && !asked.mountains.has(`${a.name} full`));
    full.forEach((a) => asked.mountains.add(`${a.name} full`));
    ask(visible().filter((a) => !full.includes(a) && !a.days && !asked.mountains.has(a)), Data.outlook);
    ask(full, (areas) => Data.forecast(null, areas));
  }

  // Shortest drive first. Without drives, by name.
  const byDrive = (a, b) => (a.drive?.minutes ?? 1e6) - (b.drive?.minutes ?? 1e6) || a.name.localeCompare(b.name);

  // The dates are the selected mountain's. Around midnight, one in another time zone is a day
  // ahead or behind, so "today" there is its own first day.
  const ownDate = (area, date) => area.days?.[state.dates.indexOf(date)]?.date ?? date;
  const dayOf = (area, date) => area.days?.find((d) => d.date === ownDate(area, date));

  const feet = (v) => (missing(v) ? "n/a" : `${v.toLocaleString("en-US")} ft`);
  const percent = (part, all) => `${Math.round((100 * part) / all)}%`;
  // Lift hours are "08:30"; clock() wants a date too. Some mountains open earlier on weekends.
  function liftHours(area, date) {
    if (!area.lift_hours) return null;
    const { open, close, weekend_open: early } = area.lift_hours;
    const weekend = date && ["Sat", "Sun"].includes(weekday(date));
    return [(weekend && early) || open, close].map((t) => clock(`2026-01-01T${t}`));
  }

  const today = () => state.dates[0] ?? new Date().toLocaleDateString("en-CA"); // "2026-12-22"
  // Whether a mountain is shut for the summer. Its own report comes first, because
  // resorts extend seasons. Then its planned days, then the months when nearly all are shut.
  function closed({ plan, report }) {
    if (!state.seasonDays) return false;
    const now = today();
    const yesterday = new Date(Date.parse(now) - 864e5).toISOString().slice(0, 10);
    if (report?.date >= yesterday && (report.trails_open || report.lifts_open)) return false;
    const [start, end] = state.seasonDays.off_season;
    if (plan?.first > now) return true;
    if (now > end || plan?.first > start) return false; // Next winter has begun.
    return now >= start || Boolean(plan?.last < now && !plan.may_open_later);
  }
  // The planned last day is kept off the page until spring, when it starts to matter.
  const lastDay = (area) => (area.plan && today() >= state.seasonDays.last_shown_from && today() <= state.seasonDays.off_season[1] ? area.plan.last : null);
  const firstDay = (area) => (area.plan?.first > today() ? area.plan.first : null);
  // Nothing that's showing is open, so the page has no snow or lifts to compare.
  const offSeason = () => visible().every(closed);

  const weekday = (date) => wallClock(date, { weekday: "short" });
  const shortDate = (date) => wallClock(date, { month: "short", day: "numeric" });
  function duration({ minutes, about }) {
    const hours = Math.floor(minutes / 60);
    return [about && "about", hours && `${hours} h`, minutes % 60 && `${minutes % 60} min`].filter(Boolean).join(" ") || "a few minutes";
  }

  function snowOver(area, dates) {
    const amounts = dates.map((date) => dayOf(area, date)?.snow_in).filter((v) => !missing(v));
    return amounts.length ? amounts.reduce((sum, v) => sum + v, 0) : null;
  }

  function blackedOut(area, date) {
    const own = ownDate(area, date);
    return Boolean(area.pass?.blackouts.some(([from, to]) => from <= own && own <= to));
  }

  function upcomingBlackouts(area) {
    return (area.pass?.blackouts ?? []).filter(([, to]) => to >= (state.dates[0] ?? "")).map(([from, to]) => {
      if (from === to) return shortDate(from);
      const end = from.slice(0, 7) === to.slice(0, 7) ? wallClock(to, { day: "numeric" }) : shortDate(to);
      return `${shortDate(from)}\u2060–\u2060${end}`;
    });
  }
  function blackoutText(area) {
    const ranges = upcomingBlackouts(area);
    if (ranges.length) return `Blackout: ${ranges.join(", ")}`;
    return area.pass?.blackouts.length ? "No more blackout dates" : "No blackout dates";
  }
  const families = (area) => (area.families.length ? area.families.join(", ") : "Not on Epic or Ikon");
  // "Epic Local Pass: Unlimited. No blackout dates." or which passes have it.
  const passText = (area) => (area.pass ? `${area.pass.name}: ${area.pass.access}. ${blackoutText(area)}.`
    : area.families.length ? `On the ${area.families.join(" and ")} pass.` : "Not on the Epic or Ikon pass.");

  // "North 40%, east 20%", largest share first.
  function facing(area) {
    if (!area.exposure) return null;
    const text = Object.entries(area.exposure).filter(([, share]) => share).sort((a, b) => b[1] - a[1])
      .map(([way, share]) => `${way} ${share}%`).join(", ");
    return text[0].toUpperCase() + text.slice(1);
  }

  const CLOUD = "M7 14a4 4 0 0 1 0-8a5.5 5.5 0 0 1 10.5 1.2A3.5 3.5 0 0 1 17 14z";
  const ICONS = {
    sun: "M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2",
    part: "M8 4v1.5M3.5 8.5H5M4.8 5.3l1 1M11.2 5.3l-1 1M5.6 10a3 3 0 0 1 5-2.6M9 19a3.5 3.5 0 0 1 0-7a5 5 0 0 1 9.5 1.2A3 3 0 0 1 18 19z",
    cloud: "M7 18a4 4 0 0 1 0-8a5.5 5.5 0 0 1 10.5 1.2A3.5 3.5 0 0 1 17 18z",
    snow: `${CLOUD}M8 18v.01M12 17.5v.01M16 18v.01M10 21.5v.01M14 21.5v.01`,
    rain: `${CLOUD}M9 17l-1.2 4M13 17l-1.2 4M17 17l-1.2 4`,
  };
  function icon(code) {
    const name = missing(code) ? null : code <= 1 ? "sun" : code === 2 ? "part" : code <= 48 ? "cloud"
      : (code >= 71 && code <= 77) || code === 85 || code === 86 ? "snow" : "rain";
    return h("svg", { viewBox: "0 0 24 24", class: "icon", role: "img", "aria-label": sky(code) },
      name && h("path", { d: ICONS[name] }));
  }

  // The link carries the passes and the mountain, never the starting point.
  function updateLink() {
    const params = new URLSearchParams();
    if (state.chosen.length) params.set("pass", state.chosen.join(","));
    if (state.selected) params.set("mountain", state.selected);
    const query = params.toString().replaceAll("%2C", ",");
    history.replaceState(null, "", query ? `?${query}` : location.pathname);
  }

  function drawHeader() {
    const names = state.passes.filter((p) => state.chosen.includes(p.id)).map((p) => p.name.replace(" Pass", ""));
    $("edit-pass").textContent = names.length ? `Pass: ${names.join(" + ")}` : "Add ski pass";
    $("edit-zip").textContent = state.zip ? `From ${start()}` : "Add location";
    // Each region says how many of the visitor's mountains it has.
    $("region").replaceChildren(...[state.everywhere, ...state.regions].map((r) => {
      const count = state.chosen.length ? r.areas.filter(passFor).length : r.areas.length;
      return h("option", { value: r.id }, `${r.name} (${count})`);
    }));
    $("region").value = state.region.id;
    $("others").hidden = !others().length;
    $("others").textContent = `${showsOthers() ? "Hide" : "Show"} ${others().length} other${others().length === 1 ? "" : "s"}`;
  }

  function draw() {
    if (!state.areas.length || $("dashboard").hidden) return;
    for (const area of state.areas) {
      area.pass = passFor(area);
      area.drive = driveTo(area);
    }
    const names = visible().map((a) => a.name);
    if (!names.includes(state.selected)) {
      const first = recall("first", null);
      state.selected = names.includes(first) ? first : [...mine()].sort((a, b) => closed(a) - closed(b) || byDrive(a, b))[0].name;
    }
    // The selected mountain's days. Around midnight, one in another time zone can be on a different day.
    const dated = state.areas.find((a) => a.name === state.selected && a.days) ?? state.areas.find((a) => a.days);
    state.dates = dated?.days.map((d) => d.date) ?? [];
    drawHeader();
    // The table and the tile choices are all about snow and lifts.
    $("ski-tabs").hidden = $("tile-facts").hidden = offSeason();
    openTab(offSeason() ? "tiles" : savedTab());
    Object.values(views).forEach((view) => view());
    updateLink();
    fill();
  }

  function select(name) {
    state.selected = name;
    draw();
  }

  // The view the visitor last used, unless it no longer exists.
  const savedTab = () => (recall("tab", "tiles") in views ? recall("tab", "tiles") : "tiles");

  function openTab(name) {
    for (const button of document.querySelectorAll("#ski-tabs button")) {
      button.setAttribute("aria-pressed", String(button.dataset.tab === name));
    }
    for (const panel of document.querySelectorAll(".ski-view")) panel.hidden = panel.id !== `ski-${name}`;
  }

  for (const button of document.querySelectorAll("#ski-tabs button")) {
    button.addEventListener("click", () => {
      openTab(button.dataset.tab);
      remember("tab", button.dataset.tab);
    });
  }
  $("others").addEventListener("click", () => {
    state.showsOthers = !state.showsOthers;
    remember("others", state.showsOthers);
    draw();
  });

  // The settings menu closes like any other: with Escape, or a click elsewhere.
  document.addEventListener("click", (event) => {
    // A checkbox that was just redrawn is no longer in the page, but it was in the menu.
    if (event.target.isConnected && !$("settings").contains(event.target)) $("settings").open = false;
  });
  $("settings").addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    $("settings").open = false;
    $("settings").querySelector("summary").focus();
  });

  $("region").addEventListener("change", (event) => {
    remember("region", event.target.value);
    openRegion(event.target.value);
  });

  async function load() {
    openTab(savedTab());
    const { season, ...data } = await Data.load();
    Object.assign(state, data);
    state.everywhere = { id: "all", name: "All regions", parts: state.regions, areas: state.regions.flatMap((r) => r.areas) };
    $("ski-season").textContent = season;
  }

  return {
    state, views, recall, remember, mine, others, showsOthers, visible, minesFirst, home, hasDrives, setZip, start, startArea, nearest, regionOf, findRegion, openRegion, byDrive, ownDate, dayOf, feet, liftHours, closed, lastDay, firstDay, offSeason, percent, weekday, shortDate,
    duration, snowOver, blackedOut, upcomingBlackouts, blackoutText, families, passText, facing, h, redraw, icon, choices, draw, select, load,
  };
})();
