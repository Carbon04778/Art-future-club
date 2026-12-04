/**
 * Admin → Edit Listings shows each claimed listing's account (sign-in) email.
 * Read-only. TEST project by default (dev server on :5198 pointed at TEST).
 *
 *   node scripts/ui-test-account-emails.mjs [site]
 * Report: reports/account-emails.html
 */
import puppeteer from "puppeteer-core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createReport } from "./lib/report.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const E = Object.fromEntries(readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const SITE = process.argv[2] || "http://localhost:5198";
const LIVE = SITE.startsWith("https://");
const DB = LIVE ? E.VITE_SUPABASE_URL : E.COPY_SUPABASE_URL;
const KEY = LIVE ? E.SUPABASE_SERVICE_ROLE_KEY : E.COPY_SUPABASE_SERVICE_ROLE_KEY;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const R = createReport("account-emails", "Admin · Edit Listings — account emails", "Real Chrome, real admin sign-in. Read-only: nothing is saved.");

const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };
const truth = new Map((await (await fetch(`${DB}/rest/v1/profiles?select=id,email&limit=5000`, { headers: H })).json()).map((r) => [r.id, r.email]));

const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const p = await b.newPage();
await p.setViewport({ width: 1366, height: 900 });
const errs = []; p.on("pageerror", (e) => errs.push(e.message));
const dismiss = () => p.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^reject$/i.test(x.innerText.trim()))?.click());
const rowsOnScreen = () => p.evaluate(() => [...document.querySelectorAll("ul li")].filter((li) => li.querySelector("button") && /edit/i.test(li.innerText)).map((li) => ({ name: li.querySelector("p")?.innerText.trim(), unclaimed: /UNCLAIMED/.test(li.innerText), account: li.querySelector("[data-account-email] .select-all")?.innerText.trim() || null })));

await p.goto(`${SITE}/login`, { waitUntil: "networkidle2" });
await p.waitForSelector('input[type="email"]', { timeout: 30000 });
await p.type('input[type="email"]', E.AFC_ADMIN_EMAIL);
await p.type('input[type="password"]', E.AFC_ADMIN_PASSWORD);
await Promise.all([p.waitForNavigation({ waitUntil: "networkidle2", timeout: 60000 }).catch(() => {}), p.click('button[type="submit"]')]);
await dismiss();
await p.goto(`${SITE}/admin`, { waitUntil: "networkidle2" });
await dismiss();
await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^edit listings$/i.test(x.innerText.trim()))?.click());
await sleep(4000);

// Filter to claimed listings only by using the database's own list.
const listed = await (await fetch(`${DB}/rest/v1/admin_listings?select=kind,display_name,user_id&order=created_date.desc&limit=50`, { headers: H })).json();
const shown = await rowsOnScreen();
await p.screenshot({ path: R.shotPath("1-list.png") });
const claimed = shown.filter((r) => !r.unclaimed);
const withEmail = claimed.filter((r) => r.account);
R.ok("List", "every claimed listing on page 1 shows an account email", claimed.length > 0 && withEmail.length === claimed.length, `${withEmail.length} of ${claimed.length} claimed rows`, "1-list.png");
R.ok("List", "unclaimed listings show no account email", shown.filter((r) => r.unclaimed).every((r) => !r.account), `${shown.filter((r) => r.unclaimed).length} unclaimed rows`);

// Each email shown is the real sign-in email of that listing's owner.
let right = 0, wrong = [];
for (const r of withEmail) {
  const owners = listed.filter((l) => (l.display_name || "").trim() === r.name && l.user_id).map((l) => truth.get(l.user_id));
  if (owners.includes(r.account)) right++; else wrong.push(`${r.name}: ${r.account}`);
}
R.ok("List", "each email matches the owner's account in the database", wrong.length === 0 && right > 0, wrong.length ? wrong.slice(0, 3).join(" | ") : `${right} checked`);

// Search by the name of a claimed profile that is NOT on page 1.
const older = await (await fetch(`${DB}/rest/v1/admin_listings?select=display_name,user_id&user_id=not.is.null&order=created_date.desc&offset=60&limit=40`, { headers: H })).json();
const pick = older.find((l) => truth.get(l.user_id) && (l.display_name || "").trim().length > 3 && !shown.some((r) => r.name === l.display_name.trim()));
if (pick) {
  const name = pick.display_name.trim();
  await p.evaluate((v) => {
    const el = document.querySelector('input[placeholder="Search by name, email or city"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.scrollIntoView({ block: "start" });
  }, name);
  await sleep(3500);
  const found = await rowsOnScreen();
  await p.screenshot({ path: R.shotPath("2-search.png") });
  R.ok("Search", `searching "${name}" (not on page 1) shows its account email`, found.some((r) => r.name === name && r.account === truth.get(pick.user_id)), found.map((r) => `${r.name} → ${r.account || "-"}`).join(" | ").slice(0, 200), "2-search.png");
} else R.ok("Search", "found a claimed profile past page 1 to search for", false);
R.ok("Page", "no script errors", errs.length === 0, errs.slice(0, 2).join(" | ") || "none");
await b.close();
const s = R.write(); for (const r of R.results) console.log(r.pass ? "PASS" : "FAIL", "-", r.area, "-", r.check, "-", r.detail); console.log(`${s.passed}/${s.total}`); process.exit(s.passed === s.total ? 0 : 1);
