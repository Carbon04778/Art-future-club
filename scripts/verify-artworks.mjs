/**
 * Part 2 (Julie, Batch C): C3 artwork pages, C6 Featured in Curated
 * Collections, C7 Similar Artworks.
 *
 * Pure rules first, then the real ArtworkDetail page and the
 * FeaturedInCollections section with the demo provider.
 * Run: npm run verify:artworks
 */
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><head></head><body><div id='root'></div></body></html>", {
  url: "http://localhost/",
  pretendToBeVisual: true,
});
const { window } = dom;
globalThis.window = window;
globalThis.document = window.document;
Object.defineProperty(globalThis, "navigator", { value: window.navigator, configurable: true });
for (const k of ["HTMLElement", "Element", "Node", "File", "Blob", "Event", "MouseEvent", "SVGElement", "DOMRect"]) globalThis[k] = window[k];
window.URL.createObjectURL = () => "blob:x";
window.URL.revokeObjectURL = () => {};
globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
globalThis.ResizeObserver = window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = window.IntersectionObserver = class {
  constructor(cb) { this.cb = cb; }
  observe(el) { this.cb([{ target: el, isIntersecting: true, intersectionRatio: 1 }], this); }
  unobserve() {} disconnect() {} takeRecords() { return []; }
};
window.scrollTo = () => {};
window.matchMedia = window.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));

const React = (await import("react")).default;
const { createRoot } = await import("react-dom/client");
const { MemoryRouter, Routes, Route, useLocation } = await import("react-router-dom");
const { auth, entities } = await import("../src/api/providers/mock.js");
const A = await import("../src/lib/artworks.js");
const ArtworkDetail = (await import("../src/pages/ArtworkDetail.jsx")).default;
const FeaturedInCollections = (await import("../src/components/FeaturedInCollections.jsx")).default;

let pass = 0;
const failures = [];
const check = (n, c, d = "") => (c ? pass++ : failures.push(`${n}${d ? ` — ${d}` : ""}`));
const settle = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (cond, timeout = 10000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) { if (cond()) return true; await settle(50); }
  return cond();
};

/* ------------------------------------------------------------ addresses */
const artist = { id: "uuid-1", slug: "jane-doe" };
check("C3: address uses the work's id once it has one",
  A.artworkPath(artist, { title: "Evening Light", id: "3fa9c02b1e" }, 0) === "/artists/jane-doe/works/evening-light-3fa9c02b1e");
check("C3: before 042 the address falls back to the position",
  A.artworkPath(artist, { title: "Evening Light" }, 2) === "/artists/jane-doe/works/evening-light-i2");
check("C3: a work with no title still gets an address", A.artworkSlug({}, 0) === "artwork-i0");
const works = [{ title: "One" }, { title: "Two", id: "abc123def0" }, { title: "Three" }];
check("C3: finds a work by id even if the title changed", A.findWork(works, "old-title-abc123def0")?.index === 1);
check("C3: finds a work by position", A.findWork(works, "three-i2")?.index === 2);
check("C3: an unknown work is not found", A.findWork(works, "x-i9") === null && A.findWork(works, "x-zzz") === null);
check("C3: likes and comments keep their old key", A.legacyWorkRef(artist, 3) === "jane-doe-work-3");

/* --------------------------------------------------------- collections */
check("C5: saved portfolio work links to its artwork page",
  A.collectedWorkPath({ work_ref: "jane-doe-work-1", artist_id: "jane-doe", work_title: "Two", work_id: "abc123def0" }) === "/artists/jane-doe/works/two-abc123def0");
check("C5: saved gallery work has no artwork page", A.collectedWorkPath({ work_ref: "gallery-work-1", artist_id: "x" }) === null);
const cards = A.collectionCards(
  [{ id: "k1", name: "Abstract" }, { id: "k2", name: "Empty" }],
  [
    { collection_id: "k1", work_image_url: "/second.jpg", created_date: "2026-02-01" },
    { collection_id: "k1", work_image_url: "/first.jpg", created_date: "2026-01-01" },
    { collection_id: null, work_image_url: "/u.jpg", created_date: "2026-01-01" },
  ],
  { unsortedOf: "me" },
);
check("C5: cover is the FIRST work added", cards[0]?.cover === "/first.jpg" && cards[0].count === 2, JSON.stringify(cards[0]));
check("C5: empty collections are left out unless asked", !cards.some((k) => k.id === "k2"));
check("C5: unsorted saves get their own card", cards.at(-1)?.href === "/collections/u-me" && cards.at(-1).count === 1);

/* ------------------------------------------------------ Similar Artworks */
check("C7: medium words skip filler", JSON.stringify(A.mediumWords("Oil on canvas, mixed media")) === '["oil","canvas"]');
const me = { id: "me", discipline: "Painting", chapter: "Lagos" };
const mkA = (id, discipline, chapter, mediums) => ({
  id, discipline, chapter,
  portfolio_works: mediums.map((m, i) => ({ title: `${id}${i}`, medium: m, image_url: `/${id}${i}.jpg`, added_date: `2026-01-0${i + 1}` })),
});
const cands = [
  me,
  mkA("painter", "Painting", "Accra", ["Oil on canvas", "Oil on canvas", "Oil on canvas"]),
  mkA("photo", "Photography", "Lagos", ["Print"]),
  mkA("sculptor", "Sculpture", "Paris", ["Bronze"]),
];
const sim = A.similarArtworks(me, { title: "x", medium: "Oil on canvas" }, cands, 4);
check("C7: never shows the artist's own works", !sim.some((s) => s.artist.id === "me"));
check("C7: best match first (same discipline + medium)", sim[0]?.artist.id === "painter");
check("C7: at most two works per artist", sim.filter((s) => s.artist.id === "painter").length === 2);
check("C7: same city counts for something", sim[2]?.artist.id === "photo", sim.map((s) => s.artist.id).join());
check("C7: the rest is filled so the row is not half-empty", sim.length === 4 && sim[3].artist.id === "sculptor");
const again = A.similarArtworks(me, { title: "x", medium: "Oil on canvas" }, cands, 4);
check("C7: the same visit order every time", JSON.stringify(again.map((s) => s.work.title)) === JSON.stringify(sim.map((s) => s.work.title)));

/* ------------------------------------------------------------ fixtures */
await auth.loginViaEmailPassword("admin@artfutureclub.com", "password123");
const img = "/placeholder.svg";
const jane = await entities.ArtistProfile.create({
  display_name: "Verify Jane", slug: "verify-jane", status: "approved", discipline: "Painting", chapter: "Lagos",
  bio: "Jane paints light.", user_id: "user_verifyjane",
  portfolio_works: [
    { title: "Evening Light", medium: "Oil on canvas", dimensions: "50 x 70 cm", year: "2024", image_url: img, price: "900", available_for_sale: true, description: "Warm dusk." },
    { title: "Blue Hour", id: "b1b2b3b4b5", medium: "Oil on linen", image_url: img, sold: true, available_for_sale: true, price: "500" },
  ],
});
const other = await entities.ArtistProfile.create({
  display_name: "Verify Other", slug: "verify-other", status: "approved", discipline: "Painting", chapter: "Accra",
  portfolio_works: [{ title: "Similar Oil", medium: "Oil on canvas", image_url: img }],
});

let container;
let at = "";
function Where() { at = useLocation().pathname; return null; }
async function open(path, ready) {
  document.body.innerHTML = "<div id='root'></div>";
  container = document.getElementById("root");
  const root = createRoot(container);
  let cap = null;
  const orig = console.error;
  console.error = (...a) => { if (!cap) cap = a.map((x) => x?.message || String(x)).join(" ").slice(0, 300); };
  root.render(React.createElement(MemoryRouter, { initialEntries: [path] },
    React.createElement(Where),
    React.createElement(Routes, null,
      React.createElement(Route, { path: "/artists/:id/works/:work", element: React.createElement(ArtworkDetail) }),
      React.createElement(Route, { path: "*", element: React.createElement("p", null, "ELSEWHERE") }))));
  await until(ready);
  await settle(200);
  console.error = orig;
  return { root, cap };
}
const $ = (s) => container.querySelector(s);
const text = () => container.textContent || "";

/* ------------------------------------------------------ the artwork page */
let r = await open("/artists/verify-jane/works/evening-light-i0", () => !!$("[data-artwork-main]") && !!$("[data-similar]"));
check("C3: page opens with no errors", !r.cap, r.cap || "");
check("C3: shows the title as the heading", /Evening Light/.test($("h1")?.textContent || ""));
check("C3: links back to the artist", $("[data-artwork-artist]")?.getAttribute("href") === "/artists/verify-jane");
check("C3: shows medium, size and year", /Oil on canvas/.test($("[data-artwork-details]")?.textContent || "") && /50 x 70 cm/.test(text()) && /2024/.test(text()));
check("C3: shows the price with an enquiry button", /900/.test($("[data-work-price]")?.textContent || "") && /enquire/i.test($("[data-work-price]")?.textContent || ""));
check("C3: shows the description", /Warm dusk/.test(text()));
check("C3: About the Artist with their bio", /Jane paints light/.test($("[data-about-artist]")?.textContent || ""));
check("C3: More from the artist lists their other work", /Blue Hour/.test($("[data-more-from]")?.textContent || ""));
check("C7: Similar Artworks shows another artist's work", /Similar Oil/.test($("[data-similar]")?.textContent || ""));
check("C7: Similar never repeats this artist", !/Evening Light|Blue Hour/.test($("[data-similar]")?.textContent || ""));
check("C3: search title names the work and the artist", /Evening Light by Verify Jane/.test(document.title), document.title);
// Saatchi presentation (2026-12-18)
const crumbs = [...container.querySelectorAll("[data-breadcrumb] li")].map((li) => li.textContent.trim()).filter(Boolean);
check("Saatchi: breadcrumb Artists / artist / work", crumbs.join(" / ") === "Artists / Verify Jane / Evening Light", crumbs.join(" / "));
check("Saatchi: breadcrumb links to Artists and the artist", [...container.querySelectorAll("[data-breadcrumb] a")].map((x) => x.getAttribute("href")).join() === "/artists,/artists/verify-jane");
check("Saatchi: 'Find similar' under the picture", !!$("[data-artwork-main] [data-find-similar]") && !!container.querySelector("#similar[data-similar]"));
check("Saatchi: About the Artist is its own coloured band", /\bbg-secondary\b/.test($("[data-about-artist]")?.className || ""));
check("Saatchi: More from is one row", !!$("[data-more-from] [data-row-track]") && /overflow-x-auto/.test($("[data-more-from] [data-row-track]").className));
check("Saatchi: Similar is one row", $("[data-similar] [data-row-track]")?.querySelectorAll("[data-artwork-card]").length >= 1);
check("Saatchi: the row is named for screen readers", $("[data-similar] [data-row-track]")?.getAttribute("aria-label") === "Similar Artworks");
check("Saatchi: Artist order kept as Julie asked (About, then More from, then Similar)",
  (() => { const o = ["[data-about-artist]", "[data-more-from]", "[data-similar]"].map((q) => $(q)); return o.every(Boolean) && o[0].compareDocumentPosition(o[1]) & 4 && o[1].compareDocumentPosition(o[2]) & 4; })());
check("C3: VisualArtwork data for Google", [...document.querySelectorAll('script[type="application/ld+json"]')].some((s) => /VisualArtwork/.test(s.textContent)));
r.root.unmount();

r = await open("/artists/verify-jane/works/old-name-b1b2b3b4b5", () => !!$("[data-artwork-main]") && at.endsWith("blue-hour-b1b2b3b4b5"));
check("C3: a renamed work's old link still opens and is tidied", at === "/artists/verify-jane/works/blue-hour-b1b2b3b4b5", at);
check("C3: a sold work says sold, with no enquiry", $("[data-artwork-main] p.inline-block")?.textContent === "Sold" && /Sold/.test($("[data-artwork-main]")?.textContent || "") && !$("[data-work-price]") && !/enquire/i.test($("[data-artwork-main]")?.textContent || ""));
r.root.unmount();

r = await open(`/artists/${jane.id}/works/evening-light-i0`, () => at === "/artists/verify-jane/works/evening-light-i0");
check("C3: a link by id moves to the artist's slug", at === "/artists/verify-jane/works/evening-light-i0", at);
r.root.unmount();

r = await open("/artists/verify-jane/works/nothing-i9", () => !!$("[data-artwork-missing]"));
check("C3: an unknown work shows a friendly not-found", !!$("[data-artwork-missing]"));
r.root.unmount();
r = await open("/artists/nobody-here/works/x-i0", () => !!$("[data-artwork-missing]"));
check("C3: an unknown artist shows a friendly not-found", !!$("[data-artwork-missing]"));
r.root.unmount();

/* ----------------------------------------- C6 Featured in Curated Collections */
async function featured(a) {
  document.body.innerHTML = "<div id='root'></div>";
  container = document.getElementById("root");
  const root = createRoot(container);
  root.render(React.createElement(MemoryRouter, null, React.createElement(FeaturedInCollections, { artist: a })));
  await settle(1500);
  const out = { cards: [...container.querySelectorAll('[data-testid="featured-card"]')].map((x) => x.textContent), shown: !!$('[data-testid="featured-in"]'), row: !!$('[data-testid="featured-in"] [data-row-track] [data-testid="featured-card"]') };
  root.unmount();
  return out;
}
let f = await featured(other);
check("C6: hidden when no one has collected the artist", !f.shown);

const kOther = await entities.Collection.create({ name: "Verify Lagos Picks", user_id: "user_collector" });
const kOwn = await entities.Collection.create({ name: "Verify My Own", user_id: "user_verifyjane" });
await entities.CollectedWork.create({ user_id: "user_collector", collection_id: kOther.id, artist_id: "verify-jane", work_ref: "verify-jane-work-0", work_title: "Evening Light", work_image_url: img });
await entities.CollectedWork.create({ user_id: "user_verifyjane", collection_id: kOwn.id, artist_id: "verify-jane", work_ref: "verify-jane-work-1", work_title: "Blue Hour", work_image_url: img });
await entities.CollectedWork.create({ user_id: "user_collector", collection_id: null, artist_id: "verify-jane", work_ref: "verify-jane-work-1", work_title: "Blue Hour", work_image_url: img });
f = await featured(jane);
check("C6: shows a collection by another member that has the artist's work", f.shown && f.cards.some((t) => /Verify Lagos Picks/.test(t)), JSON.stringify(f.cards));
check("Saatchi: Featured in is one row", f.row);
check("C6: leaves out the artist's own collections", !f.cards.some((t) => /Verify My Own/.test(t)));
check("C6: unsorted saves are not a collection", f.cards.length === 1, JSON.stringify(f.cards));

/* -------------------------------------------- the profile links to the page */
const profileSrc = readFileSync(new URL("../src/pages/ArtistProfileView.jsx", import.meta.url), "utf8");
check("C3: portfolio pictures on the profile open the artwork page", /artworkPath\(profile, work, i\)/.test(profileSrc) && /data-artwork-link/.test(profileSrc));
check("042: saving from the profile also stores the work id", /workRef=\{`\$\{id\}-work-\$\{i\}`\} workId=\{work\.id\}/.test(profileSrc));
check("C6: the profile shows Featured in Curated Collections", /<FeaturedInCollections artist=\{profile\}/.test(profileSrc));
const editSrc = readFileSync(new URL("../src/pages/ArtistProfileEdit.jsx", import.meta.url), "utf8");
check("042: the artist editor keeps the ids the database gives new works", /saved\.portfolio_works/.test(editSrc) && /portfolio_works: withIds/.test(editSrc));
const appSrc = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
check("routes for artwork and collection pages", /\/artists\/:id\/works\/:work/.test(appSrc) && /\/collections\/:id/.test(appSrc));

console.log(`verify:artworks — ${pass} passed, ${failures.length} failed`);
for (const f2 of failures) console.log("  FAIL", f2);
process.exit(failures.length ? 1 : 0);
