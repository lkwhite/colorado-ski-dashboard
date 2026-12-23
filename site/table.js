"use strict";

// The table view: every number for one day, sortable by column.
(() => {
  const { state, visible, minesFirst, hasDrives, feet, percent, shortDate, duration, snowOver, blackedOut, blackoutText, families } = Ski;
  let sort = { key: "name", descending: false };

  const day = (area) => area.days?.find((d) => d.date === $("ski-day").value); // Whatever day it is there now.
  const blackout = (area) => blackedOut(area, $("ski-day").value);
  const weekSnow = (area) => snowOver(area, state.dates.slice(0, 7));

  // value: what sorting compares. text and note: what the cell shows.
  const COLUMNS = [
    { key: "name", label: "Mountain", value: (a) => a.name, text: (a) => a.name, note: (a) => feet(Math.round((a.base_ft + a.top_ft) / 20) * 10) },
    { key: "pass", prose: true, label: "Pass", value: (a) => `${a.pass ? (blackout(a) ? 1 : 0) : 2}${a.pass?.access ?? families(a)}`,
      text: (a) => (blackout(a) ? "Blackout day" : a.pass?.access ?? families(a)), note: (a) => (a.pass ? blackoutText(a) : "") },
    { key: "snow", label: "Snow that day", value: (a) => day(a)?.snow_in, text: (a) => snowText(day(a)?.snow_in),
      note: (a) => (day(a) ? sky(day(a).code) : "") },
    { key: "week", label: "Snow, next 7 days", value: weekSnow, text: (a) => snowText(weekSnow(a)) },
    { key: "recent", label: "Last 24 h", value: (a) => a.report?.last_24h_in, text: (a) => snowText(a.report?.last_24h_in, 0) },
    { key: "base", label: "Base depth", value: (a) => a.report?.base_in, text: (a) => snowText(a.report?.base_in, 0),
      note: (a) => (a.snow_depth ? `station: ${snowText(a.snow_depth.inches, 0)}` : "") },
    { key: "trails", label: "Trails open", value: (a) => (a.report?.trails ? a.report.trails_open / a.report.trails : null),
      text: (a) => (a.report?.trails ? percent(a.report.trails_open, a.report.trails) : "n/a"),
      note: (a) => (a.report?.trails ? `${a.report.trails_open} of ${a.report.trails}` : "") },
    { key: "lifts", label: "Lifts open", value: (a) => (a.report?.lifts ? a.report.lifts_open / a.report.lifts : null),
      text: (a) => (a.report?.lifts ? `${a.report.lifts_open} of ${a.report.lifts}` : "n/a"),
      note: (a) => (a.report?.lifts ? shortDate(a.report.date) : "") },
    { key: "high", label: "High / low", value: (a) => day(a)?.high_f,
      text: (a) => `${degrees(day(a)?.high_f)} / ${degrees(day(a)?.low_f)}` },
    { key: "wind", label: "Wind", value: (a) => day(a)?.wind_mph, text: (a) => whole(day(a)?.wind_mph, " mph"),
      note: (a) => `gusts ${whole(day(a)?.gust_mph, "")}` },
    { key: "drive", label: "Drive", value: (a) => a.drive?.minutes, text: (a) => (a.drive ? duration(a.drive) : "n/a"),
      note: (a) => (a.drive ? `${a.drive.miles} mi` : "") },
  ];

  const columns = () => COLUMNS.filter((c) => (hasDrives() || c.key !== "drive")
    && !(state.region.abroad && ["recent", "base", "trails", "lifts"].includes(c.key))); // No reports from there yet.

  function sorted() {
    const { value } = COLUMNS.find((c) => c.key === sort.key);
    return [...visible()].sort((a, b) => {
      if (sort.key === "name" && minesFirst(a, b)) return minesFirst(a, b);
      const [x, y] = [value(a), value(b)];
      if (missing(x) || missing(y)) return missing(x) - missing(y); // Gaps go last.
      const order = typeof x === "string" ? x.localeCompare(y) : x - y;
      return sort.descending ? -order : order;
    });
  }

  function drawHead() {
    $("ski-table").tHead.rows[0].replaceChildren(...columns().map((column) => {
      const cell = document.createElement("th");
      cell.scope = "col";
      if (column.prose) cell.className = "prose";
      const active = column.key === sort.key;
      const button = element("button", column.label + (active ? (sort.descending ? " ↓" : " ↑") : ""));
      button.addEventListener("click", () => {
        // Numbers start with the largest on top; names start at A.
        sort = { key: column.key, descending: active ? !sort.descending : !["name", "pass"].includes(column.key) };
        drawTable();
        $("ski-table").tHead.rows[0].cells[columns().indexOf(column)].querySelector("button").focus();
      });
      if (active) cell.ariaSort = sort.descending ? "descending" : "ascending";
      cell.append(button);
      return cell;
    }));
  }

  function drawTable() {
    drawHead();
    $("report-note").hidden = Boolean(state.region.abroad);
    $("ski-table").tBodies[0].replaceChildren(...sorted().map((area) => {
      const row = document.createElement("tr");
      row.append(...columns().map((column, i) => {
        const cell = element(i ? "td" : "th", column.text(area));
        if (!i) cell.scope = "row";
        if (column.prose) cell.className = "prose";
        const note = column.note?.(area);
        if (note) cell.append(element("small", note));
        return cell;
      }));
      return row;
    }));
  }

  function draw() {
    if ([...$("ski-day").options].map((o) => o.value).join() !== state.dates.join()) {
      $("ski-day").replaceChildren(...state.dates.map((date) => {
        const option = element("option", wallClock(date, { weekday: "short", month: "short", day: "numeric" }));
        option.value = date;
        return option;
      }));
      $("ski-day").disabled = !state.dates.length;
    }
    if (!columns().some((c) => c.key === sort.key)) sort = { key: "name", descending: false };
    drawTable();
  }

  $("ski-day").addEventListener("change", drawTable);
  Ski.views.tableview = draw;
})();
