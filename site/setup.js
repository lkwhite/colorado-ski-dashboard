"use strict";

// The opening questions, which the two buttons at the top of the dashboard
// bring back, and the start of the page.
(() => {
  const { state, recall, remember, others, visible, setZip, nearest, regionOf, findRegion, openRegion, load } = Ski;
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
    $("zip").value = state.zip ?? "";
    $("zip-error").textContent = "";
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

  $("setup-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const zip = $("zip").value.trim();
    const before = state.zip;
    const problem = zip && !/^\d{5}$/.test(zip) ? "Enter a five-digit ZIP code, or leave this empty."
      : !setZip(zip || null) && `There's no ZIP code like ${zip}. Check the digits, or leave this empty.`;
    if (problem) {
      $("zip-error").textContent = problem;
      $("zip").focus();
      return;
    }
    state.chosen = [...document.querySelectorAll("#pass-choices input:checked")].map((input) => input.value).filter(Boolean);
    state.selected = null; // Open on the favorite or the nearest one.
    const moved = state.zip !== before;
    remember("passes", state.chosen);
    remember("zip", state.zip);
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
    setZip(recall("zip", null));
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
