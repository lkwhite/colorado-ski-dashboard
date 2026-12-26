"use strict";

// The planner: the visitor says how many days they'd ski at each mountain,
// and it works out what each pass, or an Epic and an Ikon pass
// together, would cover. It needs no ticket prices: it says how much tickets
// would have to cost for a pass to pay off.
const Plan = (() => {
  const EXAMPLE = [["Keystone", 2, 0], ["Breckenridge", 3, 0], ["Vail", 3, 1], ["Beaver Creek", 1, 0], ["Copper Mountain", 1, 0], ["Winter Park", 1, 1], ["Arapahoe Basin", 1, 0]];
  const dollars = (n) => `$${Math.round(n).toLocaleString("en-US")}`;
  const count = (n, one = "day") => `${n} ${one}${n === 1 ? "" : "s"}`;
  const list = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]);
  const short = (name) => name.replace(" Pass", "");
  let root;
  let prices; // pass-prices.json
  let passes; // Each pass's mountains, by id.
  let regions; // { name, mountains: [name, minutes away or null] }, the visitor's own region first.
  let showsAll = false;
  // rows: { name, days, peak }, where peak is how many of the days are on peak dates.
  let plan = { rows: [], age: "31+", basis: "launch", own: {}, ticket: null };

  // The day limits of a pass: some are for a group of mountains together, the rest for each.
  const limitsOf = ({ shared, each }) => [...shared, ...each.flatMap(({ days, mountains }) => mountains.map((name) => ({ days, mountains: [name] })))];

  // Every season pass and Ikon Session Pass, at the price for the visitor's age or their own.
  function options() {
    const { age, basis, own } = plan;
    const season = prices.seasons[0];
    const sold = [
      ...prices.passes.map(({ id, name }) => ({ key: id, id, name: short(name), single: true, limits: limitsOf(prices.limits[id]),
        price: prices.younger[id][age]?.[basis] ?? season.prices[id].at(basis === "launch" ? 0 : -1)[1] })),
      ...prices.session.days.map((s) => ({ key: `${prices.session.id}-${s.days}`, id: prices.session.id, name: `Ikon Session, ${s.days} days`,
        limits: [{ days: s.days, mountains: Object.keys(passes[prices.session.id].areas) }], price: (s.younger[age] ?? s)[basis] })),
    ];
    return sold.map((o) => ({ ...o, family: passes[o.id].family, areas: passes[o.id].areas, listed: o.price, price: own[o.key] ?? o.price }));
  }

  // An Epic Day pass without peak dates blocks Epic Local's dates, at every mountain.
  const peakDays = () => Object.values(passes["epic-local"].areas).find((a) => a.blackouts.length).blackouts;

  // The Epic Day passes that suit these days. For each group of resorts, with and without
  // peak dates, this takes the shortest pass that covers the most, then drops
  // any that another one matches for no more money.
  function dayPasses(rows) {
    const { name, child_age, groups } = prices.day_pass;
    const found = groups.flatMap((group) => ["without_peak", "with_peak"].map((peak) => {
      const blackouts = peak === "with_peak" ? [] : peakDays();
      const sizes = group[plan.age === child_age ? "child" : "adult"][peak].map((price, i) => {
        const days = i + 1;
        const mountains = [...group.mountains, ...(days >= group.partners?.from_days ? group.partners.mountains : [])];
        const option = { name: `${name}, ${count(days)}, ${group.name}${peak === "with_peak" ? ", with peak dates" : ""}`, family: "Epic", price,
          areas: Object.fromEntries(mountains.map((m) => [m, { blackouts }])), limits: [{ days, mountains }] };
        return { ...option, covered: cover(option, rows).covered };
      });
      return sizes.reduce((best, size) => (size.covered > best.covered ? size : best));
    }));
    return found.filter((o) => o.covered).sort((a, b) => a.price - b.price || b.covered - a.covered)
      .filter((o, i, all) => all.slice(0, i).every((cheaper) => cheaper.covered < o.covered));
  }

  // The days one pass covers, and why it misses any at its own mountains.
  function cover(option, rows) {
    const { areas } = option;
    const misses = [];
    const usable = {};
    for (const { name, days, peak } of rows) {
      if (!areas[name]) continue;
      const blocked = areas[name].blackouts.length ? peak : 0;
      usable[name] = days - blocked;
      if (blocked) misses.push(`${count(blocked, "peak day")} at ${name}`);
    }
    let covered = Object.values(usable).reduce((sum, n) => sum + n, 0);
    for (const limit of option.limits) {
      const names = limit.mountains.filter((name) => usable[name]);
      const over = names.reduce((sum, name) => sum + usable[name], 0) - limit.days;
      if (over <= 0) continue;
      covered -= over;
      misses.push(`${count(over)} past the ${limit.days}-day limit${names.length > 2 ? "" : ` at ${list(names)}`}`);
    }
    return { covered, misses };
  }

  // One pass, or an Epic and an Ikon pass, which have no mountain in common.
  function mix(parts, rows) {
    const found = parts.map((part) => cover(part, rows));
    const off = rows.filter((r) => r.days && !parts.some((p) => p.areas[r.name]));
    return {
      name: parts.map((p) => p.name).join(" + "),
      single: parts.length === 1 && Boolean(parts[0].single),
      price: parts.reduce((sum, p) => sum + p.price, 0),
      by: Object.fromEntries(parts.map((p, i) => [p.family, found[i].covered])),
      covered: found.reduce((sum, f) => sum + f.covered, 0),
      misses: [...found.flatMap((f) => f.misses), ...(off.length ? [`${list(off.map((r) => `${count(r.days)} at ${r.name}`))}, not on ${parts.length > 1 ? "either pass" : "this pass"}`] : [])],
    };
  }

  // Whether a mix covers the other's days and then some, not a different set of them.
  const builds = (m, other) => ["Epic", "Ikon"].every((family) => (m.by[family] ?? 0) >= (other.by[family] ?? 0));

  // Every mix that covers something, cheapest first. Each says which cheaper
  // one it builds on, if any, or which one covers as much for no more money.
  function compare(rows) {
    const all = [...options(), ...dayPasses(rows)];
    const [epic, ikon] = ["Epic", "Ikon"].map((family) => all.filter((o) => o.family === family));
    const mixes = [...all.map((o) => [o]), ...epic.flatMap((e) => ikon.map((i) => [e, i]))]
      .map((parts) => mix(parts, rows)).filter((m) => m.covered > 0)
      .sort((a, b) => a.price - b.price || b.covered - a.covered || b.single - a.single);
    const steps = []; // Each covers more days than every cheaper one.
    for (const m of mixes) {
      const best = steps.at(-1);
      if (best && m.covered <= best.covered) m.matched = best;
      else {
        m.adds = steps.findLast((step) => builds(m, step));
        steps.push(m);
      }
    }
    return mixes;
  }

  function describe(m) {
    if (m.matched) {
      const { name, covered, price } = m.matched;
      return `${name} covers ${covered > m.covered ? "more" : "as many"} days for ${price < m.price ? `${dollars(m.price - price)} less` : "the same price"}.`;
    }
    const [money, days] = m.adds ? [m.price - m.adds.price, m.covered - m.adds.covered] : [m.price, m.covered];
    if (!money) return null;
    const worth = days === 1 ? `if that day's ticket would cost more than ${dollars(money)}` : `if tickets for those days would average more than ${dollars(money / days)}`;
    return m.adds ? `${dollars(money)} more than ${m.adds.name}, for ${count(days, "more day")}. That pays off ${worth}.`
      : `Pays off ${worth}.`;
  }

  function results() {
    const rows = plan.rows.filter((r) => r.days > 0).map((r) => ({ ...r, peak: Math.min(r.peak, r.days) }));
    const total = rows.reduce((sum, r) => sum + r.days, 0);
    if (!total) return [h("p", null, "Add the mountains you'd ski and how many days at each. This then shows what each pass would cover, and what the next one up would add.")];
    const mixes = compare(rows);
    if (!mixes.length) return [h("p", null, "None of these passes covers any of those days.")];
    const shown = mixes.filter((m) => showsAll || !m.matched || m.single);
    const hidden = mixes.length - mixes.filter((m) => !m.matched || m.single).length;
    const { ticket } = plan;
    return [
      ticket > 0 && h("p", null, `With tickets only, at ${dollars(ticket)} a day: ${dollars(ticket * total)}.`),
      h("ul", { class: "mixes" }, shown.map((m) => h("li", null,
        h("div", { class: "fact" }, h("span", null, m.name), h("strong", null, dollars(m.price))),
        h("div", { class: "meter", "aria-hidden": "true" }, h("div", { style: `width: ${(100 * m.covered) / total}%` })),
        h("p", null, `Covers ${m.covered} of ${count(total)}, at ${dollars(m.price / m.covered)} a day.`,
          ticket > 0 && m.covered < total && ` With tickets for the rest: ${dollars(m.price + ticket * (total - m.covered))}.`),
        h("p", null, describe(m)),
        m.misses.length > 0 && h("p", { class: "muted" }, `Misses ${m.misses.join("; ")}.`)))),
      hidden > 0 && h("button", { class: "more", "data-key": "all-mixes", onclick: () => { showsAll = !showsAll; drawResults(); } },
        showsAll ? "Hide mixes that cost more without covering more" : `Show ${hidden} more that cost more without covering more`),
    ];
  }

  function drawResults() {
    remember("plan", plan);
    redraw(root.querySelector(".results"), ...results().filter(Boolean));
  }

  // Whole days from 0 to 200, or null while the box is empty.
  const number = (input, most = 200) => (input.value === "" ? null : Math.min(most, Math.max(0, Math.round(Number(input.value)) || 0)));

  function row(entry) {
    const field = (key, label) => h("input", { type: "number", min: 0, max: 200, inputmode: "numeric", value: entry[key], "aria-label": `${label} at ${entry.name}`,
      "data-key": `${key}-${entry.name}`,
      oninput: (event) => {
        entry[key] = number(event.target) ?? 0;
        drawResults();
      },
      // Once a number is finished, show it as it was read, with no more peak days than days.
      onchange: (event) => {
        entry.peak = Math.min(entry.peak, entry.days);
        const [days, peak] = event.target.closest("li").querySelectorAll("input");
        [days.value, peak.value] = [entry.days, entry.peak];
        drawResults();
      } });
    return h("li", { class: "plan-row" }, h("span", null, entry.name), field("days", "Days"), field("peak", "Peak days"),
      h("button", { "aria-label": `Remove ${entry.name}`, onclick: () => {
        plan.rows = plan.rows.filter((r) => r !== entry);
        draw();
        root.querySelector("select").focus();
      } }, "×"));
  }

  // "Epic Local blocks Nov 27–28 and Jan 16 at 8 of its 37 mountains."
  function peakDates(id) {
    const { areas } = passes[id];
    const blocked = Object.keys(areas).filter((name) => areas[name].blackouts.length);
    const day = (date, month = true) => wallClock(date, { ...(month && { month: "short" }), day: "numeric" });
    const dates = areas[blocked[0]].blackouts.map(([from, to]) => (from === to ? day(from) : `${day(from)}\u2060–\u2060${day(to, from.slice(0, 7) !== to.slice(0, 7))}`));
    return `${short(passes[id].name)} blocks ${list(dates)} at ${blocked.length === Object.keys(areas).length ? "every mountain" : `${blocked.length} of its ${Object.keys(areas).length} mountains`}.`;
  }

  const setOwn = (key, value) => {
    if (value === null) delete plan.own[key];
    else plan.own[key] = value;
    drawResults();
  };

  function draw() {
    const { season } = prices.seasons[0];
    const left = regions.map((r) => ({ ...r, mountains: r.mountains.filter(([name]) => !plan.rows.some((row) => row.name === name)) }));
    const wasOpen = new Set([...root.querySelectorAll("details[open]")].map((d) => d.dataset.name));
    const details = (name, title, ...content) => h("details", { "data-name": name, open: wasOpen.has(name) }, h("summary", { "data-key": name }, title), content);
    const sold = options();
    redraw(root,
      h("section", { class: "tile" }, h("h2", null, "Your season"),
        plan.rows.length > 0 && h("div", { class: "plan-row head muted", "aria-hidden": "true" }, h("span", null, "Mountain"), h("span", null, "Days"), h("span", null, "Of those, peak")),
        plan.rows.length > 0 && h("ul", { class: "plan-rows" }, plan.rows.map(row)),
        h("select", { "aria-label": "Add a mountain", "data-key": "add", onchange: (event) => {
          plan.rows.push({ name: event.target.value, days: 1, peak: 0 });
          draw();
        } }, h("option", { value: "" }, "Add a mountain…"), left.map((r) => h("optgroup", { label: r.name },
          r.mountains.map(([name, minutes]) => h("option", { value: name }, missing(minutes) ? name : `${name} (${Math.floor(minutes / 60)} h ${minutes % 60} min)`))))),
        h("div", { class: "actions" }, plan.rows.length
          ? h("button", { "data-key": "fill", onclick: () => { plan.rows = []; draw(); } }, "Clear")
          : h("button", { "data-key": "fill", onclick: () => { plan.rows = EXAMPLE.map(([name, days, peak]) => ({ name, days, peak })); draw(); } }, "Try an example")),
        details("peak", "Which days are peak?", Object.keys(passes).filter((id) => Object.values(passes[id].areas).some((a) => a.blackouts.length)).map((id) => h("p", null, peakDates(id))),
          h("p", null, `${prices.day_pass.name} without peak dates blocks Epic Local's dates at every mountain.`),
          h("p", null, "The planner counts a peak day as blocked on all of these passes, though a few dates differ.")),
        h("div", null, h("p", { class: "muted" }, "Your age"),
          choices("Your age", prices.ages, plan.age, (age) => { plan.age = age; draw(); })),
        h("div", null, h("p", { class: "muted" }, `${season} prices and access. Next season's aren't out yet. ${prices.day_pass.name} is at its summer price, which rose about 8% by December.`),
          choices("Price", [["launch", "Launch price"], ["last", "Last price"]], plan.basis, (basis) => { plan.basis = basis; draw(); })),
        details("own", "Use your own prices",
          h("p", { class: "muted" }, "For a renewal, military or group price. Enter 0 for a pass you already have."),
          sold.map((o) => h("label", { class: "own" }, o.name, h("input", { type: "number", min: 0, inputmode: "numeric", value: plan.own[o.key] ?? "",
            placeholder: dollars(o.listed), "data-key": `own-${o.key}`, oninput: (event) => setOwn(o.key, number(event.target, 9999)) })))),
        details("ticket", "Add a ticket price",
          h("label", { class: "own" }, "What you'd pay for a day's ticket, on average", h("input", { type: "number", min: 0, inputmode: "numeric", value: plan.ticket ?? "",
            "data-key": "ticket-price", oninput: (event) => { plan.ticket = number(event.target, 9999); drawResults(); } })))),
      h("section", { class: "tile" }, h("h2", null, "What each pass would cover"), h("div", { class: "results" })));
    drawResults();
  }

  // The visitor's nearest region, and the minutes to each of its mountains.
  async function near() {
    const zip = recall("zip", null);
    if (!zip) return { region: "colorado", minutes: new Map() };
    const file = (name) => Data.file(name).catch(() => null);
    const area = zip.slice(0, 3);
    const region = (await file("places"))?.[area]?.[2] ?? "colorado";
    const exact = region === "colorado" ? await file("drives") : null;
    const drives = exact?.zips[zip] ? exact : await file(`far-${region}`);
    const found = drives === exact ? exact?.zips[zip][2] : drives?.areas[area];
    return { region, minutes: new Map(found && drives.resorts.map((name, i) => [name, found[i]?.[0]])) };
  }

  async function start(node, loaded, places) {
    root = node;
    prices = loaded;
    passes = places.passes;
    const { region, minutes } = await near();
    regions = places.regions.map((r) => ({ ...r, mountains: r.mountains.map((name) => [name, minutes.get(name) ?? null])
      .sort((a, b) => (a[1] ?? 1e6) - (b[1] ?? 1e6) || a[0].localeCompare(b[0])) }))
      .sort((a, b) => (b.id === region) - (a.id === region));
    plan = { ...plan, ...recall("plan", {}) };
    if (!prices.ages.some(([id]) => id === plan.age)) plan.age = "31+";
    plan.rows = plan.rows.filter((r) => places.regions.some((place) => place.mountains.includes(r.name)));
    draw();
  }

  return { start };
})();
