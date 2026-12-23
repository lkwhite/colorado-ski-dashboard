"use strict";

// Photo backgrounds: which look, which photo, and the credit each photo's
// license asks for. photos/photos.json lists the photos and their credits.
const Photos = (() => {
  const { state, recall, remember, visible, h, redraw, choices } = Ski;
  const LOOKS = [["off", "Off"], ["page", "Full page"], ["big", "Large tile"], ["every", "Every tile"]];
  const SUBJECTS = [["area", "The selected mountain"], ["mountains", "Colorado mountains"], ["riders", "Skiers and snowboarders"]];

  let look = recall("look", "page");
  let subject = recall("photo-subject", "area");
  let selected = null; // Mountain name.
  let photos = [];

  async function load() {
    try {
      photos = await (await fetch("photos/photos.json")).json();
    } catch {
      return; // No photos have been saved, so the page goes without.
    }
    Ski.draw();
  }

  // An area with no photo of its own borrows the mountains or the riders, but
  // never another area's, which would be misleading.
  function choicesFor(area) {
    const lists = [subject === "area" ? area : subject, "mountains", "riders"].map((of) => photos.filter((p) => p.of === of));
    return lists.find((list) => list.length) ?? [];
  }

  // The photo picked with "Next photo", or else one by the area's place in the
  // list, so that areas sharing a set of photos start on different ones.
  function current(area) {
    const list = choicesFor(area);
    const shared = list[0]?.of !== area;
    const start = shared ? Math.max(0, state.areas.findIndex((a) => a.name === area)) : 0;
    return list.find((p) => p.image === recall(`photo.${area}.${subject}`, null)) ?? list[start % list.length] ?? null;
  }

  function next() {
    const list = choicesFor(selected);
    remember(`photo.${selected}.${subject}`, list[(list.indexOf(current(selected)) + 1) % list.length].image);
    Ski.views.tiles();
  }

  function image(area, size, name) {
    const photo = current(area);
    return photo && h("img", { src: `photos/${photo[size]}`, alt: "", class: name });
  }

  const inBigTile = (area) => (look === "big" || look === "every" ? image(area, "image", "tile-photo") : null);
  const inSmallTile = (area) => (look === "every" ? image(area, "small", "strip-photo") : null);

  function credit(photo) {
    return h("li", null, h("a", { href: photo.page }, photo.title), ` by ${photo.by}, `,
      photo.license_url ? h("a", { href: photo.license_url }, photo.license) : photo.license);
  }

  // Called whenever the tiles are redrawn, because the photo follows the area.
  function draw(area) {
    selected = area;
    if (!photos.length) return;
    document.body.classList.toggle("photo-page", look === "page" && Boolean(current(area)));
    const backdrop = $("backdrop");
    const wanted = look === "page" ? image(area, "image", "backdrop-photo") : null;
    // "trim" is the share to leave off the top, where a photo is mostly sky.
    const trim = current(area)?.trim;
    if (wanted && trim) wanted.style.cssText = `top: ${(-100 * trim) / (1 - trim)}vh; height: ${100 / (1 - trim)}vh`;
    // Leave the photo alone when it hasn't changed, so that it doesn't flash.
    if (backdrop.firstChild?.src !== wanted?.src) backdrop.replaceChildren(...[wanted].filter(Boolean));

    const set = (change) => { change(); Ski.views.tiles(); };
    const subjects = SUBJECTS.filter(([value]) => value === "area" || photos.some((p) => p.of === value));
    redraw($("photo-controls"), ...[
      h("strong", null, "Photos"),
      choices("Photos", LOOKS, look, (value) => set(() => { look = value; remember("look", value); })),
      look !== "off" && subjects.length > 1 && h("label", null, "of ", h("select", { "data-key": "photo-subject", onchange: (event) => set(() => {
        subject = event.target.value;
        remember("photo-subject", subject);
      }) }, subjects.map(([value, text]) => h("option", { value, selected: value === subject }, text)))),
      look !== "off" && choicesFor(area).length > 1 && h("button", { "data-key": "next-photo", onclick: next }, "Next photo"),
    ].filter(Boolean));

    const areas = look === "every" ? visible().map((a) => a.name) : look === "off" ? [] : [area];
    const used = [...new Set(areas.map(current).filter(Boolean))];
    redraw($("photo-credits"), ...(used.length ? [used.length > 1 ? "Photos, cropped: " : "Photo, cropped: ",
      h("ul", null, used.map(credit)), ". Via Wikimedia Commons."] : []));
  }

  load();
  return { draw, inBigTile, inSmallTile };
})();
