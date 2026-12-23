"use strict";

// The data, the visitor's choices and the formatting that the two views
// share, and the tabs between them. Uses the helpers in core.js.
const Ski = (() => {
  const views = {}; // name -> function that redraws the view
  const state = {
    areas: [],
    passes: [],
    dates: [], // The seven forecast days, "2026-12-22" first.
    drives: null, // Minutes and miles from every ZIP code in Colorado, and nearby states once they are needed.
    chosen: [], // Ids of the visitor's passes, such as "epic-local".
    zip: null,
    noDrives: null, // Why there are no drive times from this ZIP code.
    showsOthers: false, // With a pass, whether the mountains it doesn't cover are shown too.
    selected: null, // Name of the mountain in the large tile.
  };

  // Choices are kept in this browser. Private windows can refuse storage.
  function recall(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(`ski.${key}`)) ?? fallback;
    } catch {
      return fallback;
    }
  }
  function remember(key, value) {
    try {
      localStorage.setItem(`ski.${key}`, JSON.stringify(value));
    } catch { /* The choice lasts until the page closes. */ }
  }

  // What the visitor's passes say about a mountain, or null if they don't cover it.
  const passFor = (area) => {
    const pass = state.passes.find((p) => state.chosen.includes(p.id) && p.areas[area.name]);
    return pass ? { name: pass.name, ...pass.areas[area.name] } : null;
  };
  // Mountains on the visitor's passes, or every one if they haven't chosen a pass.
  const mine = () => (state.chosen.length ? state.areas.filter(passFor) : state.areas);
  const others = () => (state.chosen.length ? state.areas.filter((a) => !passFor(a)) : []);
  const showsOthers = () => state.showsOthers;
  const visible = () => (showsOthers() ? [...mine(), ...others()] : mine());

  const minesFirst = (a, b) => (state.chosen.length ? Boolean(b.pass) - Boolean(a.pass) : 0);

  const home = () => state.drives?.zips[state.zip] ?? null; // [latitude, longitude, drives]
  function driveTo(area) {
    const drive = home()?.[2][state.drives.resorts.indexOf(area.name)];
    return drive ? { minutes: drive[0], miles: drive[1] } : null;
  }
  // Sets the ZIP code. One outside Colorado needs the neighboring states, a
  // larger file that most visitors never load. False if it looks mistyped.
  let neighbors = null;
  async function locate(zip) {
    let failed = !state.drives;
    if (zip && !failed && !state.drives.zips[zip] && !neighbors) {
      try {
        neighbors = await Data.file("neighbors");
        Object.assign(state.drives.zips, neighbors.zips);
      } catch {
        failed = true;
      }
    }
    const known = state.drives?.zips ?? {};
    const near = Object.keys(known).some((code) => code.startsWith(zip?.slice(0, 3)));
    if (zip && !failed && !known[zip] && (near || zip < "00500")) return false;
    state.zip = zip;
    state.noDrives = !zip || known[zip] ? null : failed ? "Drive times couldn't be loaded."
      : `Drive times cover Colorado and the seven states that touch it, so there aren't any from ${zip}.`;
    return true;
  }

  // Shortest drive first. Without drives, by name.
  const byDrive = (a, b) => (a.drive?.minutes ?? 1e6) - (b.drive?.minutes ?? 1e6) || a.name.localeCompare(b.name);

  const dayOf = (area, date) => area.days?.find((d) => d.date === date);

  const feet = (v) => (missing(v) ? "n/a" : `${v.toLocaleString("en-US")} ft`);
  const percent = (part, all) => `${Math.round((100 * part) / all)}%`;
  // Lift hours are "08:30"; clock() wants a date too. Some mountains open earlier on weekends.
  function liftHours(area, date) {
    if (!area.lift_hours) return null;
    const { open, close, weekend_open: early } = area.lift_hours;
    const weekend = date && ["Sat", "Sun"].includes(weekday(date));
    return [(weekend && early) || open, close].map((t) => clock(`2026-01-01T${t}`));
  }
  const weekday = (date) => wallClock(date, { weekday: "short" });
  const shortDate = (date) => wallClock(date, { month: "short", day: "numeric" });
  function duration({ minutes }) {
    const hours = Math.floor(minutes / 60);
    return [hours && `${hours} h`, minutes % 60 && `${minutes % 60} min`].filter(Boolean).join(" ");
  }

  function snowOver(area, dates) {
    const amounts = dates.map((date) => dayOf(area, date)?.snow_in).filter((v) => !missing(v));
    return amounts.length ? amounts.reduce((sum, v) => sum + v, 0) : null;
  }

  const blackedOut = (area, date) => Boolean(area.pass?.blackouts.some(([from, to]) => from <= date && date <= to));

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

  // h("p", { class: "muted" }, "text", node) builds an element. Text is never
  // read as HTML, because some of it comes from outside feeds.
  const SVG_TAGS = new Set(["svg", "path", "rect", "circle", "ellipse", "text", "line"]);
  function h(tag, props, ...children) {
    const node = SVG_TAGS.has(tag) ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
    for (const [key, value] of Object.entries(props ?? {})) {
      if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else if (key === "checked" || key === "value") node[key] = value;
      else if (value !== false && !missing(value)) node.setAttribute(key, value === true ? "" : value);
    }
    node.append(...children.flat(2).filter((c) => c !== null && c !== undefined && c !== false));
    return node;
  }

  // Redrawing replaces the control that was just used, so put the focus back
  // on its replacement, which has the same data-key.
  function redraw(root, ...nodes) {
    const key = root.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    root.replaceChildren(...nodes);
    if (key) root.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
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

  // A row of buttons where one is on.
  const choices = (label, options, current, pick) => h("div", { class: "choices", role: "group", "aria-label": label },
    options.map(([value, text]) => h("button", {
      "data-key": `${label}-${value}`, "aria-pressed": String(value === current), onclick: () => pick(value),
    }, text)));

  // The link carries the passes and the mountain, never the ZIP code.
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
    $("edit-zip").textContent = state.zip ? `From ${state.zip}` : "Add location";
    $("others").hidden = !others().length;
    $("others").textContent = `${showsOthers() ? "Hide" : "Show"} ${others().length} other mountains`;
  }

  function draw() {
    if (!state.areas.length) return;
    for (const area of state.areas) {
      area.pass = passFor(area);
      area.drive = driveTo(area);
    }
    const names = visible().map((a) => a.name);
    if (!names.includes(state.selected)) {
      const first = recall("first", null);
      state.selected = names.includes(first) ? first : [...mine()].sort(byDrive)[0].name;
    }
    drawHeader();
    Object.values(views).forEach((view) => view());
    updateLink();
  }

  function select(name) {
    state.selected = name;
    draw();
  }

  function openTab(name) {
    for (const button of document.querySelectorAll("#ski-tabs button")) {
      button.setAttribute("aria-pressed", String(button.dataset.tab === name));
    }
    for (const panel of document.querySelectorAll(".ski-view")) panel.hidden = panel.id !== `ski-${name}`;
    remember("tab", name);
  }

  for (const button of document.querySelectorAll("#ski-tabs button")) {
    button.addEventListener("click", () => openTab(button.dataset.tab));
  }
  $("others").addEventListener("click", () => {
    state.showsOthers = !state.showsOthers;
    remember("others", state.showsOthers);
    draw();
  });

  async function load() {
    const tab = recall("tab", "tiles");
    openTab(tab in views ? tab : "tiles");
    const { errors, season, ...data } = await Data.load();
    Object.assign(state, data);
    state.dates = state.areas.find((a) => a.days)?.days.map((d) => d.date) ?? [];
    $("ski-season").textContent = season;
    $("ski-status").textContent = errors.join(" ");
  }

  return {
    state, views, recall, remember, mine, others, showsOthers, visible, minesFirst, home, locate, byDrive, dayOf, feet, liftHours, percent, weekday, shortDate,
    duration, snowOver, blackedOut, upcomingBlackouts, blackoutText, families, passText, facing, h, redraw, icon, choices, draw, select, load,
  };
})();
