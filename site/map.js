"use strict";

// The map tile: a stake at each mountain, as tall as its snow. It zooms to fit
// the mountains on the visitor's passes, the selected one and where they start.
const SkiMap = (() => {
  const { state, home, mine, visible, dayOf, feet, shortDate, snowOver, h, choices, select } = Ski;

  // Simplified roads, as latitude and longitude.
  const ROADS = {
    "I-70": [[39.74, -104.7], [39.76, -104.92], [39.71, -105.25], [39.74, -105.5], [39.7, -105.75], [39.68, -105.92], [39.63, -106.07],
      [39.57, -106.1], [39.5, -106.15], [39.53, -106.22], [39.64, -106.37], [39.63, -106.52], [39.65, -106.83], [39.57, -107.0],
      [39.55, -107.32], [39.53, -107.75], [39.33, -108.2], [39.11, -108.35], [39.09, -108.6]],
    "I-25": [[40.6, -105.0], [40.1, -104.98], [39.76, -104.98], [39.4, -104.87], [38.83, -104.83], [38.26, -104.62], [37.62, -104.78]],
    "US 40": [[39.76, -105.68], [39.8, -105.78], [39.92, -105.79], [40.08, -105.93], [40.06, -106.39], [40.38, -106.6], [40.48, -106.83], [40.5, -107.27]],
    "CO 9": [[39.48, -106.05], [39.57, -106.1], [39.63, -106.07], [39.88, -106.28], [40.06, -106.39]],
    "US 6": [[39.63, -106.07], [39.6, -105.94], [39.66, -105.88], [39.68, -105.9]],
    "CO 91": [[39.5, -106.15], [39.37, -106.19], [39.25, -106.29]],
    "US 24": [[39.6, -106.44], [39.36, -106.31], [39.25, -106.29], [38.84, -106.13]],
    "CO 82": [[39.55, -107.32], [39.4, -107.21], [39.37, -107.03], [39.19, -106.82]],
    "CO 119": [[40.01, -105.27], [39.96, -105.51]],
    "CO 103": [[39.74, -105.52], [39.66, -105.6], [39.68, -105.49], [39.65, -105.33]],
    "US 285": [[39.76, -104.92], [39.63, -105.2], [39.45, -105.55], [39.41, -105.76], [39.22, -106.0], [38.84, -106.13], [38.52, -106.08],
      [38.09, -106.14], [37.58, -106.15]],
    "US 50": [[38.44, -105.24], [38.52, -106.0], [38.5, -106.33], [38.54, -106.93], [38.46, -107.33], [38.48, -107.88], [38.74, -108.07], [39.06, -108.55]],
    "CO 135": [[38.54, -106.93], [38.87, -106.98]],
    "CO 65": [[39.18, -108.27], [39.05, -108.1], [38.79, -107.99]],
    "US 550": [[38.48, -107.88], [38.15, -107.75], [38.02, -107.67], [37.81, -107.66], [37.63, -107.81], [37.28, -107.88]],
    "CO 145": [[38.15, -107.75], [38.13, -107.95], [37.95, -107.88], [37.94, -107.82]],
    "US 160": [[37.47, -105.87], [37.58, -106.15], [37.68, -106.35], [37.47, -106.8], [37.27, -107.01], [37.28, -107.88]],
  };
  const DENVER = [39.74, -104.99];
  const [WIDTH, HEIGHT] = [360, 330];
  const MARGIN = { left: 34, right: 34, top: 62, bottom: 26 };
  // Height of the tallest stake, half its width, and the size of its foot. All regions need them small.
  const STAKE = { height: 40, half: 4, foot: [7, 3] };
  const SMALL = { height: 26, half: 2.5, foot: [4, 2] };

  // Web Mercator, so that the shape of the state looks right.
  const project = ([lat, lon]) => [(lon * Math.PI) / 180, -Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))];

  // Zooms no closer than about four degrees across, for a mountain on its own.
  function fit(points) {
    const [xs, ys] = [0, 1].map((axis) => points.map((p) => project(p)[axis]));
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const room = [WIDTH - MARGIN.left - MARGIN.right, HEIGHT - MARGIN.top - MARGIN.bottom];
    const scale = Math.min(4000, room[0] / (right - left), room[1] / (bottom - top));
    return (point) => {
      const [x, y] = project(point);
      return [MARGIN.left + room[0] / 2 + (x - (left + right) / 2) * scale, MARGIN.top + room[1] / 2 + (y - (top + bottom) / 2) * scale];
    };
  }

  // State and province borders, for the regions without roads to draw.
  let borders = null;
  function outlines(at, region) {
    if (!borders) {
      borders = {}; // Only ask once.
      Data.file("outlines").then((data) => { borders = data; Ski.draw(); }).catch(() => {});
    }
    return (borders.regions?.[region] ?? []).flatMap((code) => borders.outlines[code]).map((ring) =>
      h("path", { d: `M${ring.map((p) => at(p).map((v) => v.toFixed(1)).join(" ")).join("L")}Z`, class: "border" }));
  }

  const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

  // Tries each side of a stake in turn, and leaves the label off if none is free, unless it must show.
  function place(x, y, tall, name, amount, taken, must) {
    const width = Math.max(name.length * 6.4, amount.length * 7.6) + 4;
    const middle = y - tall / 2;
    const above = ["middle", x, y - tall - 20];
    const spots = [["start", x + 9, middle + 1], ["end", x - 9, middle + 1], above, ["middle", x, y + 18]];
    if (must) spots.unshift(above);
    for (const [anchor, labelX, labelY] of spots) {
      const left = labelX - { start: 0, middle: width / 2, end: width }[anchor];
      const box = { left, right: left + width, top: labelY - 13, bottom: labelY + 17 };
      if (box.left < 0 || box.right > WIDTH || box.top < 0 || box.bottom > HEIGHT) continue;
      if (!must && taken.some((other) => overlaps(box, other))) continue;
      taken.push(box);
      return { anchor, x: labelX, y: labelY, box };
    }
    return null;
  }

  function tile(days, period, chosenLayer, setLayer) {
    const chosen = visible().find((a) => a.name === state.selected);
    const layer = chosen.abroad ? "forecast" : chosenLayer; // The only one with numbers there.
    // With all regions, a map of the world would be too small to read. It shows North America, or the region abroad.
    const nearby = (a) => (chosen.abroad ? a.region === chosen.region : !a.abroad);
    const areas = visible().filter(nearby);
    const colorado = state.region.id === "colorado";
    const all = Boolean(state.region.parts) && !chosen.abroad;
    const { height, half, foot } = all ? SMALL : STAKE;
    // Where few mountains have a snow station, the depth is the resorts' own.
    const has = (get) => areas.filter((a) => !missing(get(a))).length;
    const station = (a) => a.snow_depth?.inches;
    const resort = (a) => a.report?.base_in;
    const depth = has(resort) > has(station) && !colorado ? resort : station;
    // What each choice shows, and the least that fills a stake.
    const { title, value, digits, least } = {
      depth: { title: "Snow depth", value: depth, digits: 0, least: 30 },
      fresh: { title: "New snow, last 24 hours", value: (a) => a.report?.last_24h_in, digits: 0, least: 12 },
      forecast: { title: `Snow forecast, ${period}`, value: (a) => snowOver(a, days), digits: 1, least: 12 },
    }[layer];
    const text = (a) => snowText(value(a), digits);
    const most = Math.max(least, ...areas.map((a) => value(a) ?? 0));
    // A start far outside the region would shrink the mountains to a dot, so it's left off.
    const from = home()?.point;
    const around = (axis) => areas.map((a) => [a.lat, a.lon][axis]);
    const start = !all && from && [0, 1].every((axis) => from[axis] > Math.min(...around(axis)) - 3 && from[axis] < Math.max(...around(axis)) + 3) ? from : null;
    const mark = start ?? (colorado ? DENVER : null);
    const at = fit([...(mark ? [mark] : []), ...[chosen, ...mine().filter(nearby)].map((a) => [a.lat, a.lon])]);

    const drawing = !colorado ? outlines(at, chosen.abroad ? chosen.region : state.region.id) : Object.keys(ROADS).sort((a, b) => chosen.roads.includes(a) - chosen.roads.includes(b)).map((name) =>
      h("path", { d: `M${ROADS[name].map((p) => at(p).map((v) => v.toFixed(1)).join(" ")).join("L")}`, class: chosen.roads.includes(name) ? "route mine" : "route" }));

    const stakes = areas.map((area) => {
      const [x, y] = at([area.lat, area.lon]);
      return { area, x, y, tall: missing(value(area)) ? 2 : Math.max(2, (height * value(area)) / most) };
    }).filter(({ x, y }) => x > 8 && x < WIDTH - 8 && y > 0 && y < HEIGHT - 4);
    const [homeX, homeY] = mark ? at(mark) : [-99, -99];
    const taken = stakes.map(({ x, y, tall }) => ({ left: x - half, right: x + half, top: y - tall, bottom: y + foot[1] }));
    taken.push({ left: homeX - 24, right: homeX + 24, top: homeY - 24, bottom: homeY + 7 });
    if (mark) drawing.push(h("rect", { x: homeX - 6, y: homeY - 6, width: 12, height: 12, rx: 2, class: "home" }),
      h("text", { x: homeX, y: homeY - 11, "text-anchor": "middle" }, start ? (home().about ? `${state.zip.slice(0, 3)}xx` : state.zip) : "Denver"));

    // The selected mountain and the visitor's own get their labels first, and those without a number last.
    // With all regions there isn't room for most labels, so they go to the tallest stakes.
    const rank = ({ area }) => (area === chosen ? 0 : all ? 1 + 1 / (1 + (value(area) ?? -0.5)) : (area.pass ? 1 : area.families.length ? 2 : 3) + (missing(value(area)) ? 3 : 0));
    const over = []; // Labels, and the selected stake, go over the other stakes.
    const buttons = [...stakes].sort((a, b) => rank(a) - rank(b)).map(({ area, x, y, tall }) => {
      const none = missing(value(area)); // An empty ring, so that it doesn't look like 0.
      const mark = `stake${area === chosen ? " mine" : ""}${none ? " none" : ""}`;
      const label = !(all && none && area !== chosen) && place(x, y, tall, area.name, text(area), taken, area === chosen);
      (area === chosen ? over : drawing).push(!none && h("rect", { x: x - half, y: y - tall, width: 2 * half, height: tall, rx: 2, class: mark }), h("ellipse", { cx: x, cy: y, rx: foot[0], ry: foot[1], class: mark }));
      over.push(
        label && h("text", { x: label.x, y: label.y, "text-anchor": label.anchor, class: "amount" }, text(area)),
        label && h("text", { x: label.x, y: label.y + 14, "text-anchor": label.anchor, class: "small" }, area.name));
      // The button covers the stake and its label.
      const boxes = [{ left: x - 12, right: x + 12, top: Math.min(y - tall, y - 18), bottom: y + 6 }, ...(label ? [label.box] : [])];
      const [left, top] = ["left", "top"].map((side) => Math.min(...boxes.map((b) => b[side])));
      const [right, bottom] = ["right", "bottom"].map((side) => Math.max(...boxes.map((b) => b[side])));
      const share = (part, all) => `${((100 * part) / all).toFixed(2)}%`;
      return h("button", { "data-key": `map-${area.name}`, "aria-pressed": String(area === chosen), "aria-label": `${area.name}, ${text(area)}`, title: `${area.name}, ${text(area)}`,
        onclick: () => select(area.name),
        style: `left: ${share(left, WIDTH)}; top: ${share(top, HEIGHT)}; width: ${share(right - left, WIDTH)}; height: ${share(bottom - top, HEIGHT)}` });
    });

    drawing.push(...over);

    const { station: near } = chosen;
    const gusts = days.map((d) => dayOf(chosen, d)?.gust_mph).filter((v) => !missing(v));
    const note = layer === "depth"
      ? depth === resort ? `${chosen.name}: ${text(chosen)}. The resorts' own base depth.` : !near ? `There's no federal snow station near ${chosen.name}.` : `${chosen.name}: ${text(chosen)} at ${near.name}, ${feet(near.elevation_ft)}${chosen.snow_depth ? `, ${shortDate(chosen.snow_depth.date)}` : ""}. Measured at federal snow stations, not the resorts' own base depth.`
      : layer === "fresh" ? `${chosen.name}: ${missing(value(chosen)) ? "no report" : `${text(chosen)}, reported ${shortDate(chosen.report.date)}`}.`
      : `${chosen.name}: ${text(chosen)}${gusts.length ? `, gusts to ${Math.round(Math.max(...gusts))} mph` : ""}. Forecast for ${period}, following the forecast length.`;
    return h("section", { class: "tile map", "aria-label": "Map" },
      h("div", { class: "tile-head" }, h("h2", null, title),
        !chosen.abroad && choices("Map shows", [["depth", "Depth"], ["fresh", "Last 24 h"], ["forecast", "Forecast"]], layer, setLayer)),
      h("div", { class: "map-area" }, h("svg", { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, "aria-hidden": "true" }, drawing), buttons),
      h("p", { class: "muted" }, note));
  }

  return { tile };
})();
