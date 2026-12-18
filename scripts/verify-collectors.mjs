/**
 * Verifies the Collectors work (B10 in docs/CLIENT-REQUESTS.md): collections
 * like Pinterest boards, the "Save to…" menu, the members-only Collectors
 * pages, the private switch, and the database rules (migration 029).
 *
 * Run: npm run verify:collectors
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { PAYMENTS_ENABLED } from "../src/lib/featureLimits.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const dom = new JSDOM("<!doctype html><html><head></head><body><div id='root'></div></body></html>", { url: "http://localhost/collectors", pretendToBeVisual: true });
const { window } = dom;
globalThis.window = window; globalThis.document = window.document;
Object.defineProperty(globalThis, "navigator", { value: window.navigator, configurable: true });
for (const k of ["HTMLElement", "Element", "Node", "Event", "MouseEvent", "KeyboardEvent", "SVGElement", "Image", "HTMLInputElement", "HTMLSelectElement"]) globalThis[k] = window[k];
globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
globalThis.ResizeObserver = window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
globalThis.IS_REACT_ACT_ENVIRONMENT = false;

const React = (await import("react")).default;
const { createRoot } = await import("react-dom/client");
const { MemoryRouter, Routes, Route } = await import("react-router-dom");
const { base44 } = await import("../src/api/base44Client.js");
const VT = await import("../src/lib/venueTypes.js");
const { collectorPath } = await import("../src/lib/slugs.js");
const MyCollection = (await import("../src/components/MyCollection.jsx")).default;
const CollectionPage = (await import("../src/pages/CollectionPage.jsx")).default;
const CollectButton = (await import("../src/components/CollectButton.jsx")).default;
const Collectors = (await import("../src/pages/Collectors.jsx")).default;
const CollectorPublic = (await import("../src/pages/CollectorPublic.jsx")).default;

let pass = 0;
const fails = [];
const check = (n, c, d = "") => (c ? pass++ : fails.push(`${n}${d ? ` — ${d}` : ""}`));
const tick = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (fn, ms = 2000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await tick(50); };
const c = document.getElementById("root");
const btn = (re, scope = c) => [...scope.querySelectorAll("button")].find((b) => re.test(b.textContent.trim()));
const setVal = (el, v) => { Object.getOwnPropertyDescriptor((el.tagName === "SELECT" ? window.HTMLSelectElement : window.HTMLInputElement).prototype, "value").set.call(el, v); el.dispatchEvent(new window.Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true })); };
const src = (f) => readFileSync(join(ROOT, f), "utf8");
window.confirm = () => true;

// ---- the shared rules
check("people types are collectors, curators, advisors, other", JSON.stringify(VT.PEOPLE_TYPES) === '["Collector","Curator","Advisor","Other"]');
check("no gallery, venue or Directory type is a people type", VT.COLLECTOR_TYPES.filter((t) => !VT.PEOPLE_TYPES.includes(t)).every((t) => t === "Gallery" || VT.isVenueType(t) || VT.isDirectoryType(t)));
check("a collector's page is /collectors/…", collectorPath({ slug: "jane" }) === "/collectors/jane");

// ---- an in-memory store standing in for the database
let WORKS = [], COLS = [];
const id = () => Math.random().toString(36).slice(2);
base44.entities.CollectedWork.filter = async (w) => WORKS.filter((x) => Object.entries(w).every(([k, v]) => x[k] === v));
base44.entities.CollectedWork.create = async (r) => { const x = { id: id(), ...r }; WORKS.push(x); return x; };
base44.entities.CollectedWork.delete = async (i) => { WORKS = WORKS.filter((x) => x.id !== i); };
base44.entities.CollectedWork.update = async (i, p) => { WORKS = WORKS.map((x) => (x.id === i ? { ...x, ...p } : x)); };
base44.entities.Collection.filter = async (w) => COLS.filter((x) => Object.entries(w).every(([k, v]) => x[k] === v));
base44.entities.Collection.create = async (r) => { const x = { id: id(), ...r }; COLS.push(x); return x; };
base44.entities.Collection.update = async (i, p) => { COLS = COLS.map((x) => (x.id === i ? { ...x, ...p } : x)); };
base44.entities.Collection.delete = async (i) => { COLS = COLS.filter((x) => x.id !== i); WORKS = WORKS.map((w) => (w.collection_id === i ? { ...w, collection_id: null } : w)); };

// ---- the Collect button: "Save to…"
{
  COLS = [{ id: "k1", user_id: "u", name: "Abstract" }];
  const root = createRoot(c);
  root.render(React.createElement(MemoryRouter, null, React.createElement(CollectButton, { userId: "u", artistId: "a1", artistName: "Ann", work: { title: "Blue", image_url: "/b.webp" }, workRef: "a1-work-0" })));
  await tick(150);
  check("button says Collect before anything is saved", /Collect$/.test(c.querySelector('[data-testid="collect-button"]').textContent.trim()));
  c.querySelector('[data-testid="collect-button"]').click();
  await waitFor(() => c.querySelector('[data-testid="collect-menu"]') && /Abstract/.test(c.textContent));
  check("opens 'Save to…' listing the member's collections and Unsorted", /Save to/.test(c.textContent) && /Abstract/.test(c.textContent) && /Unsorted/.test(c.textContent));
  btn(/^Abstract$/, c.querySelector('[data-testid="collect-menu"]')).click();
  await waitFor(() => WORKS.length === 1);
  check("ticking a collection saves the work into it", WORKS.length === 1 && WORKS[0].collection_id === "k1" && WORKS[0].work_title === "Blue");
  const box = c.querySelector('[data-testid="collect-menu"] input');
  setVal(box, "Wishlist");
  await tick();
  c.querySelector('[aria-label="Create collection and save"]').click();
  await waitFor(() => WORKS.length === 2);
  check("a new collection can be made from the menu, and the work saved into it", COLS.some((k) => k.name === "Wishlist") && WORKS.some((w) => w.collection_id === COLS.find((k) => k.name === "Wishlist").id));
  check("the button shows it is saved in 2 collections", /Collected \(2\)/.test(c.querySelector('[data-testid="collect-button"]').textContent));
  btn(/^Abstract/, c.querySelector('[data-testid="collect-menu"]')).click();
  await waitFor(() => WORKS.length === 1);
  check("unticking takes it out of that collection only", WORKS.length === 1 && WORKS[0].collection_id !== "k1");
  document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape" }));
  await tick();
  check("Escape closes the menu", !c.querySelector('[data-testid="collect-menu"]'));
  root.unmount();
}
{
  // signed out: sends to sign-in, no menu
  const root = createRoot(c);
  let went = "";
  root.render(React.createElement(MemoryRouter, { initialEntries: ["/x"] }, React.createElement(Routes, null,
    React.createElement(Route, { path: "/x", element: React.createElement(CollectButton, { userId: null, workRef: "w" }) }),
    React.createElement(Route, { path: "/login", element: React.createElement(() => { went = "login"; return null; }) }))));
  await tick(100);
  c.querySelector('[data-testid="collect-button"]').click();
  await tick(100);
  check("signed out: Collect goes to sign-in", went === "login");
  root.unmount();
}

// ---- the collections view (C5: compact cards on the profile, works on the collection page)
{
  COLS = [{ id: "k1", user_id: "u", name: "Abstract" }, { id: "k2", user_id: "u", name: "Prints" }, { id: "k3", user_id: "u", name: "Empty one" }];
  WORKS = [
    { id: "w0", user_id: "u", work_ref: "a-work-4", work_title: "First In", work_image_url: "/first.webp", collection_id: "k1", artist_id: "a", created_date: "2026-01-01" },
    { id: "w1", user_id: "u", work_ref: "a-work-1", work_title: "One", work_image_url: "/one.webp", collection_id: "k1", artist_id: "a", created_date: "2026-02-01", work_id: "abc123def0" },
    { id: "w2", user_id: "u", work_ref: "a-work-1", work_title: "One", work_image_url: "/one.webp", collection_id: "k2", artist_id: "a", created_date: "2026-02-02" },
    { id: "w3", user_id: "u", work_ref: "a-work-2", work_title: "Two", collection_id: null, artist_id: "a", created_date: "2026-02-03" },
  ];
  const root = createRoot(c);
  root.render(React.createElement(MemoryRouter, null, React.createElement(MyCollection, { userId: "u", isOwner: true })));
  await waitFor(() => c.querySelector('[data-testid="collection-card"]'));
  const cards = () => [...c.querySelectorAll('[data-testid="collection-card"]')];
  const names = () => cards().map((k) => k.querySelector("p").textContent.trim());
  check("C5: the profile shows one card per collection, plus Unsorted", JSON.stringify(names()) === JSON.stringify(["Abstract", "Prints", "Empty one", "Unsorted"]), names().join(" | "));
  check("C5: no saved artwork is listed on the profile itself", !c.querySelector('[data-testid="collected-work"]'));
  check("C5: the cover is the FIRST artwork added", cards()[0].querySelector("img")?.getAttribute("src")?.includes("first"), cards()[0].innerHTML.slice(0, 120));
  check("C5: each card says how many works", /2 works/.test(cards()[0].textContent) && /1 work$/.test(cards()[1].textContent.trim()));
  check("C5: a card opens the collection page", cards()[0].getAttribute("href") === "/collections/k1" && cards()[3].getAttribute("href") === "/collections/u-u");
  setVal(c.querySelector('input[aria-label="New collection name"]'), "Sculpture"); await tick();
  btn(/Create/).click(); await tick(150);
  check("a new collection can be made from the profile", COLS.some((k) => k.name === "Sculpture"));
  root.unmount();
}
{
  // a visitor: cards for collections with works only, no controls
  const root = createRoot(c);
  root.render(React.createElement(MemoryRouter, null, React.createElement(MyCollection, { userId: "u", isOwner: false })));
  await waitFor(() => c.querySelector('[data-testid="collection-card"]'));
  const n = [...c.querySelectorAll('[data-testid="collection-card"]')].map((k) => k.querySelector("p").textContent.trim());
  check("a visitor sees only collections with works in them", !n.includes("Empty one") && !n.includes("Sculpture") && n.includes("Abstract"), n.join(" | "));
  check("a visitor gets no Create box", !c.querySelector('input[aria-label="New collection name"]'));
  root.unmount();
}
{
  // the collection page, as its owner
  const realMe = base44.auth.me;
  base44.auth.me = async () => ({ id: "u", full_name: "U" });
  const root = createRoot(c);
  const page = (path) => root.render(React.createElement(MemoryRouter, { initialEntries: [path] }, React.createElement(Routes, null,
    React.createElement(Route, { path: "/collections/:id", element: React.createElement(CollectionPage) }),
    React.createElement(Route, { path: "*", element: React.createElement("p", null, "ELSEWHERE") }))));
  page("/collections/k1");
  await waitFor(() => c.querySelectorAll('[data-testid="collected-work"]').length === 2 && /In: (Abstract, Prints|Prints, Abstract)/.test(c.textContent)
    && (c.querySelector("[data-add-to]")?.options.length || 0) >= 4, 10000);
  const tiles = () => [...c.querySelectorAll('[data-testid="collected-work"]')];
  check("C5: the collection page shows all its works", tiles().length === 2 && /Abstract/.test(c.querySelector("h1")?.textContent || ""));
  const links = tiles().map((t) => t.querySelector("[data-work-link]")?.getAttribute("href"));
  check("C5: each work links to its artwork page (by position before 042)", links[0] === "/artists/a/works/first-in-i4", links.join(", "));
  check("C5: …and by the work's own id once it has one", links[1] === "/artists/a/works/one-abc123def0", links.join(", "));
  check("I2: each work says which collections it is in", /In: (Abstract, Prints|Prints, Abstract)/.test(tiles()[1].textContent), tiles()[1].textContent);
  const addTo = tiles()[0].querySelector("[data-add-to]");
  check("I2: + Add to… offers only collections it is not in", !!addTo && [...addTo.options].map((o) => o.textContent).join() === "+ Add to…,Prints,Empty one,Sculpture", addTo && [...addTo.options].map((o) => o.textContent).join());
  setVal(addTo, "k2");
  await waitFor(() => WORKS.filter((w) => w.work_ref === "a-work-4").length === 2 && !!tiles()[0]?.querySelector("[data-move-to]") && /In: .*Prints/.test(tiles()[0].textContent), 10000);
  check("I2: adding keeps it here and puts it in the other collection too", WORKS.filter((w) => w.work_ref === "a-work-4").map((w) => w.collection_id).sort().join() === "k1,k2");
  setVal(tiles()[0].querySelector("[data-move-to]"), "unsorted");
  await waitFor(() => tiles().length === 1, 10000);
  check("a work can be moved out to another collection", WORKS.find((w) => w.id === "w0").collection_id === null && tiles().length === 1);
  btn(/^Rename$/).click(); await tick();
  setVal(c.querySelector('input[aria-label="Collection name"]'), "Abstracts"); await tick();
  c.querySelector('[aria-label="Save name"]').click(); await tick(150);
  check("a collection can be renamed", COLS.find((k) => k.id === "k1").name === "Abstracts" && /Abstracts/.test(c.querySelector("h1").textContent));
  tiles()[0].querySelector('button[aria-label^="Remove"]').click(); await tick(150);
  check("removing takes it out of THIS collection only", !WORKS.some((w) => w.id === "w1") && WORKS.some((w) => w.id === "w2"));
  btn(/Delete collection/).click(); await tick(200);
  check("deleting a collection keeps its works (they go to Unsorted)", !COLS.some((k) => k.id === "k1"));
  root.unmount();
  base44.auth.me = realMe;
}
{
  // the collection page, as a visitor: works, no controls; a missing one says so
  const root = createRoot(c);
  const page = (path) => root.render(React.createElement(MemoryRouter, { initialEntries: [path] }, React.createElement(Routes, null,
    React.createElement(Route, { path: "/collections/:id", element: React.createElement(CollectionPage) }))));
  page("/collections/k2");
  await waitFor(() => c.querySelector('[data-testid="collected-work"]'), 10000);
  check("a visitor sees the works but no controls", !!c.querySelector('[data-testid="collected-work"]') && !btn(/Rename|Delete/) && !c.querySelector('button[aria-label^="Remove"]') && !c.querySelector("[data-add-to]"));
  root.unmount();
  const root2 = createRoot(c);
  root2.render(React.createElement(MemoryRouter, { initialEntries: ["/collections/nope"] }, React.createElement(Routes, null,
    React.createElement(Route, { path: "/collections/:id", element: React.createElement(CollectionPage) }))));
  await waitFor(() => c.querySelector("[data-collection-missing]"), 10000);
  check("a collection that cannot be seen says it is not available", !!c.querySelector("[data-collection-missing]"));
  root2.unmount();
}
{
  // nothing visible (e.g. a private collector): the section is not shown
  WORKS = []; COLS = [];
  const root2 = createRoot(c);
  root2.render(React.createElement(MemoryRouter, null, React.createElement(MyCollection, { userId: "x", isOwner: false })));
  await tick(300);
  check("nothing visible (e.g. a private collector): the section is not shown", !c.querySelector('[data-testid="collections"]'));
  root2.unmount();
}

// ---- the members-only pages
const PEOPLE = [
  { id: "p1", slug: "jane", display_name: "Jane", type: "Collector", based_in: "London", user_id: "uj", interests: ["Painting"] },
  { id: "p2", slug: "carl", display_name: "Carl", type: "Curator", based_in: "Hong Kong", user_id: "uc" },
  { id: "g1", slug: "gal", display_name: "Gal", type: "Gallery", user_id: "ug" },
];
base44.entities.CollectorProfile.filter = async (w) => (w.type?.$in ? PEOPLE.filter((p) => w.type.$in.includes(p.type)) : PEOPLE.filter((p) => Object.entries(w).every(([k, v]) => p[k] === v)));
base44.auth.me = async () => ({ id: "viewer" });
async function renderAt(path, access) {
  base44.auth.canSeeCollectors = async () => access;
  const root = createRoot(c);
  root.render(React.createElement(MemoryRouter, { initialEntries: [path] }, React.createElement(Routes, null,
    React.createElement(Route, { path: "/collectors", element: React.createElement(Collectors) }),
    React.createElement(Route, { path: "/collectors/:id", element: React.createElement(CollectorPublic) }))));
  await waitFor(() => /Collectors|collectors|Jane|private|connection/.test(c.textContent) && !c.querySelector(".animate-spin"));
  await tick(150);
  return root;
}
{
  const root = await renderAt("/collectors", { allowed: false });
  check(`not allowed: 'for collectors and premium members', ${PAYMENTS_ENABLED ? "with" : "no (payments paused)"} Upgrade button, no list`, !!c.querySelector('[data-testid="collectors-locked"]') && !!c.querySelector('a[href="/upgrade"]') === PAYMENTS_ENABLED && !/Jane/.test(c.textContent));
  check("…and never indexed by search engines", document.querySelector('meta[name="robots"]')?.getAttribute("content")?.includes("noindex"));
  root.unmount();
}
{
  const root = await renderAt("/collectors", { allowed: false, failed: true });
  check("check failed: says so with Try again, not 'members only'", !!c.querySelector('[data-testid="collectors-failed"]') && !c.querySelector('[data-testid="collectors-locked"]'));
  root.unmount();
}
{
  const root = await renderAt("/collectors", { allowed: true });
  const names = [...c.querySelectorAll('[data-testid="collector-card"] h3')].map((h) => h.textContent).sort();
  check("allowed: lists collectors and curators, never a gallery", JSON.stringify(names) === '["Carl","Jane"]', names.join());
  check("each card opens /collectors/…", !!c.querySelector('a[href="/collectors/jane"]'));
  const s = c.querySelector('input[placeholder^="Search"]');
  setVal(s, "painting"); await tick(150);
  check("search reaches interests", [...c.querySelectorAll('[data-testid="collector-card"] h3')].map((h) => h.textContent).join() === "Jane");
  root.unmount();
}
{
  WORKS = []; COLS = [];
  const root = await renderAt("/collectors/jane", { allowed: true });
  await waitFor(() => c.querySelector('[data-testid="collector-public"]'));
  check("a collector's page: name, type, city", /Jane/.test(c.textContent) && /Collector/.test(c.textContent) && /London/.test(c.textContent));
  root.unmount();
  const root2 = await renderAt("/collectors/gal", { allowed: true });
  await waitFor(() => c.querySelector('[data-testid="collector-unavailable"]'));
  check("a gallery is not shown as a collector", !!c.querySelector('[data-testid="collector-unavailable"]'));
  root2.unmount();
}

// ---- wiring
check("routes /collectors and /collectors/:id", /path="\/collectors" element=\{<Collectors \/>\}/.test(src("src/App.jsx")) && /path="\/collectors\/:id" element=\{<CollectorPublic \/>\}/.test(src("src/App.jsx")));
check("the menu shows 'Collectors' only to those allowed", /seesCollectors \? \[\.\.\.NAV, \{ to: "\/collectors", label: "Collectors" \}\] : NAV/.test(src("src/components/SiteHeader.jsx")));
check("collector editor: 'Make my profile private' for people types only", /isPeopleType\(form\.type\) && \([\s\S]{0,700}Make my profile private/.test(src("src/pages/CollectorProfilePage.jsx")) && /is_private: !!p\.is_private/.test(src("src/pages/CollectorProfilePage.jsx")));
check("collector's own page shows the collections view with controls", /<MyCollection userId=\{user\?\.id\} isOwner \/>/.test(src("src/pages/CollectorProfileView.jsx")));
check("provider asks the database can_see_collectors, failure = locked", /rpc\("can_see_collectors"\)/.test(src("src/api/providers/supabase.js")) && /if \(error\) return \{ allowed: false, failed: true \}/.test(src("src/api/providers/supabase.js")));
check("collector pages are not in the sitemap", !/collectors/.test(src("api/sitemap.js")));

// ---- the database file
const mig = src("supabase/migrations/029_collectors.sql");
check("029: collectors visible only to admins, premium members and collectors", /create or replace function public\.can_see_collectors\(\)[\s\S]*public\.is_admin\(\)\s*or public\.has_premium_access\(\)[\s\S]*public\.is_people_type\(c\.type\)/.test(mig));
check("029: collector profiles — private never shown; galleries/venues unchanged", /create policy collector_read[\s\S]*?\(public\.is_moderated_space\(type\) and status = 'approved'\)\s*or \(public\.is_people_type\(type\) and not is_private and public\.can_see_collectors\(\)\)/.test(mig));
check("029: saved works — was readable by anyone; now by the rule", /drop policy if exists collected_read[\s\S]*?for select using \(public\.can_see_member_collection\(user_id\)\)/.test(mig));
check("029: an artist's or gallery's collection stays public", /can_see_member_collection[\s\S]*?else true/.test(mig));
check("029: a work can only be filed in one of your own collections", (mig.match(/exists \(select 1 from public\.collection k where k\.id = collection_id and k\.user_id = auth\.uid\(\)\)/g) || []).length === 2);
check("029: deleting a collection keeps its works", /references public\.collection\(id\) on delete set null/.test(mig));
check("029: no existing row changed", !/\b(update|delete from|insert into)\b/i.test(mig.replace(/--.*$/gm, "").replace(/for (insert|update|delete)/gi, "")));
const undo = src("supabase/migrations/029_collectors.revert.sql");
check("undo keeps members' collections and choices", !/drop table|drop column/i.test(undo.replace(/--.*$/gm, "")));

// I2 (Julie 17/12): the same work in more than one collection — since C5 these tools are on the collection page.
{
  const mc = src("src/pages/CollectionPage.jsx"), cb = src("src/components/CollectButton.jsx");
  check("I2: My Collection can add a work to another collection (a new row, not a move)", /const addWork = \(w, to\)[\s\S]*?CollectedWork\.create\(\{[\s\S]*?collection_id: to === UNSORTED \? null : to/.test(mc) && /data-add-to/.test(mc));
  check("I2: adding copies the work's details and keeps it where it is", /const COPY = \["artist_id", "artist_name", "work_ref", "work_id", "work_title", "work_image_url"/.test(mc) && /works: \[rec, \.\.\.m\.works\]/.test(mc));
  check("I2: only collections it is not in yet are offered (no doubles)", /const others = mine\.collections\.filter\(\(k\) => !has\.has\(k\.id\)\)/.test(mc) && /if \(!to \|\| inCollections\(w\)\.has\(to\)\) return;/.test(mc));
  check("I2: each work says which collections it is in", /In: \{\[\.\.\.has\]\.map\(nameOf\)/.test(mc));
  check("I2: Move never makes a double either", /mine\.collections\.filter\(\(k\) => k\.id !== here && !has\.has\(k\.id\)\)/.test(mc));
  check("I2: the Collect menu says several can be ticked", /tick as many as you like/.test(cb) && /role="menuitemcheckbox"/.test(cb));
  check("I2: no rule stops a work being saved twice (one row per collection)", !/unique[^;]*work_ref|work_ref[^;]*unique/i.test(src("supabase/migrations/001_schema.sql") + src("supabase/migrations/029_collectors.sql")));
}

console.log(`verify:collectors — ${pass} passed, ${fails.length} failed`);
if (fails.length) { for (const f of fails) console.log("  ✗", f); process.exit(1); }
process.exit(0);
