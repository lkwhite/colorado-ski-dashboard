"use strict";

// The week view: every mountain by day, and chosen ones side by side.
(() => {
  const { state, recall, remember, visible, minesFirst, dayOf, feet, liftHours, percent, weekday, shortDate, duration,
    snowOver, blackedOut, blackoutText, families, facing, h, redraw } = Ski;

  let order = "name";
  let cells = recall("cells", ["snow", "temps"]);
  let compared = [];

  const CELLS = {
    snow: ["New snow"], // Drawn larger than the rest.
    temps: ["Mid-mountain high and low", (d) => `${degrees(d.high_f)} / ${degrees(d.low_f)}`],
    gusts: ["Gusts", (d) => whole(d.gust_mph, " mph")],
  };

  // label, and what to compare. Larger numbers go first where `down` is set.
  const ORDERS = {
    name: ["Name", (a) => a.name],
    drive: ["Drive time", (a) => a.drive?.minutes],
    snow: ["7-day snow", (a) => snowOver(a, state.dates), true],
    base: ["Base depth", (a) => a.report?.base_in, true],
    trails: ["Trails open", (a) => (a.report?.trails ? a.report.trails_open / a.report.trails : null), true],
  };

  // Upper edges of the snow colors, in each unit. The colors are in style.css.
  const STEPS = {
    in: [[0.05, "0"], [2, "Under 2"], [4, "2 to 4"], [6, "4 to 6"], [Infinity, "6 or more"]],
    cm: [[0.1, "0"], [5, "Under 5"], [10, "5 to 10"], [15, "10 to 15"], [Infinity, "15 or more"]],
  };
  const step = (snow) => (missing(snow) ? 0 : STEPS[units.snow].findIndex(([edge]) => inUnit(snow) < edge));

  function sorted() {
    const [, value, down] = ORDERS[order];
    return [...visible()].sort((a, b) => {
      if (order === "name" && minesFirst(a, b)) return minesFirst(a, b);
      const [x, y] = [value(a), value(b)];
      if (missing(x) || missing(y)) return missing(x) - missing(y) || a.name.localeCompare(b.name); // Gaps go last.
      const result = typeof x === "string" ? x.localeCompare(y) : x - y;
      return down ? -result : result;
    });
  }

  function cell(area, date) {
    const day = dayOf(area, date);
    if (!day) return h("td", null, h("div", { class: "day" }, "n/a"));
    return h("td", null, h("div", { class: `day snow-${cells.includes("snow") ? step(day.snow_in) : 0}` },
      cells.includes("snow") && h("strong", null, missing(day.snow_in) ? "n/a" : day.snow_in ? inUnit(day.snow_in).toFixed(1) : "0"),
      Object.keys(CELLS).filter((key) => key !== "snow" && cells.includes(key)).map((key) => h("span", null, CELLS[key][1](day))),
      blackedOut(area, date) && h("span", { class: "blackout" }, "Blackout")));
  }

  function row(area) {
    const flip = () => {
      compared = compared.includes(area.name) ? compared.filter((n) => n !== area.name) : [...compared, area.name];
      draw();
    };
    return h("tr", null,
      h("th", { scope: "row" }, h("label", null,
        h("input", { type: "checkbox", "data-key": `compare-${area.name}`, checked: compared.includes(area.name), onchange: flip,
          "aria-label": `Compare ${area.name}` }),
        h("span", null, area.name, h("small", null, [families(area), area.drive && duration(area.drive)].filter(Boolean).join(", "))))),
      h("td", null, snowText(area.report?.base_in, 0)),
      h("td", null, area.report?.trails ? percent(area.report.trails_open, area.report.trails) : "n/a"),
      h("td", null, h("strong", null, snowText(snowOver(area, state.dates)))),
      state.dates.map((date) => cell(area, date)));
  }

  function comparison(areas) {
    if (!areas.length) return h("p", { class: "muted" }, "Tick mountains in the grid to see their details here.");
    const rows = [
      ["Elevation", (a) => `${feet(a.base_ft)} to ${feet(a.top_ft)}`],
      [`Drive from ${state.zip}`, (a) => (a.drive ? `${duration(a.drive)}, ${a.drive.miles} mi` : null)],
      ["Usual roads from Denver", (a) => a.roads.join(", ")],
      ["Base depth", (a) => (missing(a.report?.base_in) ? null : snowText(a.report.base_in, 0))],
      ["Last 24 hours", (a) => (missing(a.report?.last_24h_in) ? null : snowText(a.report.last_24h_in, 0))],
      ["Trails open", (a) => (a.report?.trails ? `${a.report.trails_open} of ${a.report.trails}` : null)],
      ["Lifts open", (a) => (a.report?.lifts ? `${a.report.lifts_open} of ${a.report.lifts}` : null)],
      ["Lift hours", (a) => liftHours(a, state.dates[0])?.join(" to ")],
      ["Sunrise, sunset", (a) => { const day = dayOf(a, state.dates[0]); return day && `${clock(day.sunrise)}, ${clock(day.sunset)}`; }],
      ["Snow station", (a) => (a.snow_depth ? `${snowText(a.snow_depth.inches, 0)} at ${a.station.name}, ${feet(a.station.elevation_ft)}` : null)],
      ["Parking", (a) => a.parking && h("ul", null, a.parking.lots.map((lot) => h("li", null, `${lot.name}: ${lot.cost}`)))],
      ["Slopes face", facing],
      ["Pass", (a) => (a.pass ? `${a.pass.name}: ${a.pass.access}` : families(a))],
      ["Blackout dates", (a) => a.pass && blackoutText(a).replace("Blackout: ", "")],
    ].map(([label, value]) => [label, areas.map(value)]).filter(([, values]) => values.some((v) => v));
    return h("div", { class: "scroller" }, h("table", { class: "compare", style: `min-width: ${170 + 190 * areas.length}px` },
      h("thead", null, h("tr", null, h("td"), areas.map((a) => h("th", { scope: "col" }, a.name)))),
      h("tbody", null, rows.map(([label, values]) => h("tr", null, h("th", { scope: "row" }, label), values.map((v) => h("td", null, v || "n/a")))))));
  }

  function draw() {
    const flip = (key) => () => {
      cells = cells.includes(key) ? cells.filter((k) => k !== key) : [...cells, key];
      remember("cells", cells);
      draw();
    };
    const orders = Object.entries(ORDERS).filter(([key]) => state.zip || key !== "drive");
    if (!state.zip && order === "drive") order = "name";
    compared = compared.filter((name) => visible().some((a) => a.name === name));
    const list = sorted();
    const root = $("ski-week");
    const scrolled = root.querySelector(".scroller")?.scrollLeft ?? 0;
    redraw(root,
      h("div", { class: "week-controls" },
        h("fieldset", { class: "checks" }, h("legend", null, "In each day"), Object.entries(CELLS).map(([key, [label]]) =>
          h("label", null, h("input", { type: "checkbox", "data-key": `cell-${key}`, checked: cells.includes(key), onchange: flip(key) }), label))),
        h("label", null, "Order by ", h("select", { "data-key": "order", onchange: (e) => { order = e.target.value; draw(); } },
          orders.map(([key, [label]]) => h("option", { value: key }, label))))),
      h("div", { class: "scroller" }, h("table", { class: "week" },
        h("thead", null, h("tr", null, ["Mountain", "Base", "Trails open", "7-day snow"].map((text) => h("th", { scope: "col" }, text)),
          state.dates.map((date, i) => h("th", { scope: "col" }, h("strong", null, i ? weekday(date) : "Today"), h("small", null, shortDate(date)))))),
        h("tbody", null, list.map(row)))),
      h("p", { class: "legend muted" }, `New snow per day, ${units.snow}`, STEPS[units.snow].map(([, label], i) =>
        h("span", null, h("span", { class: `swatch snow-${i}`, "aria-hidden": "true" }), label))),
      h("h2", null, "Side by side"),
      comparison(list.filter((a) => compared.includes(a.name))));
    root.querySelector('[data-key="order"]').value = order;
    root.querySelector(".scroller").scrollLeft = scrolled;
  }

  Ski.views.week = draw;
})();
