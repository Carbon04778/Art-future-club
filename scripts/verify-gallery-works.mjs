/**
 * Editing and removing a gallery's works.
 *
 * GalleryWork.update and GalleryWork.delete had never been called anywhere in
 * the app — confirmed against every commit in the repository. A gallery could
 * add a piece and then never touch it again: the wrong image, a typo in the
 * price, or a work that had since sold were all permanent.
 *
 * This drives the real page: open a gallery as its owner, edit a work, remove
 * a work, and confirm a visitor can do neither.
 *
 * Run: npm run verify:gallery-works
 */

import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
  url: "http://localhost/",
  pretendToBeVisual: true,
});
const { window } = dom;
globalThis.window = window;
globalThis.document = window.document;
Object.defineProperty(globalThis, "navigator", { value: window.navigator, configurable: true });
for (const k of ["HTMLElement","Element","Node","File","Blob","Event","MouseEvent","SVGElement","DOMRect"]) globalThis[k] = window[k];
window.URL.createObjectURL = () => "blob:x";
window.URL.revokeObjectURL = () => {};
globalThis.URL.createObjectURL = () => "blob:x";
globalThis.URL.revokeObjectURL = () => {};
globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
globalThis.ResizeObserver = window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = window.IntersectionObserver = class {
  constructor(cb) { this.cb = cb; }
  observe(el) { this.cb([{ target: el, isIntersecting: true, intersectionRatio: 1 }], this); }
  unobserve() {} disconnect() {} takeRecords() { return []; }
};
window.scrollTo = () => {};

const React = (await import("react")).default;
const { createRoot } = await import("react-dom/client");
const { MemoryRouter, Routes, Route } = await import("react-router-dom");
const { auth, entities } = await import("../src/api/providers/mock.js");
const GalleryProfile = (await import("../src/pages/GalleryProfile.jsx")).default;

let pass = 0;
const failures = [];
const check = (n, c, d = "") => (c ? pass++ : failures.push(`${n}${d ? ` — ${d}` : ""}`));
const settle = (ms) => new Promise((r) => setTimeout(r, ms));

/*
 * Waits for something to appear rather than for a fixed time.
 *
 * A flat `settle(1400)` is a guess about how long a render takes, and it was
 * wrong whenever the machine was busy: this file passed on its own and failed
 * inside verify:all, where a build had just run. A flaky gate is worse than a
 * slow one — it teaches you to re-run until green.
 *
 * Polls until the condition holds, then returns immediately. The timeout is
 * the failure case, not the normal path, so it can be generous without
 * slowing anything down.
 */
const until = async (condition, timeout = 8000, step = 50) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (condition()) return true;
    await settle(step);
  }
  return condition();
};

/* ------------------------------------------------------------- fixtures */
await auth.loginViaEmailPassword("admin@artfutureclub.com", "password123");
const gallery = await entities.CollectorProfile.create({
  display_name: "Editable Gallery", type: "Museum", user_id: "user_gowner",
  based_in: "Hong Kong", bio: "b", avatar_url: "/images/placeholder.webp",
  status: "approved",
});
const work = await entities.GalleryWork.create({
  gallery_id: gallery.id, artist_id: "user_gowner", artist_name: "Someone",
  title: "Wrong Title", year: "2024", medium: "Oil", dimensions: "50 x 40 cm",
  description: "d", image_url: "/images/placeholder.webp",
  available_for_sale: true, price: "1,000", currency: "USD", tags: [],
});
const keeper = await entities.GalleryWork.create({
  gallery_id: gallery.id, artist_id: "user_gowner", artist_name: "Someone",
  title: "Keep This One", image_url: "/images/placeholder.webp",
});

let container;
async function open(as) {
  window.localStorage.removeItem("afc_mock_session_v1");
  if (as) await auth.loginViaEmailPassword(as, "password123");
  document.body.innerHTML = "<div id='root'></div>";
  container = document.getElementById("root");
  const root = createRoot(container);
  let cap = null;
  const orig = console.error;
  console.error = (...a) => { if (!cap) cap = a.map((x) => x?.message || String(x)).join(" ").slice(0, 300); };
  root.render(
    React.createElement(MemoryRouter, { initialEntries: [`/gallery/${gallery.id}`] },
      React.createElement(Routes, null,
        React.createElement(Route, { path: "/gallery/:id", element: React.createElement(GalleryProfile) })))
  );
  // The gallery and its works have to load before anything can be asserted.
  await until(() => (container.textContent || "").includes("Wrong Title"));
  await settle(200);
  console.error = orig;
  return cap;
}
const text = () => container.textContent || "";
const buttons = (label) => [...container.querySelectorAll("button")].filter((b) => b.textContent.trim() === label);
const click = (el) => el?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
const setInput = (el, v) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  setter.call(el, v);
  el.dispatchEvent(new window.Event("input", { bubbles: true }));
};

/* ------------------------------------------------- a visitor may do neither */
let cap = await open(null);
check("the gallery page opens for a visitor", !cap, cap || "");
check("the works are listed", text().includes("Wrong Title"));
check("a visitor sees no Edit control", buttons("Edit").length === 0, `${buttons("Edit").length} found`);
check("a visitor sees no Delete control", buttons("Delete").length === 0, `${buttons("Delete").length} found`);

/* ------------------------------------------------------ the owner may edit */
cap = await open("gowner@example.com");
check("the gallery page opens for its owner", !cap, cap || "");
// The mock derives the user id from the email, so this must match user_gowner.
check("the owner is recognised", buttons("Edit").length > 0,
  `${buttons("Edit").length} Edit controls`);

if (buttons("Edit").length) {
  click(buttons("Edit")[0]);
  await settle(600);
  check("the Edit Work modal opens", text().includes("Edit Work"), text().slice(0, 160));
  check("it is pre-filled with the existing work",
    [...container.querySelectorAll("input")].some((i) => i.value === "Wrong Title"));
  check("the image is NOT required when editing",
    [...container.querySelectorAll('input[type="file"]')].every((i) => !i.required));

  const titleBox = [...container.querySelectorAll("input")].find((i) => i.value === "Wrong Title");
  setInput(titleBox, "Corrected Title");
  await settle(200);
  const save = [...container.querySelectorAll("button")].find((b) => /Save Changes/i.test(b.textContent));
  check("there is a Save Changes button", !!save);
  click(save);
  await settle(1200);

  const saved = await entities.GalleryWork.get(work.id);
  check("the edit was written to the record", saved.title === "Corrected Title", saved.title);
  check("the existing image was kept, not blanked",
    saved.image_url === "/images/placeholder.webp", String(saved.image_url));
  check("the price survived the edit", saved.price === "1,000", String(saved.price));
}

/* ---------------------------------------------------- and may delete, twice */
cap = await open("gowner@example.com");
const del = buttons("Delete");
check("a Delete control is present for the owner", del.length > 0, `${del.length}`);
if (del.length) {
  click(del[0]);
  await settle(400);
  check("one click only ARMS the delete", text().includes("Confirm delete"), text().slice(0, 140));
  const stillThere = await entities.GalleryWork.filter({ gallery_id: gallery.id });
  check("nothing was removed by the first click", stillThere.length === 2, `${stillThere.length} works`);

  const confirm = [...container.querySelectorAll("button")].find((b) => /Confirm delete/i.test(b.textContent));
  click(confirm);
  await settle(1200);
  const after = await entities.GalleryWork.filter({ gallery_id: gallery.id });
  check("the second click removed exactly one work", after.length === 1, `${after.length} works left`);
  check("it removed the right one", after[0]?.title === "Keep This One" || after[0]?.id === keeper.id,
    after.map((w) => w.title).join(", "));
}

/* ------------------------------------- C1: a GALLERY lists represented artists */
// A gallery (type "Gallery") shows "Represented Artists" instead of "Works";
// venues (the Museum above) keep Works. Cards link to the artist profiles.
const { inGalleryOrder, representedIds } = await import("../src/components/gallery/RepresentedArtists.jsx");
check("representedIds copes with a missing column", representedIds({}).length === 0 && representedIds(null).length === 0);
check("inGalleryOrder keeps the gallery order and drops unknown ids",
  inGalleryOrder(["b", "x", "a"], [{ id: "a" }, { id: "b" }]).map((a) => a.id).join() === "b,a");

window.localStorage.removeItem("afc_mock_session_v1");
await auth.loginViaEmailPassword("admin@artfutureclub.com", "password123");
const artA = await entities.ArtistProfile.create({ display_name: "Zelda Represented", discipline: "Painting", based_in: "Hong Kong", status: "approved", slug: "zelda-represented",
  portfolio_works: [1, 2, 3, 4].map((n) => ({ title: `W${n}`, image_url: "/images/placeholder.webp" })) });
const artB = await entities.ArtistProfile.create({ display_name: "Amos Represented", discipline: "Sculpture", based_in: "London", status: "approved", slug: "amos-represented" });
const artHidden = await entities.ArtistProfile.create({ display_name: "Pending Represented", discipline: "Drawing", status: "pending" });
const artNew = await entities.ArtistProfile.create({ display_name: "Quill Searchable", discipline: "Photography", based_in: "Milano", status: "approved", slug: "quill-searchable" });
const repGallery = await entities.CollectorProfile.create({
  display_name: "Representing Gallery", type: "Gallery", user_id: "user_rowner",
  based_in: "Hong Kong", bio: "b", status: "approved",
  represented_artist_ids: [artA.id, artHidden.id, artB.id],
});

async function openRep(as, waitFor = "Represented Artists") {
  window.localStorage.removeItem("afc_mock_session_v1");
  if (as) await auth.loginViaEmailPassword(as, "password123");
  document.body.innerHTML = "<div id='root'></div>";
  container = document.getElementById("root");
  const root = createRoot(container);
  let errCap = null;
  const orig = console.error;
  console.error = (...a) => { if (!errCap) errCap = a.map((x) => x?.message || String(x)).join(" ").slice(0, 300); };
  root.render(
    React.createElement(MemoryRouter, { initialEntries: [`/gallery/${repGallery.id}`] },
      React.createElement(Routes, null,
        React.createElement(Route, { path: "/gallery/:id", element: React.createElement(GalleryProfile) })))
  );
  await until(() => (container.textContent || "").includes(waitFor));
  await settle(300);
  console.error = orig;
  return errCap;
}
const cards = () => [...container.querySelectorAll("[data-represented-artist]")];

cap = await openRep(null, "Zelda Represented");
check("C1: a gallery page opens for a visitor", !cap, cap || "");
check("C1: the section is called Represented Artists", text().includes("Represented Artists"));
check("C1: a gallery has no Works section any more", ![...container.querySelectorAll("h2")].some((h) => h.textContent.trim() === "Works"));
check("C1: no Add Work button on a gallery", !text().includes("Add Work"));
check("C1: both published artists are shown", cards().length === 2, `${cards().length} cards`);
check("C1: in the gallery's order, not alphabetical",
  cards().map((c) => c.getAttribute("data-represented-artist")).join() === [artA.id, artB.id].join());
check("C1: an unpublished artist is not shown", !text().includes("Pending Represented"));
const hrefs = cards().map((c) => c.querySelector("a")?.getAttribute("href"));
check("C1: each card links to the artist's profile",
  hrefs[0] === "/artists/zelda-represented" && hrefs[1] === "/artists/amos-represented", hrefs.join(", "));
const zCard = cards()[0];
check("C1: card shows place and number of works", zCard?.querySelector("[data-represented-meta]")?.textContent.trim() === "Hong Kong · 4 works", zCard?.querySelector("[data-represented-meta]")?.textContent);
check("C1: card shows three small pictures of the work", zCard?.querySelectorAll("[data-represented-thumbs] img").length === 3);
check("C1: an artist with no works shows no pictures row", !cards()[1]?.querySelector("[data-represented-thumbs]"));
check("C1: the heading shows how many artists", container.querySelector("[data-represented-count]")?.textContent.trim() === "2");
check("C1: a visitor sees no Add Artist button", !container.querySelector("[data-add-represented]"));
check("C1: a visitor sees no remove buttons", !container.querySelector("[data-represented-remove]"));

cap = await openRep("rowner@example.com", "Zelda Represented");
check("C1: the gallery page opens for its owner", !cap, cap || "");
check("C1: the owner sees Add Artist", !!container.querySelector("[data-add-represented]"));
check("C1: the owner sees a remove button per artist", container.querySelectorAll("[data-represented-remove]").length === 2);

click(container.querySelector("[data-add-represented]"));
await until(() => !!container.querySelector("[data-represented-search] input"));
const searchBox = container.querySelector("[data-represented-search] input");
check("C1: Add Artist opens a search box", !!searchBox);
setInput(searchBox, "quill");
await until(() => !!container.querySelector(`[data-represented-add="${artNew.id}"]`), 15000);
check("C1: searching by name finds a published artist", !!container.querySelector(`[data-represented-add="${artNew.id}"]`), text().slice(-200));
setInput(searchBox, "represented");
await until(() => !(container.textContent || "").includes("Searching…") && !!container.querySelector("[data-represented-results]"), 15000);
await settle(400);
const offered = [...container.querySelectorAll("[data-represented-add]")].map((b) => b.getAttribute("data-represented-add"));
check("C1: artists already listed are not offered again", !offered.includes(artA.id) && !offered.includes(artB.id), offered.join());
check("C1: unpublished artists are not offered", !offered.includes(artHidden.id), offered.join());

setInput(searchBox, "quill");
await until(() => !!container.querySelector(`[data-represented-add="${artNew.id}"]`), 15000);
click(container.querySelector(`[data-represented-add="${artNew.id}"]`));
await until(() => cards().length === 3, 15000);
check("C1: adding shows the artist straight away", cards().length === 3, `${cards().length} cards`);
let saved = (await entities.CollectorProfile.filter({ id: repGallery.id }))[0];
check("C1: the addition is saved, at the end of the list",
  (saved.represented_artist_ids || []).join() === [artA.id, artHidden.id, artB.id, artNew.id].join(),
  JSON.stringify(saved.represented_artist_ids));

click(container.querySelector(`[data-represented-remove="${artA.id}"]`));
await until(() => cards().length === 2, 15000);
saved = (await entities.CollectorProfile.filter({ id: repGallery.id }))[0];
check("C1: removing takes the artist off the page", cards().length === 2 && !text().includes("Zelda Represented"));
check("C1: the removal is saved and nothing else changes",
  (saved.represented_artist_ids || []).join() === [artHidden.id, artB.id, artNew.id].join(),
  JSON.stringify(saved.represented_artist_ids));
check("C1: removing does not touch the artist's own profile",
  !!(await entities.ArtistProfile.filter({ id: artA.id }))[0]);

// A gallery with nobody listed shows a visitor nothing at all.
await entities.CollectorProfile.update(repGallery.id, { represented_artist_ids: [] });
cap = await openRep(null, "Representing Gallery");
await settle(400);
check("C1: an empty list is hidden from visitors", !text().includes("Represented Artists"));

/* ------------------------------------------------------------------ report */

console.log("");
if (failures.length) {
  console.log(`  passed: ${pass}`);
  console.log(`  FAILED: ${failures.length}\n`);
  for (const f of failures) console.log(`   ✗ ${f}`);
  console.log("");
  process.exit(1);
}
console.log(`  passed: ${pass}`);
console.log("  a gallery can correct and remove its own works\n");
process.exit(0);
