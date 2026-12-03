/**
 * "Are you human?" check in real Chrome, with Cloudflare's official TEST keys.
 * Needs three local sites on the TEST project:
 *   5198 no site key · 5199 key 1x…AA (always passes) · 5197 key 2x…AB (always fails)
 * Calls to Supabase are answered inside the browser: no account is created,
 * no email is sent.   node scripts/ui-test-human-check.mjs
 * Report: reports/human-check.html
 */
import puppeteer from "puppeteer-core";
import { createReport } from "./lib/report.mjs";
const R = createReport("human-check", "Are you human? check", "Real Chrome, Cloudflare test keys, Supabase answered in the browser.");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const errs = [];
async function page(port, path, w = 390) {
  const p = await b.newPage();
  await p.setViewport({ width: w, height: 900 });
  p.on("pageerror", (e) => errs.push(`${port}${path}: ${e.message}`));
  const calls = [];
  await p.setRequestInterception(true);
  p.on("request", (q) => {
    const u = q.url();
    if (!/\/auth\/v1\/(signup|token|recover|resend)/.test(u)) return q.continue();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (q.method() === "OPTIONS") return q.respond({ status: 200, headers: cors });
    let body = {}; try { body = JSON.parse(q.postData() || "{}"); } catch { /* none */ }
    calls.push({ path: new URL(u).pathname.split("/").pop(), token: body.gotrue_meta_security?.captcha_token || null });
    // As Supabase answers a wrong password: nothing is created.
    q.respond({ status: 400, headers: cors, contentType: "application/json", body: JSON.stringify({ code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }) });
  });
  await p.goto(`http://localhost:${port}${path}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await sleep(3000);
  await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^reject$/i.test(x.innerText.trim()))?.click());
  return { p, calls };
}
const fill = async (p, sel, v) => { await p.$eval(sel, (i) => { i.value = ""; }); await p.type(sel, v); };
const submit = (p) => p.evaluate(() => [...document.querySelectorAll("form")].find((f) => !f.matches("[data-newsletter]")).requestSubmit());
const text = (p) => p.evaluate(() => document.body.innerText);
try {
  // ---- no key: exactly as before
  for (const path of ["/login", "/register", "/forgot-password"]) {
    const { p, calls } = await page(5198, path);
    const shown = !!(await p.$('[data-testid="human-check"]'));
    await fill(p, "#email", "x@example.com");
    if (path !== "/forgot-password") { await fill(p, "#password", "secret123A!"); if (path === "/register") await fill(p, "#confirm", "secret123A!"); }
    await submit(p); await sleep(2500);
    R.ok(`No key ${path}`, "no check shown; the form still works, without a token", !shown && calls.length === 1 && calls[0].token === null, JSON.stringify(calls));
    await p.close();
  }
  // ---- passing key: a token goes with each request
  for (const [path, w] of [["/login", 390], ["/register", 390], ["/forgot-password", 1366]]) {
    const { p, calls } = await page(5199, path, w);
    await p.waitForSelector('[data-testid="human-check"]', { timeout: 30000 });
    await sleep(6000); // the test key passes after a moment
    await fill(p, "#email", "x@example.com");
    if (path !== "/forgot-password") { await fill(p, "#password", "secret123A!"); if (path === "/register") await fill(p, "#confirm", "secret123A!"); }
    await submit(p); await sleep(2500);
    const first = calls[0]?.token;
    R.ok(`Passing key ${path}`, "a token is sent with the request", calls.length === 1 && !!first && first.length > 10, `${calls[0]?.path} token ${first ? first.slice(0, 12) + "…" : "none"}`, `${path.slice(1)}.png`);
    await p.screenshot({ path: R.shotPath(`${path.slice(1)}.png`) });
    if (path === "/login") {
      await sleep(6000); // a fresh token after the reset
      await submit(p); await sleep(2500);
      // Cloudflare's test key always gives the same dummy token, so "new" cannot be seen here.
      R.ok("Passing key /login", "after a failed attempt, the check runs again and the next try is sent with a token", calls.length === 2 && !!calls[1].token);
    }
    R.ok(`Passing key ${path}`, "fits the screen", (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
    await p.close();
  }
  // ---- failing key: nothing goes to Supabase, and the person is told
  {
    const { p, calls } = await page(5197, "/register");
    await p.waitForSelector('[data-testid="human-check"]', { timeout: 30000 });
    await sleep(6000);
    await fill(p, "#email", "x@example.com"); await fill(p, "#password", "secret123A!"); await fill(p, "#confirm", "secret123A!");
    await submit(p); await sleep(2500);
    const t = await text(p);
    R.ok("Failing key /register", "no request is sent without a token; the person is told to reload", calls.length === 0 && /didn't work\. Please reload/i.test(t), t.match(/[^\n]*security check[^\n]*/i)?.[0]);
    await p.close();
  }
} catch (e) { R.ok("Whole run", "ran to the end", false, String(e.message).slice(0, 180)); }
R.ok("Whole run", "no page errors", !errs.length, errs.join(" | ").slice(0, 200));
await b.close();
const { passed, total } = R.write({ heading: "local, TEST project" });
for (const r of R.results) console.log(r.pass ? "PASS" : "FAIL", "|", r.area, "|", r.check, "|", r.detail);
console.log(`${passed}/${total} passed — report: reports/human-check.html`);
process.exit(passed === total ? 0 : 1);
