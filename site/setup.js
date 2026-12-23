"use strict";

// The opening questions, which the two buttons at the top of the dashboard
// bring back, and the start of the page.
(() => {
  const { state, h, start, recall, remember, others, visible, setZip, nearest, regionOf, findRegion, openRegion, load } = Ski;
  const MOST_CHOICES = 6; // Towns of the same name.
  const ready = load();

  function drawPasses() {
    if ($("pass-choices").childElementCount) return;
    const families = [...new Set(state.passes.map((p) => p.family))];
    $("pass-choices").replaceChildren(...families.map((family) => {
      const option = (id, text) => Ski.h("label", null, Ski.h("input", { type: "radio", name: family, value: id }), Ski.h("span", null, text));
      return Ski.h("fieldset", null, Ski.h("legend", null, family),
        state.passes.filter((p) => p.family === family).map((p) => option(p.id, p.name)), option("", `No ${family} pass`));
    }));
  }

  // first: the visitor hasn't seen the dashboard yet, so there is nothing to go back to.
  function ask(focus, first = false) {
    drawPasses();
    for (const input of document.querySelectorAll("#pass-choices input")) {
      const inFamily = state.passes.filter((p) => p.family === input.name).some((p) => state.chosen.includes(p.id));
      input.checked = input.value ? state.chosen.includes(input.value) : !inFamily;
    }
    $("zip").value = start() ?? "";
    explain("");
    $("setup-skip").hidden = !first;
    $("setup-cancel").hidden = first;
    $("dashboard").hidden = true;
    $("setup").hidden = false;
    scrollTo(0, 0);
    (focus === "zip" ? $("zip") : focus === "pass" ? document.querySelector("#pass-choices input:checked") : $("setup-title")).focus();
  }

  // Opens on the region the visitor asked for, or the nearest one.
  function show(region) {
    $("setup").hidden = true;
    $("dashboard").hidden = false;
    $("ski").hidden = false;
    scrollTo(0, 0);
    return openRegion(region);
  }

  function explain(problem, choices = []) {
    $("zip-error").textContent = problem;
    $("zip-choices").replaceChildren(...choices.map((town) => h("button", { type: "button", onclick: () => {
      $("zip").value = town.name;
      $("setup-form").requestSubmit();
    } }, town.name)));
  }

  // How far a town is from skiing, to list Frisco, Colorado before Frisco, Texas.
  function fromSkiing({ zip }) {
    const place = state.places?.[zip.slice(0, 3)];
    if (!place) return Infinity;
    return Math.min(...state.regions.flatMap((r) => r.areas).map((a) => Math.hypot(a.lat - place[0], (a.lon - place[1]) * Math.cos(place[0] / 57.3))));
  }

  // Sets where the visitor starts. False, with the reason on the page, if that isn't clear.
  async function setStart(text) {
    explain("");
    if (text === (start() ?? "")) return true;
    const zip = Towns.zipIn(text);
    if (!text || zip) {
      if (setZip(zip)) return true;
      explain(`There's no ZIP code like ${zip}. Check the digits, or leave this empty.`);
      return false;
    }
    if (/^[\d\s-]+$/.test(text)) {
      explain("Enter a five-digit ZIP code, or a town.");
      return false;
    }
    try {
      await Towns.load();
    } catch {
      explain("Town names couldn't be loaded. Try again, or enter a ZIP code.");
      return false;
    }
    const found = Towns.find(text);
    if (found.length === 1) return setZip(found[0].zip, found[0].name);
    if (found.length) {
      const nearestFirst = found.map((town) => [fromSkiing(town), town]).sort((a, b) => a[0] - b[0]).map(([, town]) => town);
      explain(found.length > MOST_CHOICES ? "Which one? If it isn't here, add the state." : "Which one?", nearestFirst.slice(0, MOST_CHOICES));
    } else {
      explain(/\d/.test(text) ? "Add the town and state, like 100 Main St, Frisco, CO." : "There's no US town by that name. Check the spelling, or try a larger town nearby.");
    }
    return false;
  }

  let asking = false;
  $("zip").addEventListener("focus", () => Towns.load().catch(() => {})); // Ready by the time they've typed.
  $("setup-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (asking) return;
    asking = true;
    const before = state.zip;
    const clear = await setStart($("zip").value.trim());
    asking = false;
    if (!clear) {
      ($("zip-choices").querySelector("button") ?? $("zip")).focus();
      return;
    }
    state.chosen = [...document.querySelectorAll("#pass-choices input:checked")].map((input) => input.value).filter(Boolean);
    state.selected = null; // Open on the favorite or the nearest one.
    const moved = state.zip !== before;
    remember("passes", state.chosen);
    remember("zip", state.zip);
    remember("town", state.town);
    // A new ZIP code moves to its nearest region. Otherwise stay put.
    if (moved || !state.region) remember("region", nearest());
    show(recall("region", nearest()));
  });
  $("setup-skip").addEventListener("click", () => {
    remember("passes", []);
    show("colorado");
  });
  $("setup-cancel").addEventListener("click", () => show(state.region.id));
  $("edit-pass").addEventListener("click", () => ask("pass"));
  $("edit-zip").addEventListener("click", () => ask("zip"));

  ready.then(() => {
    // A shared link says which passes and mountain to show. It isn't saved over the visitor's own answers.
    const link = new URLSearchParams(location.search);
    const known = (ids) => ids.filter((id) => state.passes.some((p) => p.id === id));
    const saved = recall("passes", null);
    setZip(recall("zip", null), recall("town", null));
    state.showsOthers = recall("others", false);
    const linked = link.has("pass") || link.has("mountain");
    state.chosen = known(linked ? (link.get("pass") ?? "").split(",") : saved ?? []);
    const linkedRegion = regionOf(link.get("mountain"));
    if (linkedRegion) state.selected = link.get("mountain");
    const last = recall("region", null);
    const region = (last === "all" ? last : linkedRegion ?? last) ?? regionOf(recall("first", null)) ?? nearest();
    state.region = findRegion(region);
    state.areas = state.region.areas;
    if (linked && others().some((a) => a.name === state.selected) && !visible().some((a) => a.name === state.selected)) state.showsOthers = true;
    if (linked || saved) return show(region);
    state.region = null;
    return ask("start", true);
  }).catch((error) => {
    $("dashboard").hidden = false;
    $("ski-status").textContent = `The page couldn't load. Try again in a few minutes. (${error.message})`;
  });
})();
