"use strict";

// The tiles view: one large mountain, its forecast, a map, and a small tile for
// each mountain, with the ones on the visitor's passes first.
(() => {
  const { state, recall, remember, mine, others, visible, showsOthers, minesFirst, home, hasDrives, byDrive, dayOf, feet, liftHours, closed, lastDay, firstDay, offSeason, percent, weekday, shortDate, duration,
    snowOver, blackedOut, upcomingBlackouts, passText, facing, h, redraw, icon, choices, select } = Ski;

  let length = 7; // Forecast length in days.
  let date = null; // The day that the one-day forecast shows.
  let layer = "depth"; // What the map shows: measured depth, fresh snow or the snow forecast.
  let shown = recall("facts", ["snow", "base", "trails", "drive"]);

  const COUNTRIES = { AD: "Andorra", AT: "Austria", CH: "Switzerland", CN: "China", FR: "France", IT: "Italy", JP: "Japan", KR: "South Korea" };

  let ticketsOpen = false; // Closed until the visitor asks for them.

  // Without the resort's own base depth, the snow station's is the nearest thing.
  const usesStation = (area) => missing(area.report?.base_in) && !missing(area.snow_depth?.inches);

  // What a small tile can show.
  const FACTS = {
    snow: ["Snow forecast", (a) => snowText(snowOver(a, days()))],
    base: ["Base depth", (a) => (usesStation(a) ? `${snowText(a.snow_depth.inches, 0)} at station` : snowText(a.report?.base_in, 0))],
    trails: ["Trails open", (a) => (a.report?.trails ? percent(a.report.trails_open, a.report.trails) : "n/a")],
    lifts: ["Lifts open", (a) => (a.report?.lifts ? `${a.report.lifts_open} of ${a.report.lifts}` : "n/a")],
    drive: ["Drive", (a) => (a.drive ? `${duration(a.drive)}, ${a.drive.miles} mi` : "n/a")],
    hours: ["Lift hours", (a) => liftHours(a, days()[0])?.map((t) => t.replace(":00", "")).join(" – ") ?? "n/a"],
    station: ["Station depth", (a) => snowText(a.snow_depth?.inches, 0)],
    summit: ["Summit high / low", (a) => temps(a.temps?.[ownDate(a)]?.top)],
    bottom: ["Base high / low", (a) => temps(a.temps?.[ownDate(a)]?.base)],
    gusts: ["Gusts", (a) => whole(dayOf(a, days()[0])?.gust_mph, " mph")],
    facing: ["North-facing", (a) => (a.exposure ? `${a.exposure.north}%` : "n/a")],
    blackout: ["Next blackout", (a) => upcomingBlackouts(a)[0] ?? "None"],
  };

  // On a phone the other mountains come right after the selected one, in rows that scroll sideways.
  const phone = matchMedia("(max-width: 820px)");

  const ownDate = (area) => dayOf(area, days()[0])?.date ?? days()[0]; // The first day showing, by the mountain's own calendar.
  const days = () => (length === 1 ? [date] : state.dates.slice(0, length));
  // "Today", "Wed", and from a week on "Wed 30", because the weekdays repeat.
  const dayName = (d) => (d === state.dates[0] ? "Today" : state.dates.indexOf(d) < 7 ? weekday(d) : `${weekday(d)} ${dayNumber(d)}`);
  const dayNumber = (d) => wallClock(d, { day: "numeric" });
  const period = () => (length === 1 ? dayName(date).replace("Today", "today") : `next ${length} days`);
  const country = (area) => area.abroad && `${COUNTRIES[area.country]}. `;
  const temps = (d) => `${degrees(d?.high_f)} / ${degrees(d?.low_f)}`;
  const inWords = (d) => `high ${degrees(d?.high_f)}, low ${degrees(d?.low_f)}`;
  const set = (change) => () => { change(); draw(); };
  const short = (inches) => {
    if (missing(inches)) return "n/a";
    const v = inUnit(inches);
    return v > 0 && v < 10 ? v.toFixed(1) : String(Math.round(v));
  };

  // The outline is only a picture.
  const OUTLINE = [0, 0.16, 0.3, 0.27, 0.5, 0.7, 0.64, 0.86, 1, 0.82, 0.6, 0.64, 0.4, 0.2, 0];
  function mountain(area) {
    const at = area.temps?.[days()[0]];
    const [left, right, summit, base] = [84, 256, 14, 122];
    const points = OUTLINE.map((rise, i) => `${left + ((right - left) * i) / (OUTLINE.length - 1)} ${base - (base - summit) * rise}`);
    const label = (y, name, ft, day) => [
      h("text", { x: 0, y }, name), h("text", { x: 0, y: y + 18, class: "value" }, feet(ft)),
      h("text", { x: 340, y, "text-anchor": "end" }, `High ${degrees(day?.high_f)}`),
      h("text", { x: 340, y: y + 18, "text-anchor": "end" }, `Low ${degrees(day?.low_f)}`),
    ];
    return h("figure", null,
      h("svg", { viewBox: "0 0 340 126", role: "img", "aria-label":
        `Summit ${feet(area.top_ft)}, ${inWords(at?.top)}. Base ${feet(area.base_ft)}, ${inWords(at?.base)}` },
      h("path", { d: `M${points.join("L")}Z`, class: "slope" }), h("line", { x1: 0, x2: 340, y1: base, y2: base, class: "ground" }),
      label(summit, "Summit", area.top_ft, at?.top), label(base - 26, "Base", area.base_ft, at?.base)),
      h("figcaption", null, `Air temperature ${dayName(days()[0]).replace("Today", "today")}${area.spot ? `, ${area.spot}` : ""}`));
  }

  function history(area) {
    const readings = area.snow_depth?.history ?? [];
    if (readings.length < 2) return null;
    const start = Date.parse(readings[0].date);
    const span = Date.parse(readings.at(-1).date) - start;
    const most = Math.max(10, ...readings.map((r) => r.inches));
    const x = (r) => 4 + (332 * (Date.parse(r.date) - start)) / span;
    const y = (r) => 62 - (54 * r.inches) / most;
    const line = `M${readings.map((r) => `${x(r).toFixed(1)} ${y(r).toFixed(1)}`).join("L")}`;
    const last = readings.at(-1);
    return h("figure", null,
      h("h3", null, `Snow depth at ${feet(area.station.elevation_ft)}, ${area.station.name} station${area.station.miles_away > 5 ? `, ${area.station.miles_away} miles away` : ""}`),
      h("svg", { viewBox: "0 0 340 66", role: "img", "aria-label":
        `Depth at ${area.station.name} went from ${snowText(readings[0].inches, 0)} to ${snowText(last.inches, 0)}` },
      h("path", { d: `${line}L336 64L4 64Z`, class: "area" }), h("path", { d: line, class: "line" }),
      h("circle", { cx: x(last), cy: y(last), r: 4, class: "end" })),
      h("figcaption", { class: "ends" }, [readings[0], last].map((r) =>
        h("span", null, `${shortDate(r.date)}: ${snowText(r.inches, 0)}`))));
  }

  function stat(label, value, note, share) {
    return h("div", null, h("dt", null, label), h("dd", null, h("span", { class: "big" }, value), note && ` ${note}`),
      !missing(share) && h("div", { class: "meter", "aria-hidden": "true" }, h("div", { style: `width: ${100 * share}%` })));
  }

  // "56 green, 52 blue, 36 black", leaving out what has none open.
  const runsText = (runs) => Object.entries(runs).filter(([, count]) => count).map(([kind, count]) => `${count} ${kind}`).join(", ");

  // What a friend's pass gets the visitor at a mountain their own pass doesn't cover.
  function buddyTicket(area, { name, text, url, passes, exceptions }) {
    const limits = exceptions[area.name] ?? [];
    const link = h("a", { href: url }, "See the rules");
    if (limits.includes("none")) return h("p", null, h("strong", null, name), `: not accepted at ${area.name}. `, link, ".");
    const holders = state.passes.filter((p) => passes.includes(p.id) && p.areas[area.name] && !(limits.includes("full") && p.id === "ikon-base"));
    return h("p", null, h("strong", null, name), `: ${text} `,
      limits.includes("unlisted") && `Ikon's list of mountains for this ticket leaves out ${area.name}, so ask before you go. `,
      limits.includes("full") ? "Your friend needs the full Ikon Pass, not Ikon Base. " : passes.length > 0 && !limits.includes("unlisted") && "It works with Ikon and Ikon Base, but not the Session Pass. ",
      limits.includes("window") ? "Get it at the ticket window on the day you ski. " : passes.length > 0 && "Buy it at least 24 hours ahead. ",
      holders.map((pass) => {
        const dates = upcomingBlackouts({ pass: pass.areas[area.name] });
        return dates.length > 0 && `Not valid on your friend's ${pass.name} blackout dates: ${dates.join(", ")}. `;
      }), link, ".");
  }

  function tickets(area) {
    if (!area.tickets) return null;
    const { url, part_day: partDay } = area.tickets;
    const buddy = area.pass ? [] : state.tickets.buddy.filter((b) => area.families.includes(b.family));
    if (!url && !buddy.length) return null;
    return h("details", { open: ticketsOpen, ontoggle: (event) => { ticketsOpen = event.target.open; } },
      h("summary", { "data-key": "tickets" }, buddy.length ? "Tickets and buddy passes" : "Tickets"),
      url && h("p", null, "For prices, see ", h("a", { href: url }, `${area.name}'s ticket page`), "."),
      partDay && h("p", null, h("strong", null, "Part-day tickets"), `: ${partDay}.`),
      buddy.map((b) => buddyTicket(area, b)),
      h("p", { class: "muted" }, `Checked ${shortDate(state.tickets.checked)}. Rules can change, so check before you buy.`));
  }

  function bigTile(area) {
    const { report } = area;
    const first = recall("first", null) === area.name;
    const share = (label, open, all) => all && stat(label, percent(open, all), `${open} of ${all}`, open / all);
    // build/check.py leaves out numbers that can't be right.
    const odd = Object.entries({ base_in: "base depth", last_24h_in: "24-hour snow", last_7d_in: "7-day snow", season_in: "season snow", trails: "trails open", lifts: "lifts open", open_runs: "open runs" })
      .filter(([key]) => report?.left_out?.includes(key)).map(([, name]) => name);
    const gaps = Object.entries({ "base depth": report?.base_in, "24-hour snow": report?.last_24h_in, "trails open": report?.trails, "lifts open": report?.lifts })
      .filter(([name, value]) => missing(value) && !odd.includes(name)).map(([name]) => name);
    const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]);
    const list = listed(gaps);
    return h("section", { class: "tile selected", "aria-label": "Selected mountain" },
      h("div", null, h("h2", null, area.name), h("p", null, country(area), passText(area))),
      mountain(area),
      h("dl", { class: "stats" },
        usesStation(area) ? stat("Snow station depth", snowText(area.snow_depth.inches, 0)) : !missing(report?.base_in) && stat("Base depth", snowText(report.base_in, 0)),
        !missing(report?.last_24h_in) && stat("Last 24 hours", snowText(report.last_24h_in, 0)),
        !missing(report?.last_7d_in) && stat("Last 7 days", snowText(report.last_7d_in, 0)),
        !missing(report?.season_in) && stat("This season", snowText(report.season_in, 0)),
        share("Trails open", report?.trails_open, report?.trails), share("Lifts open", report?.lifts_open, report?.lifts),
        report?.open_runs && h("div", { class: "runs" }, h("dt", null, "Open runs"), h("dd", null, runsText(report.open_runs)))),
      h("p", null, report && `Reported ${shortDate(report.date)}. `, gaps.length > 0 && `We don't have the resort's ${list}. `,
        h("a", { href: area.status_url }, `See ${area.name}'s own page`), "."),
      history(area),
      odd.length > 0 && h("p", { class: "muted" }, `The resort's ${listed(odd)} didn't look right, so we left ${odd.length > 1 ? "them" : "it"} out.`),
      tickets(area),
      h("button", { "data-key": "first", "aria-pressed": String(first), onclick: set(() => remember("first", first ? null : area.name)) },
        first ? `★ Opens on ${area.name}` : `☆ Open the dashboard on ${area.name}`));
  }

  // How the terrain is split between the four directions. Each wedge's area,
  // not its length, matches its share.
  function compass(area) {
    const wedge = (turn, share) => {
      const r = 58 * Math.sqrt(share / 60);
      const [x, y] = [r * Math.sin(Math.PI / 4), r * Math.cos(Math.PI / 4)];
      return h("path", { d: `M0 0L${-x} ${-y}A${r} ${r} 0 0 1 ${x} ${-y}Z`, transform: `rotate(${turn})`, class: "wedge" });
    };
    const { north, east, south, west } = area.exposure;
    return h("svg", { viewBox: "-82 -82 164 164", role: "img", "aria-label": facing(area), class: "compass" },
      h("circle", { r: 58, class: "ring" }),
      [[0, north], [90, east], [180, south], [270, west]].filter(([, share]) => share).map(([turn, share]) => wedge(turn, share)),
      [["N", 0, -65], ["E", 71, 5], ["S", 0, 76], ["W", -71, 5]].map(([text, x, y]) => h("text", { x, y, "text-anchor": "middle" }, text)));
  }

  const planSource = ({ plan }) => [plan.note && `${plan.note} `, `Checked ${shortDate(state.seasonDays.checked)} on `, h("a", { href: plan.url }, "the resort's page"), "."];

  // The large tile of a mountain that's shut for the summer.
  function closedTile(area) {
    const [first, last] = [firstDay(area), lastDay(area)];
    return h("section", { class: "tile selected", "aria-label": "Selected mountain" },
      h("div", null, h("h2", null, area.name), h("p", null, area.pass ? `${state.seasonDays.season} season, ${passText(area)}` : passText(area))),
      h("dl", { class: "stats" }, stat("Closed for the season", first ? `Opens ${shortDate(first)}` : "Opening day not announced")),
      h("p", null, first ? "That's the planned day. " : last ? `The planned last day was ${shortDate(last)}. ` : null, (first || last) && planSource(area),
        " ", h("a", { href: area.status_url }, `See ${area.name}'s own page`), "."),
      h("dl", { class: "stats" }, stat("Summit", feet(area.top_ft)), stat("Base", feet(area.base_ft))),
      tickets(area));
  }

  // In summer, in place of the forecast, the map and the small tiles.
  function openingDays() {
    const order = (a, b) => (firstDay(a) ?? "9").localeCompare(firstDay(b) ?? "9") || byDrive(a, b);
    return h("section", { class: "tile openings" }, h("h2", null, "Opening days"),
      h("p", { class: "muted" }, visible().some(firstDay) ? "Planned days, from each resort's own page. Weather can move them." : "No opening days are announced yet. Most resorts give theirs between August and October."),
      h("div", { class: "opening-list" }, visible().sort(order).map((area) =>
        h("button", { "data-key": `tile-${area.name}`, "aria-pressed": String(area.name === state.selected), onclick: () => select(area.name) },
          h("span", { class: "name" }, area.name), area.families.map((family) => h("span", { class: `badge ${family.toLowerCase()}` }, family)),
          h("strong", null, firstDay(area) ? shortDate(firstDay(area)) : "Not announced")))));
  }

  function hoursTile(area) {
    const day = dayOf(area, days()[0]);
    const [open, close] = liftHours(area, days()[0]) ?? [];
    const { note, checked, url, weekend_open: early } = area.lift_hours ?? {};
    const fact = (label, value) => h("div", null, h("dt", null, label), h("dd", { class: "big" }, value ?? "n/a"));
    const last = lastDay(area);
    return h("section", { class: "tile" }, h("h2", null, area.abroad ? "Daylight" : "Lift hours and daylight"),
      h("dl", { class: "stats" }, !area.abroad && [fact("Lifts start", open), fact("Lifts stop", close)],
        fact("Sunrise", day && clock(day.sunrise)), fact("Sunset", day && clock(day.sunset))),
      last && h("p", null, "Planned last day: ", h("strong", null, shortDate(last)), ". ", h("small", null, planSource(area))),
      url ? h("p", { class: "muted" }, early && "Lifts start earlier on weekends. ", note && `${note} `, "Single lifts can differ. ",
        `Checked ${shortDate(checked)} on `, h("a", { href: url }, "the resort's hours page"), ".")
        : !area.abroad && h("p", { class: "muted" }, "This season's lift hours aren't confirmed yet. ", h("a", { href: area.status_url }, "Check the resort's page"), "."));
  }

  function driveTile(area) {
    return h("section", { class: "tile" }, h("h2", null, "Drive and roads"),
      state.zip ? h("p", null, area.drive ? [h("strong", null, duration(area.drive)), `, ${area.drive.miles} mi from ${area.drive.about ? `the ${state.zip.slice(0, 3)} ZIP area` : state.zip}, without traffic`]
        : home()?.failed ? "Drive times couldn't be loaded." : `It's more than 16 hours' drive from ${state.zip}, or there's no road.`)
        : h("button", { "data-key": "add-zip", onclick: () => $("edit-zip").click() }, "Add your ZIP code for the drive time"),
      area.roads.length > 0 && h("p", null, "Usual roads from Denver: ", h("strong", null, area.roads.join(", "))),
      h("p", { class: "muted" }, area.region === "colorado"
        ? ["Check closures, traction laws and conditions on ", h("a", { href: "https://www.cotrip.org/" }, "COtrip.org")]
        : "Check closures and conditions with the state or province before you go",
      ". Drives avoid the passes that close for winter."));
  }

  function detailTiles(area) {
    const { parking } = area;
    return h("div", { class: "detail-tiles" }, !closed(area) && hoursTile(area), !area.abroad && driveTile(area),
      !area.abroad && h("section", { class: "tile" }, h("h2", null, "Parking"), parking
        ? [h("ul", { class: "lots" }, parking.lots.map((lot) => h("li", null, h("span", null, lot.name, lot.note && h("small", null, lot.note)),
          h("strong", null, lot.cost)))),
        h("p", { class: "muted" }, parking.note && `${parking.note} `, `Checked ${shortDate(parking.checked)} on `,
          h("a", { href: parking.url }, "the parking page"), ".")]
        : h("p", null, "Parking details aren't here yet. ", h("a", { href: area.status_url }, "Check the resort's page"), ".")),
      area.exposure && h("section", { class: "tile" }, h("h2", null, "Which way slopes face", area.spot && `, ${area.spot}`),
        h("div", { class: "facing" }, compass(area), h("dl", null, Object.entries(area.exposure).map(([way, share]) =>
          h("div", null, h("dt", null, way), h("dd", null, `${share}%`))))),
        h("p", { class: "muted" }, "Share of the runs' vertical drop, by ", h("a", { href: "https://github.com/dhimmel/openskistats" }, "OpenSkiStats"),
          ", from OpenStreetMap.")));
  }

  // A forecast is a row of columns after a column of row names. The rows line
  // up because every column ends with the same number of .row lines.
  const columns = (n) => `grid-template-columns: 78px repeat(${n}, minmax(0, 1fr))`;
  const lines = (list) => list.map(([text, kind]) => h("span", { class: `row ${kind ?? ""}` }, text));
  const names = (list) => h("div", { class: "names", "aria-hidden": "true" }, h("span", { class: "snow-name" }, `Snow, ${units.snow}`), lines(list));
  const bar = (snow, tallest) => h("div", { class: "bar-room" }, h("span", { class: "big" }, short(snow)),
    h("div", { class: "bar", style: `height: ${missing(snow) ? 0 : Math.round((120 * snow) / tallest)}px` }));

  function forecastDays(area) {
    const list = days().map((d) => dayOf(area, d));
    const tallest = Math.max(6, ...list.map((d) => d?.snow_in ?? 0));
    const narrow = length === 14; // No room for months, or for "Blackout" in a column.
    const blackouts = days().some((d) => blackedOut(area, d));
    return [
      h("div", { class: `columns of-${length}`, style: columns(length) },
        names([["Summit high", "first"], ["Summit low"], ["Base high", "first"], ["Base low"], ["Wind, mph", "first"], ["Gusts, mph"], [narrow && blackouts ? "Blackout" : ""]]),
        days().map((d, i) => {
          const day = list[i];
          const at = area.temps?.[d];
          const blackout = blackedOut(area, d);
          return h("button", { "data-key": `day-${d}`, onclick: set(() => { length = 1; date = d; }),
            "aria-label": `${d === state.dates[0] ? "Today" : weekday(d)}, ${shortDate(d)}: ${sky(day?.code)}, ${snowText(day?.snow_in)} of new snow, summit ${inWords(at?.top)}, `
              + `base ${inWords(at?.base)}, wind ${whole(day?.wind_mph, "")}, gusts ${whole(day?.gust_mph, " mph")}${blackout ? ", blackout day" : ""}` },
          h("strong", null, narrow ? weekday(d) : dayName(d)), h("small", null, narrow ? dayNumber(d) : shortDate(d)), icon(day?.code),
          bar(day?.snow_in, tallest),
          lines([[degrees(at?.top?.high_f), "first high"], [degrees(at?.top?.low_f)], [degrees(at?.base?.high_f), "first high"], [degrees(at?.base?.low_f)],
            [whole(day?.wind_mph, ""), "first"], [whole(day?.gust_mph, "")], [blackout ? (narrow ? "Yes" : "Blackout") : "", "blackout"]]));
        })),
      h("p", { class: "muted" }, `Summit is ${feet(area.top_ft)} and base is ${feet(area.base_ft)}. High and low are the warmest and coldest it gets there that day. Snow and wind are for mid-mountain. Select a day for its hours.`),
    ];
  }

  function forecastHours(area) {
    const day = dayOf(area, date);
    const at = area.temps?.[date];
    const blocks = day?.hours ?? [];
    const tallest = Math.max(1.5, ...blocks.map((b) => b.snow_in ?? 0));
    const summary = day && [`${sky(day.code)}, ${snowText(day.snow_in)} of new snow`, `Summit ${inWords(at?.top)}`, `Base ${inWords(at?.base)}`,
      `Gusts to ${whole(day.gust_mph, " mph")}`].join(". ");
    return [
      h("div", { class: "days", role: "group", "aria-label": "Day" }, state.dates.map((d) =>
        h("button", { "data-key": `day-${d}`, "aria-pressed": String(d === date), onclick: set(() => { date = d; }) }, dayName(d)))),
      h("p", { class: "lead" }, day ? `${summary}.${blackedOut(area, date) ? " Blackout day." : ""}` : "No forecast for this day."),
      ...(blocks.length ? [
        h("div", { class: "columns hours", style: columns(blocks.length) }, names([["Summit", "first"], ["Base"], ["Wind, mph", "first"]]),
          blocks.map((b) => h("div", null,
            h("strong", null, wallClock(b.time, { hour: "numeric" })),
            bar(b.snow_in, tallest),
            lines([[degrees(at?.top?.hours[b.time]), "first high"], [degrees(at?.base?.hours[b.time]), "high"], [whole(b.wind_mph, ""), "first"]])))),
        h("p", { class: "muted" }, "Every 3 hours. Snow and wind are for mid-mountain."),
      ] : []),
    ];
  }

  function forecastTile(area) {
    const title = length === 1 ? `${date === state.dates[0] ? "Today" : weekday(date)}, ${shortDate(date)}` : `Next ${length} days`;
    return h("section", { class: "tile forecast", "aria-label": "Forecast" },
      h("div", { class: "tile-head" }, h("h2", null, area.spot ? `${title}, ${area.spot}` : title),
        choices("Forecast length", [[1, "1 day"], [3, "3 days"], [7, "7 days"], [14, "14 days"]], length, (n) => set(() => { length = n; })())),
      area.days ? h("div", { class: "scroller" }, h("div", { class: { 3: "", 14: "wide fortnight" }[length] ?? "wide" }, length === 1 ? forecastHours(area) : forecastDays(area)))
        : h("p", null, "The forecast isn't available."));
  }

  function smallTile(area) {
    const day = dayOf(area, days()[0]);
    const shut = closed(area);
    // A closed mountain has no snow or lifts to report.
    const facts = Object.keys(FACTS).filter((key) => shown.includes(key) && (key !== "drive" || hasDrives()) && (!shut || ["drive", "facing"].includes(key))
      && !(area.abroad && FACTS[key][1](area) === "n/a")); // Few numbers come from abroad.
    return h("button", { class: "tile small", "data-key": `tile-${area.name}`, "aria-pressed": String(area.name === state.selected),
      onclick: () => select(area.name) },
    h("span", { class: "small-head" }, h("span", { class: "name" }, area.name),
      area.families.map((family) => h("span", { class: `badge ${family.toLowerCase()}` }, family)), icon(day?.code)),
    shut ? h("span", { class: "blackout" }, firstDay(area) ? `Opens ${shortDate(firstDay(area))}` : "Closed for the season") : blackedOut(area, ownDate(area)) && h("span", { class: "blackout" }, `Blackout ${dayName(days()[0]).replace("Today", "today")}`),
    facts.map((key) => h("span", { class: "fact" },
      h("span", null, key === "snow" ? `Snow, ${period()}` : FACTS[key][0]), h("strong", null, FACTS[key][1](area)))));
  }

  function draw() {
    if (!state.dates.includes(date)) date = state.dates[0] ?? null;
    if (!date) length = 7; // No forecast at all.
    const area = state.areas.find((a) => a.name === state.selected);
    const flip = (key) => () => {
      shown = shown.includes(key) ? shown.filter((k) => k !== key) : [...shown, key];
      remember("facts", shown);
      Ski.draw(); // All regions may need more of the forecast.
    };
    const group = (title, areas) => [title && h("h2", { class: "group" }, title), h("div", { class: `small-tiles${state.region.parts ? " by-region" : ""}` }, [...areas].sort((a, b) => (state.region.parts ? minesFirst(a, b) : 0) || byDrive(a, b)).map(smallTile))];
    redraw($("tile-facts"), h("fieldset", { class: "checks" }, h("legend", null, "Show on small tiles"), Object.entries(FACTS).map(([key, [label]]) =>
      h("label", null, h("input", { type: "checkbox", "data-key": `fact-${key}`, checked: shown.includes(key), onchange: flip(key) }), label))));
    const root = $("ski-tiles");
    const rows = () => [...root.querySelectorAll(".small-tiles")];
    const before = rows().map((row) => ({ left: row.scrollLeft, top: row.getBoundingClientRect().top }));
    if (offSeason()) {
      redraw(root, h("div", { class: "off-season" }, closedTile(area), openingDays()), detailTiles(area));
      Photos.draw(state.selected);
      return;
    }
    const top = [closed(area) ? closedTile(area) : bigTile(area), forecastTile(area), SkiMap.tile(days(), period(), layer, (v) => set(() => { layer = v; })())];
    // All regions get a row each, with the nearest region first.
    const nearestIn = (areas) => Math.min(...areas.map((a) => a.drive?.minutes ?? 1e6));
    const small = state.region.parts ? state.region.parts.map((part) => [part.name, visible().filter((a) => a.region === part.id)])
      .filter(([, areas]) => areas.length).sort((a, b) => nearestIn(a[1]) - nearestIn(b[1])).flatMap(([name, areas]) => group(name, areas)) : [
      ...group(others().length || state.chosen.length && mine().some((a) => a.pass) ? "On your pass" : null, mine()).filter(Boolean),
      ...(others().length && showsOthers() ? group(`Other mountains in ${state.region.id === "colorado" ? "Colorado" : "this region"}`, others()) : [])];
    redraw(root, ...(phone.matches
      ? [top[0], ...small, ...top.slice(1), detailTiles(area)]
      : [h("div", { class: "top-tiles" }, top), detailTiles(area), ...small]));
    if (phone.matches) {
      // Keep the rows where they were, so that the mountain just tapped stays under the finger.
      const after = rows();
      after.forEach((row, i) => { row.scrollLeft = before[i]?.left ?? 0; });
      if (before[0] && before[0].top < innerHeight && before.at(-1).top > 0) scrollBy(0, after[0].getBoundingClientRect().top - before[0].top);
    }
    Photos.draw(state.selected);
  }

  phone.addEventListener("change", Ski.draw);
  Ski.views.tiles = draw;
})();
