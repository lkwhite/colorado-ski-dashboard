"use strict";

// Turns what the visitor typed, a ZIP code, a town or an address, into a ZIP
// code. It is looked up in a file, so an address never leaves the browser.
const Towns = (() => {
  const STATES = {
    AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware",
    DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa",
    KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
    MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico",
    NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island",
    SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington",
    WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
  };
  const SHORT = { st: "saint", mt: "mount", ft: "fort" };
  const STREET = new Set(("street saint avenue ave av road rd drive dr lane ln boulevard blvd court ct way place pl circle cir "
    + "highway hwy parkway pkwy trail trl terrace ter loop square sq plaza alley").split(" "));

  // "Mt. Crested Butte" and "Mount Crested Butte" are the same, as in build/towns.py.
  const plain = (text) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’.]/g, "").split(/[^a-z0-9]+/).filter(Boolean);
  const long = (words) => words.map((word) => SHORT[word] ?? word);
  const stateNames = Object.entries(STATES).flatMap(([code, name]) => [[code, plain(name)], [code, [code.toLowerCase()]]])
    .sort((a, b) => b[1].length - a[1].length); // "West Virginia" before "Virginia".

  let index = null; // Town -> its state, name and ZIP code, for each state that has one.
  let known = {}; // Names that nearly always mean one big city, and its state.
  let loading = null;
  const load = () => (loading ??= Data.file("towns").then((data) => {
    index = new Map();
    known = data.known;
    for (const [state, towns] of Object.entries(data.states)) {
      for (const [name, zip] of Object.entries(towns)) {
        const key = long(plain(name)).join(" ");
        if (!index.has(key)) index.set(key, []);
        index.get(key).push({ name: `${name}, ${state}`, state, zip });
      }
    }
  }).catch((error) => {
    loading = null; // Try again next time.
    throw error;
  }));

  // The town that the words name, or that they end with if they start with a street.
  function match(words, state) {
    const lookUp = (some) => (index.get(some.join(" ")) ?? []).filter((town) => !state || town.state === state);
    const whole = lookUp(words);
    if (whole.length) return whole;
    const numbered = words.some((word) => /\d/.test(word));
    for (let i = 1; i < words.length; i += 1) {
      const rest = words.slice(i);
      // "1200 Broadway" is a street, not Broadway, Virginia. With a state, a town has to be there.
      if (!(numbered && state) && !words.slice(0, i).some((word) => STREET.has(word))) continue;
      if (rest.length === 1 && STREET.has(rest[0])) continue;
      const found = lookUp(rest);
      if (found.length) return found;
    }
    return [];
  }

  // Every town that the text could mean, once the names have loaded.
  function find(text) {
    const parts = text.split(",").map(plain).filter((words) => words.length);
    const country = parts.at(-1)?.join(" ");
    if (parts.length > 1 && ["usa", "us", "united states"].includes(country)) parts.pop();
    if (!parts.length) return [];
    const last = parts.at(-1);
    const [state, words] = stateNames.find(([, name]) => name.every((word, i) => last[last.length - name.length + i] === word)) ?? [];
    const attempts = [[last, null]]; // "New York" is a town as well as a state.
    if (state) {
      const left = last.slice(0, last.length - words.length);
      const town = left.length ? left : parts.at(-2);
      if (town) attempts.unshift([town, state]);
    }
    for (const [town, inState] of attempts) {
      const found = match(long(town), inState);
      const main = found.find((t) => t.state === known[long(plain(t.name.slice(0, -4))).join(" ")]);
      if (found.length) return main ? [main] : found;
    }
    return [];
  }

  const zipIn = (text) => text.match(/(?:^|[\s,])(\d{5})(?:-\d{4})?(?:,?\s*(?:usa?|united states))?$/i)?.[1] ?? null;

  return { load, find, zipIn };
})();
