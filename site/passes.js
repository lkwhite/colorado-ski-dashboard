"use strict";

// The passes page. It has the planner in plan.js, and a comparison: what each
// pass covers, a price timeline of the chosen pass, its price rises, what
// changed on it, and every pass's launch price.
(() => {
  const dollars = (n) => `$${n.toLocaleString("en-US")}`;
  const shortDate = (date) => wallClock(date, { month: "short", day: "numeric" });
  const DAY = 24 * 60 * 60 * 1000;
  // Days since March 1, so that seasons line up.
  const dayOfSeason = (date) => (Date.parse(date) - Date.parse(`${date.slice(0, 4)}-03-01`)) / DAY;
  const LENGTH = 306; // March 1 to December 31.
  const MONTHS = ["Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  let data;
  let chosen;
  let map; // From places().

  // Every region with its mountains, and each pass's mountains from all of them.
  async function places() {
    const regions = await Data.file("regions");
    const names = [...new Set(regions.map((r) => r.resorts))];
    const files = Object.fromEntries(await Promise.all(names.map(async (name) => [name, await Data.file(name)])));
    const passes = {};
    for (const { passes: found } of Object.values(files)) {
      for (const pass of found) {
        passes[pass.id] ??= { ...pass, areas: {} };
        Object.assign(passes[pass.id].areas, pass.areas);
      }
    }
    return { passes, regions: regions.map(({ id, name, resorts, states }) => ({ id, name,
      mountains: files[resorts].resorts.filter((r) => !states || states.includes(r.state)).map((r) => r.name) })) };
  }

  // Every season with its price rises, newest first, for the chosen pass.
  const seasons = () => data.seasons.map((s) => ({ season: s.season, steps: s.prices[chosen], last: s.last_day[chosen] }));

  // Drawn at the width it's shown, so its text stays readable on a phone.
  function timeline(width) {
    const [left, right, top, bottom, height] = [4, 62, 26, 28, 340];
    const all = seasons();
    const prices = all.flatMap((s) => s.steps.map(([, price]) => price)).filter((p) => !missing(p));
    const [low, high] = [Math.min(...prices), Math.max(...prices)];
    const x = (date) => left + (dayOfSeason(date) / LENGTH) * (width - left - right);
    const y = (price) => top + ((high - price) / (high - low)) * (height - top - bottom);
    const year = all[0].steps[0][0].slice(0, 4);
    const months = MONTHS.map((name, i) => {
      const at = x(`${year}-${String(i + 3).padStart(2, "0")}-01`);
      return [h("line", { x1: at, x2: at, y1: 0, y2: height - bottom, class: "grid" }),
        (width > 520 || i % 2 === 0) && h("text", { x: at + 4, y: height - 8, class: "quiet" }, name)];
    });

    // Names sit at the end of each line, moved apart where the lines end close together.
    const names = all.map((s) => ({ season: s.season, x: x(s.last) + 7, y: y(s.steps.at(-1)[1]) + 5 })).sort((a, b) => a.y - b.y);
    names.forEach((name, i) => { if (i) name.y = Math.max(name.y, names[i - 1].y + 17); });

    const lines = all.map(({ season, steps, last }, i) => {
      const parts = steps.map(([from, price], n) => {
        if (missing(price)) return null; // It rose then, but to an unknown price.
        const [to, next] = steps[n + 1] ?? [last, null];
        const climb = missing(next) ? "" : `V${y(next)}`;
        return h("path", { d: `M${x(from)} ${y(price)}H${x(to)}${climb}` }, h("title", null, `${season}: ${dollars(price)} from ${shortDate(from)}`));
      });
      return h("g", { class: `season-${i}` }, parts);
    });
    const labels = all[0].steps.map(([from, price], i, steps) => {
      const room = x(steps[i + 1]?.[0] ?? all[0].last) - x(from);
      return room > 38 && h("text", { x: x(from) + 2, y: y(price) - 8, class: "price" }, dollars(price));
    });
    return h("svg", { width, height, viewBox: `0 0 ${width} ${height}`, role: "img",
      "aria-label": "Price through the year for each season. The table below has the same numbers." },
    months, lines.reverse(), labels, names.map((n) => h("text", { x: n.x, y: n.y, class: n.season === all[0].season ? "price" : "quiet" }, n.season)));
  }

  function rises() {
    const all = seasons();
    const count = Math.max(...all.map((s) => s.steps.length));
    const cell = (date, price) => h("td", null, price, h("small", null, shortDate(date)));
    const row = (name, cells) => h("tr", null, h("th", { scope: "row" }, name), cells);
    const total = ({ steps }) => dollars(steps.at(-1)[1] - steps[0][1]);
    return h("div", { class: "scroll", tabindex: 0, role: "region", "aria-label": "Each price rise" }, h("table", null,
      h("thead", null, h("tr", null, h("td"), all.map((s) => h("th", { scope: "col" }, s.season)))),
      h("tbody", null,
        Array.from({ length: count }, (_, i) => row(i ? `Rise ${i}` : "Launch", all.map(({ steps }) => (steps[i]
          ? cell(steps[i][0], missing(steps[i][1]) ? "Not found" : dollars(steps[i][1])) : h("td"))))),
        row("Last day sold", all.map((s) => h("td", null, shortDate(s.last)))),
        row("Launch to last day", all.map((s) => h("td", null, `+${total(s)}`))))));
  }

  function launches() {
    const all = [...data.seasons.map((s) => ({ season: s.season, prices: Object.fromEntries(data.passes.map((p) => [p.id, s.prices[p.id][0][1]])) })),
      ...data.earlier_launches.seasons];
    return h("div", { class: "scroll", tabindex: 0, role: "region", "aria-label": "Launch prices" }, h("table", null,
      h("thead", null, h("tr", null, h("th", { scope: "col" }, "Season"), data.passes.map((p) => h("th", { scope: "col" }, p.name.replace(" Pass", ""))))),
      h("tbody", null, all.map((s) => h("tr", null, h("th", { scope: "row" }, s.season), data.passes.map((p) => h("td", null, dollars(s.prices[p.id]))))))));
  }

  function coverage() {
    const all = data.passes.map((p) => ({ id: p.id, areas: map.passes[p.id].areas }));
    const row = (name, value) => h("tr", null, h("th", { scope: "row" }, name), all.map((p) => h("td", null, value(p))));
    const count = (test) => ({ areas }) => Object.values(areas).filter(test).length || "None";
    return h("div", { class: "scroll", tabindex: 0, role: "region", "aria-label": "What each pass covers" }, h("table", { class: "coverage" },
      h("thead", null, h("tr", null, h("td"), data.passes.map((p) => h("th", { scope: "col" }, p.name.replace(" Pass", ""))))),
      h("tbody", null,
        row("North America", count(() => true)),
        map.regions.map((r) => row(r.name, ({ areas }) => r.mountains.filter((name) => areas[name]).length || "None"))),
      h("tbody", null,
        row("With unlimited days", count((a) => a.access === "Unlimited")),
        row("With a day limit", count((a) => a.access !== "Unlimited")),
        row("With blackout dates", count((a) => a.blackouts.length)),
        row("Buddy tickets", (p) => data.buddy[p.id].tickets),
        row("Buddy discount", (p) => data.buddy[p.id].off))));
  }

  function changes() {
    const mine = data.changes.filter((c) => c.passes.includes(chosen));
    return h("dl", { class: "changes" }, mine.map((c) => h("div", null, h("dt", null, c.season),
      h("dd", null, c.text, " ", h("a", { href: c.url }, "Source")))));
  }

  const chartWidth = () => $("pass-history").querySelector(".timeline")?.clientWidth;
  function drawTimeline() {
    const width = chartWidth();
    if (width) $("pass-history").querySelector(".timeline").replaceChildren(timeline(width));
  }

  function draw() {
    const { name } = data.passes.find((p) => p.id === chosen);
    const picker = choices("Pass", data.passes.map((p) => [p.id, p.name.replace(" Pass", "")]), chosen, (id) => {
      chosen = id;
      open("compare");
    });
    const tile = (title, ...content) => h("section", { class: "tile" }, h("h2", null, title), content);
    redraw($("pass-history"),
      tile(`What each pass covers in ${data.seasons[0].season}`, coverage()),
      h("section", { class: "tile" }, h("div", { class: "tile-head" }, h("h2", null, `${name} through the year`), picker), h("div", { class: "timeline" }),
        h("p", { class: "muted" }, "The scale starts at the lowest price shown, not at zero.",
          seasons().some((s) => s.steps.some(([, price]) => missing(price))) && " A gap means the price then wasn't found.")),
      tile(`Each ${name} price`, rises()),
      h("div", { class: "column" },
        tile(`What changed on the ${name}`, changes()),
        tile("Launch prices of all four passes", launches())));
    drawTimeline();
  }

  // The address says which view is open, and which pass, so that either can be linked to.
  function open(view) {
    history.replaceState(null, "", view === "plan" ? "?view=plan" : `?pass=${chosen}`);
    redraw($("pass-views"), choices("View", [["compare", "Compare passes"], ["plan", "Plan a season"]], view, open));
    $("pass-plan").hidden = view !== "plan";
    $("pass-history").hidden = view !== "compare";
    if (view === "compare") draw();
  }

  const host = (url) => new URL(url).hostname.replace("www.", "").replace("headless.", "");
  const links = (urls) => urls.flatMap((url, i) => [i > 0 && ", ", h("a", { href: url }, host(url))]);

  Promise.all([Data.file("pass-prices"), places()]).then(async ([loaded, found]) => {
    data = loaded;
    map = found;
    const asked = new URLSearchParams(location.search).get("pass");
    const known = (id) => data.passes.some((p) => p.id === id);
    chosen = [asked, ...recall("passes", []), data.passes[0].id].find(known);
    const checked = (date) => wallClock(date, { month: "long", day: "numeric", year: "numeric" });
    $("pass-checked").textContent = checked(data.checked);
    $("pass-sources").replaceChildren(
      ...data.seasons.map((s) => h("p", null, `${s.season}: `, links(s.sources), ".")),
      h("p", null, "Ikon Session Pass: ", links(data.session.sources), "."),
      h("p", null, `Child and young adult prices, checked ${checked(data.younger.checked)}: `, links(data.younger.sources), "."),
      h("p", null, `Epic Day Pass, checked ${checked(data.day_pass.checked)}: `, links(data.day_pass.sources), "."),
      h("p", null, "Earlier launches: ", links(data.earlier_launches.sources), "."));
    $("pass-status").textContent = "";
    await Plan.start($("pass-plan"), data, map);
    open(new URLSearchParams(location.search).get("view") === "plan" ? "plan" : "compare");
    let width = chartWidth();
    addEventListener("resize", () => {
      if (!chartWidth() || chartWidth() === width) return;
      width = chartWidth();
      drawTimeline();
    });
  }).catch((error) => {
    $("pass-status").textContent = `Pass prices couldn't be loaded. Try again in a few minutes. (${error.message})`;
  });
})();
