"use strict";

// WMO weather codes, as documented by Open-Meteo.
const SKY = {
  0: "Clear", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
  45: "Fog", 48: "Freezing fog",
  51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle",
  56: "Light freezing drizzle", 57: "Freezing drizzle",
  61: "Light rain", 63: "Rain", 65: "Heavy rain",
  66: "Light freezing rain", 67: "Freezing rain",
  71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains",
  80: "Light showers", 81: "Showers", 82: "Heavy showers",
  85: "Light snow showers", 86: "Heavy snow showers",
  95: "Thunderstorm", 96: "Thunderstorm, hail", 99: "Thunderstorm, heavy hail",
};

const $ = (id) => document.getElementById(id);
const sky = (code) => SKY[code] ?? "Unknown";
const missing = (v) => v === null || v === undefined;
// The units the page shows. The data is always in °F and inches.
const units = { temp: "F", snow: "in" };
try {
  Object.assign(units, JSON.parse(localStorage.getItem("units")));
} catch { /* Keep the defaults. */ }

const degrees = (f, suffix = "°") => (missing(f) ? "n/a" : `${Math.round(units.temp === "C" ? (f - 32) / 1.8 : f)}${suffix}`);
// Snow, rain or depth, given in inches, as a number in the chosen unit.
const inUnit = (inches) => (units.snow === "cm" ? inches * 2.54 : inches);
function snowText(inches, digits = 1) {
  if (missing(inches)) return "n/a";
  const value = inUnit(inches);
  // Centimeters are small enough that a second decimal, or one past 10, adds nothing.
  return `${value.toFixed(units.snow === "cm" ? (digits && value < 10 ? 1 : 0) : digits)} ${units.snow}`;
}
const whole = (v, unit) => (missing(v) ? "n/a" : `${Math.round(v)}${unit}`);

// Times arrive as local wall-clock text for the place, with no offset, so they
// are read and printed as UTC to keep this computer's time zone out of it.
const wallClock = (text, options) =>
  new Date(`${text.length === 10 ? text + "T00:00" : text}Z`)
    .toLocaleString("en-US", { timeZone: "UTC", ...options });
const clock = (text) => (text ? wallClock(text, { hour: "numeric", minute: "2-digit" }) : "n/a");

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

// h("p", { class: "muted" }, "text", node) builds an element. Text is never
// read as HTML, because some of it comes from outside feeds.
const SVG_TAGS = new Set(["svg", "g", "path", "rect", "circle", "ellipse", "text", "title", "line"]);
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

// A row of buttons where one is on.
const choices = (label, options, current, pick) => h("div", { class: "choices", role: "group", "aria-label": label },
  options.map(([value, text]) => h("button", {
    "data-key": `${label}-${value}`, "aria-pressed": String(value === current), onclick: () => pick(value),
  }, text)));

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function drawUnits() {
  for (const button of document.querySelectorAll("[data-unit]")) {
    button.setAttribute("aria-pressed", String(units[button.dataset.unit] === button.value));
  }
}
for (const button of document.querySelectorAll("[data-unit]")) {
  button.addEventListener("click", () => {
    units[button.dataset.unit] = button.value;
    try {
      localStorage.setItem("units", JSON.stringify(units));
    } catch { /* The choice lasts until the page closes. */ }
    drawUnits();
    Ski.draw();
  });
}
drawUnits();
