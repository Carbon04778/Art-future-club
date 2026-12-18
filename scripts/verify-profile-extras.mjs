/**
 * C2 (Julie, Batch C): Follow, News and Reviews on gallery, venue and directory pages.
 *
 *
 * Drives the real page with the demo provider. Run: npm run verify:profile-extras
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

const AdminReviewQueue = (await import("../src/components/AdminReviewQueue.jsx")).default;
const { reviewSummary, reviewPayload } = await import("../src/components/gallery/ProfileReviews.jsx");
const { newsPayload } = await import("../src/components/gallery/ProfileNews.jsx");

/* ------------------------------------------------------------ pure rules */
check("summary counts approved reviews only",
  reviewSummary([{ status: "approved", rating: 5 }, { status: "approved", rating: 4 }, { status: "pending", rating: 1 }]).count === 2);
check("summary averages approved ratings (4.5)",
  reviewSummary([{ status: "approved", rating: 5 }, { status: "approved", rating: 4 }, { status: "pending", rating: 1 }]).average === 4.5);
check("a review needs a rating", !!reviewPayload({ rating: 0, body: "x" }).error);
check("a review needs text", !!reviewPayload({ rating: 4, body: "  " }).error);
check("a good review passes", reviewPayload({ rating: 4, body: " Lovely " }).row?.body === "Lovely");
check("news needs a title", !!newsPayload({ title: " " }).error);
check("news link gets https://", newsPayload({ title: "a", link_url: "gallery.com/x" }).row?.link_url === "https://gallery.com/x");
check("news rejects a bad link", !!newsPayload({ title: "a", link_url: "not a link" }).error);

/* -------------------------------------------------------------- fixtures */
await auth.loginViaEmailPassword("admin@artfutureclub.com", "password123");
const mk = (display_name, type, user_id) => entities.CollectorProfile.create({
  display_name, type, user_id, based_in: "Hong Kong", bio: "b", status: "approved",
});
const gallery = await mk("Extras Gallery", "Gallery", "user_xowner");
const museum = await mk("Extras Museum", "Museum", null);
const store = await mk("Extras Art Store", "Art Store", null);

let container;
async function open(as, listing, waitFor) {
  window.localStorage.removeItem("afc_mock_session_v1");
  if (as) await auth.loginViaEmailPassword(as, "password123");
  document.body.innerHTML = "<div id='root'></div>";
  container = document.getElementById("root");
  const root = createRoot(container);
  let cap = null;
  const orig = console.error;
  console.error = (...a) => { if (!cap) cap = a.map((x) => x?.message || String(x)).join(" ").slice(0, 300); };
  const base = listing.type === "Art Store" ? "/directory" : listing.type === "Museum" ? "/venues" : "/gallery";
  root.render(
    React.createElement(MemoryRouter, { initialEntries: [`${base}/${listing.id}`] },
      React.createElement(Routes, null,
        React.createElement(Route, { path: `${base}/:id`, element: React.createElement(GalleryProfile) }),
        React.createElement(Route, { path: "/login", element: React.createElement("p", null, "LOGIN PAGE") })))
  );
  await until(() => (container.textContent || "").includes(waitFor || listing.display_name) && !!container.querySelector("[data-profile-reviews]"));
  await settle(300);
  console.error = orig;
  return cap;
}
const text = () => container.textContent || "";
const $ = (s) => container.querySelector(s);
const click = (el) => el?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
const setVal = (el, v) => {
  const proto = el.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
  el.dispatchEvent(new window.Event("input", { bubbles: true }));
};
const submit = (form) => form?.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
const followCount = () => $("[data-profile-actions] [data-follower-count]")?.textContent.trim();

/* ------------------------------------------------------ Follow in header */
for (const l of [gallery, museum, store]) {
  const cap = await open(null, l);
  check(`${l.type}: page opens for a visitor`, !cap, cap || "");
  check(`${l.type}: Follow button at the top of the page`, !!$("[data-profile-actions] [data-follow-button]"));
  check(`${l.type}: follower count visible, even at 0`, followCount() === "0 followers", followCount());
  check(`${l.type}: News hidden from visitors while empty`, !$("[data-profile-news]"));
  check(`${l.type}: review count in the header`, $("[data-header-review-count]")?.textContent.trim() === "0 reviews");
  check(`${l.type}: Reviews section with a count`, $("[data-review-count]")?.textContent.trim() === "0 reviews");
}
click($("[data-profile-actions] [data-follow-button]"));
await until(() => text().includes("LOGIN PAGE"), 3000);
check("signed out, Follow leads to sign in", text().includes("LOGIN PAGE"));

await open("fan@example.com", museum);
click($("[data-profile-actions] [data-follow-button]"));
await until(() => followCount() === "1 follower");
check("a member follows an unclaimed venue: 1 follower", followCount() === "1 follower", followCount());
check("the button now says Following", /Following/.test($("[data-profile-actions] [data-follow-button]")?.textContent || ""));
await open("fan@example.com", museum);
check("the follow is kept after reload", /Following/.test($("[data-profile-actions] [data-follow-button]")?.textContent || "") && followCount() === "1 follower");
click($("[data-profile-actions] [data-follow-button]"));
await until(() => followCount() === "0 followers");
check("unfollow takes it back to 0", followCount() === "0 followers", followCount());

await open("xowner@example.com", gallery);
check("the owner sees no Follow button on their own page", !$("[data-profile-actions] [data-follow-button]"));
check("the owner still sees the follower count", followCount() === "0 followers", followCount());

/* ------------------------------------------------------------------ News */
check("the owner sees the News section", !!$("[data-profile-news]"));
click($("[data-news-add]"));
await until(() => !!$("[data-news-form]"));
setVal($("[data-news-form] input[aria-label='News title']"), "Winter opening hours");
setVal($("[data-news-form] textarea"), "Closed 24–26 December.");
setVal($("[data-news-form] input[aria-label='News link']"), "extras.example.com/hours");
submit($("[data-news-form]"));
await until(() => !!$("[data-news-post]"));
check("the owner posts an update", text().includes("Winter opening hours"));
const saved = await entities.ProfileNews.filter({ profile_id: gallery.id });
check("it is saved for this listing", saved.length === 1 && saved[0].link_url === "https://extras.example.com/hours", JSON.stringify(saved[0] || {}));

await open(null, gallery);
check("a visitor sees the news", text().includes("Winter opening hours") && text().includes("Closed 24–26 December."));
check("with its link", $("[data-news-post] a")?.getAttribute("href") === "https://extras.example.com/hours");
check("a visitor gets no Post / Edit / Delete", !$("[data-news-add]") && ![...container.querySelectorAll("[data-news-post] button")].length);

await open("xowner@example.com", gallery);
click([...container.querySelectorAll("[data-news-post] button")].find((b) => /Edit/.test(b.textContent)));
await until(() => !!$("[data-news-form]"));
setVal($("[data-news-form] input[aria-label='News title']"), "Holiday opening hours");
submit($("[data-news-form]"));
await until(() => text().includes("Holiday opening hours"));
check("the owner edits a post", text().includes("Holiday opening hours") && !text().includes("Winter opening hours"));
const del = () => [...container.querySelectorAll("[data-news-post] button")].find((b) => /delete/i.test(b.textContent));
click(del());
await settle(200);
check("delete asks for a second click", /Confirm delete/.test(del()?.textContent || ""));
click(del());
await until(() => !$("[data-news-post]"));
check("the second click deletes it", (await entities.ProfileNews.filter({ profile_id: gallery.id })).length === 0);

/* --------------------------------------------------------------- Reviews */
check("the owner cannot review their own page", !$("[data-review-write]"));

await open(null, gallery);
check("signed out it says Sign in to review", /Sign in to review/.test($("[data-review-write]")?.textContent || ""));

await open("reviewer@example.com", gallery);
click($("[data-review-write]"));
await until(() => !!$("[data-review-form]"));
submit($("[data-review-form]"));
await settle(200);
check("sending with no stars says why", /rating/.test($("[data-review-error]")?.textContent || ""));
click($("[data-review-star='4']"));
setVal($("[data-review-form] textarea"), "A calm space with a lovely show.");
submit($("[data-review-form]"));
await until(() => !!$("[data-review-thanks]"));
check("after sending: thanks, it will appear once approved", /once it has been approved/.test($("[data-review-thanks]")?.textContent || ""));
check("the reviewer sees theirs as waiting for approval", /waiting for approval/.test($("[data-review-mine]")?.textContent || ""));
check("the public count is still 0", $("[data-review-count]")?.textContent.trim() === "0 reviews");
check("the button now offers Edit your review", /Edit your review/.test($("[data-review-write]")?.textContent || ""));
let rows = await entities.ProfileReview.filter({ profile_id: gallery.id });
check("saved as pending under the reviewer", rows.length === 1 && rows[0].status === "pending" && rows[0].reviewer_id === "user_reviewer", JSON.stringify(rows[0] || {}));
let threw = false;
try { await entities.ProfileReview.create({ profile_id: gallery.id, rating: 5, body: "again" }); } catch { threw = true; }
check("a second review by the same member is refused", threw);

await open(null, gallery);
check("a visitor does not see a pending review", !text().includes("A calm space"));

// Admin → Approvals queue
window.localStorage.removeItem("afc_mock_session_v1");
await auth.loginViaEmailPassword("admin@artfutureclub.com", "password123");
document.body.innerHTML = "<div id='root'></div>";
container = document.getElementById("root");
createRoot(container).render(React.createElement(MemoryRouter, null, React.createElement(AdminReviewQueue)));
await until(() => !!$("[data-review-pending]") && text().includes("Extras Gallery"));
check("the review waits in Admin → Approvals", text().includes("A calm space") && text().includes("Extras Gallery"));
click($("[data-review-approve]"));
await until(() => !$("[data-review-pending]"));
rows = await entities.ProfileReview.filter({ profile_id: gallery.id });
check("approving publishes it", rows[0]?.status === "approved", rows[0]?.status);

await open(null, gallery, "A calm space");
check("a visitor now sees the review", text().includes("A calm space with a lovely show."));
check("the header now says 1 review", $("[data-header-review-count]")?.textContent.trim() === "1 review");
check("count shows 1 review", $("[data-review-count]")?.textContent.trim() === "1 review");
check("with the average stars", !!$("[data-review-average]") && /4\.0/.test($("[data-review-average]")?.textContent || ""));

await open("xowner@example.com", gallery, "A calm space");
click($("[data-review-reply-open]"));
await until(() => !!$("[data-review-reply-save]"));
setVal(container.querySelector("textarea[aria-label='Your reply']"), "Thank you for visiting!");
click($("[data-review-reply-save]"));
await until(() => !!$("[data-review-reply]"));
check("the owner replies", /Thank you for visiting!/.test($("[data-review-reply]")?.textContent || ""));

await open(null, gallery, "A calm space");
check("the reply shows to visitors", /Reply from Extras Gallery/.test(text()) && text().includes("Thank you for visiting!"));
check("visitors get no Reply button", !$("[data-review-reply-open]"));

// The reviewer edits: back to pending, off the page until approved again.
await open("reviewer@example.com", gallery, "A calm space");
click($("[data-review-write]"));
await until(() => !!$("[data-review-form]"));
setVal($("[data-review-form] textarea"), "Edited text.");
submit($("[data-review-form]"));
await until(() => !!$("[data-review-thanks]"));
rows = await entities.ProfileReview.filter({ profile_id: gallery.id });
check("an edited review goes back for approval", rows[0]?.status === "pending", rows[0]?.status);
check("the owner's reply is kept", rows[0]?.reply === "Thank you for visiting!");

/* ---------------------------------------------------------------- report */
console.log("");
if (failures.length) {
  console.log(`  passed: ${pass}`);
  console.log(`  FAILED: ${failures.length}\n`);
  for (const f of failures) console.log(`   ✗ ${f}`);
  console.log("");
  process.exit(1);
}
console.log(`  passed: ${pass}`);
console.log("  follow, news and reviews work on galleries, venues and the directory\n");
process.exit(0);
