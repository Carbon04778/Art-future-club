/**
 * L1-L3 after migration 044, in real Chrome on the local TEST site.
 * SAVES NOTHING: every write (POST/PATCH/DELETE, RPCs) is answered inside the
 * browser and recorded, never sent.
 *  A. Admin > Edit Listings, a CLAIMED gallery: the "may publish" box shows,
 *     ticking it saves afc_may_publish: true (and no "" over empty fields).
 *  B. The gallery's own page, seen by its owner: the question shows; "Yes"
 *     saves ONLY afc_may_publish.
 *  C. Admin > AI Events > Awaiting organiser: a draft for a gallery that
 *     allows it gets "Publish now", which calls ai_event_review publish_allowed;
 *     a gallery that does not allow it gets the hint, no button.
 * The owner view (B) and the draft (C) are simulated in the browser.
 *   node scripts/ui-test-l3.mjs [site]   (default http://localhost:5198, TEST)
 */
import puppeteer from "puppeteer-core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const E = Object.fromEntries(readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const SITE = process.argv[2] || "http://localhost:5198";
const T = E.COPY_SUPABASE_URL, SK = E.COPY_SUPABASE_SERVICE_ROLE_KEY;
if (!T.includes("jbcexmconizdqxnfyjba")) throw new Error("expected the TEST project");
const H = { apikey: SK, Authorization: `Bearer ${SK}` };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0; const fails = [];
const check = (n, c, d = "") => { if (c) { pass++; console.log("  ✓ " + n); } else { fails.push(`${n}${d ? ` — ${d}` : ""}`); console.log("  ✗ " + n + (d ? ` — ${d}` : "")); } };

const SLUG = "art-alba-gallery-hong-kong";
const [gal] = await (await fetch(`${T}/rest/v1/collector_profile?select=*&slug=eq.${SLUG}`, { headers: H })).json();
if (!gal?.user_id) throw new Error("test gallery not found or not claimed on TEST");
check("044 on TEST: the gallery row has afc_may_publish", "afc_may_publish" in gal);
const me = {}; // the signed-in admin's id, read from the browser session after sign-in

const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
const json = (q, data, status = 200) => {
  const one = /vnd\.pgrst\.object/.test(q.headers().accept || "");
  const body = one ? (Array.isArray(data) ? data[0] : data) : (Array.isArray(data) ? data : [data]);
  return q.respond({ status, headers: { ...cors, "content-range": `0-0/${Array.isArray(body) ? body.length : 1}` }, contentType: "application/json", body: JSON.stringify(body) });
};

const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, protocolTimeout: 240000 });
const errs = [];
let writes = [];
let mode = {};      // what to simulate on the next page
const open = async (path) => {
  const p = await b.newPage();
  await p.setViewport({ width: 1366, height: 900 });
  p.on("pageerror", (e) => errs.push(`${path}: ${e.message}`));
  await p.setRequestInterception(true);
  p.on("request", (q) => {
    const u = q.url();
    const m = /\/rest\/v1\/(rpc\/)?(\w+)/.exec(u);
    if (!m) return q.continue();
    if (q.method() === "OPTIONS") return q.respond({ status: 200, headers: cors });
    if (q.method() !== "GET" && q.method() !== "HEAD") {
      // reads done through POST RPCs pass through; every other write is faked
      if (m[1] && /^(can_see_|get_|is_)/.test(m[2])) return q.continue();
      let body = {}; try { body = JSON.parse(q.postData() || "{}"); } catch { /* not JSON */ }
      writes.push({ method: q.method(), table: m[2], body, url: u });
      if (m[2] === "ai_event_review") return q.respond({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify("published") });
      return json(q, { ...gal, ...(mode.owner ? { user_id: me.id } : {}), ...(Array.isArray(body) ? body[0] : body) }, 200);
    }
    // B: the gallery page, seen by its owner
    if (mode.owner && m[2] === "collector_profile" && (u.includes(gal.id) || u.includes(SLUG))) {
      return json(q, [{ ...gal, user_id: me.id, afc_may_publish: null }]);
    }
    // C: one draft waiting for the gallery
    if (mode.draft && m[2] === "ai_event_draft") return json(q, [mode.draft]);
    if (mode.draft && m[2] === "collector_profile" && u.includes("afc_may_publish") && u.includes(gal.id)) {
      return json(q, [{ id: gal.id, afc_may_publish: mode.allows }]);
    }
    return q.continue();
  });
  await p.goto(`${SITE}${path}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await sleep(4000);
  await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^reject$/i.test(x.innerText.trim()) && x.closest('[role="dialog"], [class*="cookie"], [class*="fixed"]'))?.click());
  return p;
};
const clickText = (p, re, scope = "button") => p.evaluate((s, sc) => { const x = [...document.querySelectorAll(sc)].find((y) => new RegExp(s, "i").test(y.innerText.trim())); x?.click(); return !!x; }, re, scope);

try {
  let p = await open("/login");
  await p.type('input[type="email"]', E.AFC_ADMIN_EMAIL);
  await p.type('input[type="password"]', E.AFC_ADMIN_PASSWORD);
  await p.click('button[type="submit"]');
  await sleep(7000);
  me.id = await p.evaluate(() => { for (const k of Object.keys(localStorage)) { if (/auth-token/.test(k)) { try { return JSON.parse(localStorage.getItem(k)).user.id; } catch { /* next */ } } } return null; });
  check("signed in on TEST", !!me.id);
  await p.close();

  // ---- A. Edit Listings
  writes = []; mode = {};
  p = await open("/admin?tab=Edit%20Listings");
  await p.waitForSelector('input[placeholder="Search by name, email or city"]', { timeout: 60000 });
  await sleep(2500);
  await p.type('input[placeholder="Search by name, email or city"]', gal.display_name);
  await sleep(1500);
  const found = await clickText(p, "^edit$");
  check("A: the claimed gallery is listed and Edit opens", found);
  await p.waitForSelector("[data-afc-may-publish]", { timeout: 15000 }).catch(() => {});
  const box = await p.$("[data-afc-may-publish] input[type=checkbox]");
  check("A: 'may publish' box shows for a claimed gallery", !!box);
  const hours = await p.$('[data-field="opening_hours"]');
  check("A: Opening hours field is in the edit form (L1)", !!hours);
  if (box) {
    check("A: box starts unticked (not answered yet)", !(await p.evaluate((x) => x.checked, box)));
    await box.click();
    await clickText(p, "^save changes$");
    await sleep(2500);
    const w = writes.find((x) => x.table === "collector_profile" && x.method === "PATCH");
    check("A: Save sends afc_may_publish: true", w?.body?.afc_may_publish === true, JSON.stringify(w?.body || writes.map((x) => x.table)));
    const blanks = w ? Object.entries(w.body).filter(([k, v]) => v === "" && (gal[k] === null || gal[k] === undefined)).map(([k]) => k) : [];
    check("A: no empty text written over fields that were never set", blanks.length === 0, blanks.join(","));
    check("A: the save went to this gallery only", !!w && w.url.includes(gal.id), w?.url);
  }
  await p.close();

  // ---- B. the gallery's own page, owner view
  writes = []; mode = { owner: true };
  p = await open(`/gallery/${SLUG}`);
  await p.waitForSelector('[data-testid="afc-publish-choice"]', { timeout: 30000 }).catch(() => {});
  const q = await p.evaluate(() => ({ shown: !!document.querySelector('[data-testid="afc-publish-choice"]'), yes: !!document.querySelector('[data-choice="allow"]'), no: !!document.querySelector('[data-choice="approve-each"]') }));
  check("B: owner sees 'Exhibitions from your website' with Yes / No", q.shown && q.yes && q.no, JSON.stringify(q));
  if (q.yes) {
    await p.click('[data-choice="allow"]');
    await sleep(2000);
    const w = writes.find((x) => x.table === "collector_profile");
    check("B: 'Yes' saves ONLY afc_may_publish: true", w && JSON.stringify(w.body) === '{"afc_may_publish":true}', JSON.stringify(w?.body));
    const now = await p.evaluate(() => document.querySelector("[data-choice-now]")?.getAttribute("data-choice-now"));
    check("B: the page then says AFC publishes for them, with Change", now === "allow", String(now));
  }
  await p.close();
  mode = {};
  p = await open(`/gallery/${SLUG}`);
  check("B: a visitor who is not the owner does not see the question", !(await p.$('[data-testid="afc-publish-choice"]')));
  await p.close();

  // ---- C. AI Events, awaiting organiser
  const future = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10);
  const draft = { id: "00000000-0000-4000-8000-000000000044", state: "awaiting_organiser", title: "UI test show (simulated)", event_type: "Exhibition", start_date: new Date().toISOString().slice(0, 10), end_date: future, venue: gal.display_name, chapter: "Hong Kong", timezone: "Asia/Hong_Kong", listing_id: gal.id, source_url: "https://example.com/", flags: [], evidence: {}, admin_at: new Date(Date.now() - 3 * 864e5).toISOString(), created_date: new Date(Date.now() - 4 * 864e5).toISOString(), updated_date: new Date().toISOString() };
  for (const allows of [true, false]) {
    writes = []; mode = { draft, allows };
    p = await open("/admin?tab=AI%20Events");
    await p.waitForSelector('[data-testid="ai-events"]', { timeout: 60000 });
    await clickText(p, "^awaiting organiser");
    await sleep(2500);
    const g = await p.evaluate(() => ({ title: document.body.innerText.includes("UI test show (simulated)"), btn: !!document.querySelector("[data-publish-allowed]"), hint: !!document.querySelector("[data-gallery-approves]") }));
    if (allows) {
      check("C: gallery allows it -> 'Publish now' button", g.title && g.btn && !g.hint, JSON.stringify(g));
      if (g.btn) {
        await p.click("[data-publish-allowed]");
        await sleep(2000);
        const w = writes.find((x) => x.table === "ai_event_review");
        check("C: Publish now calls ai_event_review with publish_allowed", w?.body?.p_action === "publish_allowed" && w?.body?.p_draft === draft.id, JSON.stringify(w?.body));
      }
    } else {
      check("C: gallery does not allow it -> hint, no button", g.title && !g.btn && g.hint, JSON.stringify(g));
    }
    await p.close();
  }
  check("no page errors", errs.length === 0, errs.join(" | "));
} finally {
  await b.close();
}
console.log(`\n  passed: ${pass}`);
if (fails.length) { console.log(`  FAILED: ${fails.length}`); fails.forEach((f) => console.log("   ✗ " + f)); process.exit(1); }
console.log("  every write was answered in the browser; nothing reached the database");
process.exit(0);
