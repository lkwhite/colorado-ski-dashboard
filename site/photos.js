"use strict";

// The photo behind the page, its on/off switch, and the credit each photo's
// license asks for. photos/photos.json lists the photos and their credits.
const Photos = (() => {
  const { recall, remember, h } = Ski;
  const toggle = $("photos-on");
  const picked = {}; // Mountain name -> its photo until the page is next loaded.
  let photos = [];

  // A random photo of the mountain. One with no photo of its own gets a general
  // photo, but never another mountain's, which would be misleading.
  function photoFor(area) {
    if (!picked[area]) {
      const own = photos.filter((p) => p.of === area);
      const list = own.length ? own : photos.filter((p) => ["mountains", "riders"].includes(p.of));
      picked[area] = list[Math.floor(Math.random() * list.length)];
    }
    return picked[area];
  }

  function image(photo) {
    // "trim" is the share to leave off the top, where a photo is mostly sky.
    const { trim } = photo;
    const style = trim && `top: ${(-100 * trim) / (1 - trim)}vh; height: ${100 / (1 - trim)}vh`;
    return h("img", { src: `photos/${photo.image}`, alt: "", class: "backdrop-photo", style });
  }

  function credit(photo) {
    return ["Photo, cropped: ", h("a", { href: photo.page }, photo.title), ` by ${photo.by}, `,
      photo.license_url ? h("a", { href: photo.license_url }, photo.license) : photo.license, ". Via Wikimedia Commons."];
  }

  // Called whenever the tiles are redrawn, because the photo follows the mountain.
  function draw(area) {
    const photo = toggle.checked && photos.length ? photoFor(area) : null;
    const backdrop = $("backdrop");
    // Leave the photo alone when it hasn't changed, so that it doesn't flash.
    if (backdrop.dataset.image === (photo?.image ?? "")) return;
    backdrop.dataset.image = photo?.image ?? "";
    backdrop.replaceChildren(...(photo ? [image(photo)] : []));
    document.body.classList.toggle("photo-page", Boolean(photo));
    $("photo-credit").replaceChildren(...(photo ? credit(photo) : []));
  }

  async function load() {
    try {
      photos = await (await fetch("photos/photos.json")).json();
    } catch {
      return; // The page works without photos.
    }
    Ski.draw();
  }

  toggle.checked = recall("photos", true);
  toggle.addEventListener("change", () => {
    remember("photos", toggle.checked);
    Ski.draw();
  });
  load();
  return { draw };
})();
