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
