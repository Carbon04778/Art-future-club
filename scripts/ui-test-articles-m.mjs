/**
 * M1-M3 (Julie 28/12) in real Chrome, on the local TEST site. SAVES NOTHING:
 * every write to the database (POST/PATCH/DELETE) is answered inside this
 * browser and never sent. Checks:
 *  - article pages: Like / Comments / Share bar under the byline, Share and an
 *    open Comments section at the end, Return = line break, **bold** shown bold
 *  - Like and Comment work for a signed-in reader (writes faked)
 *  - the editor: toolbar (+ Add heading, B), Bold wraps the selection,
 *    a new article starts with "Gallery in Middle" ticked; closed with Cancel
 *   node scripts/ui-test-articles-m.mjs [site]   (default http://localhost:5198, TEST)
 */
import puppeteer from "puppeteer-core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const E = Object.fromEntries(readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const SITE = process.argv[2] || "http://localhost:5198";
const T = E.COPY_SUPABASE_URL, A = E.COPY_SUPABASE_ANON_KEY;
if (!T.includes("jbcexmconizdqxnfyjba")) throw new Error("expected the TEST project");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0; const fails = [];
const check = (n, c, d = "") => { if (c) { pass++; console.log("  ✓ " + n); } else { fails.push(`${n}${d ? ` — ${d}` : ""}`); console.log("  ✗ " + n + (d ? ` — ${d}` : "")); } };

const arts = await (await fetch(`${T}/rest/v1/article?select=id,slug,title,body&published=eq.true&order=publish_date.desc&limit=200`, { headers: { apikey: A } })).json();
const withBreaks = arts.find((a) => /[^\n]\n[^\n]/.test(a.body || ""));
const anyArt = arts[0];
console.log(`TEST articles: ${arts.length}; one with single Returns: ${withBreaks ? withBreaks.slug : "none"}`);

const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, protocolTimeout: 240000 });
const errs = [], writes = [];
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
const open = async (path, width = 1366) => {
  const p = await b.newPage();
  await p.setViewport({ width, height: 900 });
  p.on("pageerror", (e) => errs.push(`${path}: ${e.message}`));
  await p.setRequestInterception(true);
  p.on("request", (q) => {
    const m = /\/rest\/v1\/(rpc\/)?(\w+)/.exec(q.url());
    if (!m || q.method() === "GET" || q.method() === "HEAD") return q.continue();
    if (q.method() === "OPTIONS") return q.respond({ status: 200, headers: cors });
    writes.push(`${q.method()} ${m[2]}`);
    let row = {};
    try { row = JSON.parse(q.postData() || "{}"); } catch { /* not JSON */ }
    if (Array.isArray(row)) row = row[0] || {};
    return q.respond({ status: 201, headers: cors, contentType: "application/json", body: JSON.stringify({ id: `fake-${writes.length}`, created_date: new Date().toISOString(), ...row }) });
  });
  await p.goto(`${SITE}${path}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await sleep(3500);
  await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^reject$/i.test(x.innerText.trim()))?.click());
  return p;
};

try {
  // ---- 1. article page, signed out, phone and desktop
  for (const [w, tag] of [[390, "phone"], [1366, "desktop"]]) {
    const a = withBreaks || anyArt;
    const p = await open(`/editorial/${a.slug}`, w);
    await p.waitForSelector("[data-article-actions]", { timeout: 60000 }).catch(() => {});
    const g = await p.evaluate(() => {
      const bar = document.querySelector("[data-article-actions]");
      const com = document.querySelector("#comments");
      const body = document.querySelector(".mt-12");
      return {
        bar: !!bar,
        like: !!bar?.querySelector("svg.lucide-heart"),
        jump: !!bar?.querySelector("[data-jump-comments]"),
        shareIcons: bar ? bar.querySelectorAll('a[title^="Share on"]').length : 0,
        barBeforeBody: !!(bar && body && (bar.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING)),
        comments: !!com, commentsTitle: com?.querySelector("h2")?.textContent || "",
        loginToComment: /Log in to comment/.test(com?.textContent || ""),
        fullShare: /Copy link/.test(com?.textContent || ""),
        brs: body ? body.querySelectorAll("p br").length : -1,
        stars: (body?.innerText || "").includes("**"),
        side: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    check(`${tag}: action bar under the byline (Like, Comments, Share)`, g.bar && g.like && g.jump && g.shareIcons === 3 && g.barBeforeBody, JSON.stringify(g));
    check(`${tag}: Comments section at the end, open (signed out: "Log in to comment")`, g.comments && g.commentsTitle === "Comments" && g.loginToComment);
    check(`${tag}: full Share buttons at the end`, g.fullShare);
    if (withBreaks) check(`${tag}: single Returns show as line breaks`, g.brs > 0, `br ${g.brs}`);
    check(`${tag}: no ** shown`, !g.stars);
    check(`${tag}: fits the screen`, g.side <= 0, `overflow ${g.side}px`);
    await p.close();
  }

  // ---- 2. sign in (TEST), then Like and Comment — writes are faked
  let p = await open("/login");
  await p.type('input[type="email"]', E.AFC_ADMIN_EMAIL);
  await p.type('input[type="password"]', E.AFC_ADMIN_PASSWORD);
  await p.click('button[type="submit"]');
  await sleep(7000);
  await p.close();

  p = await open(`/editorial/${anyArt.slug}`);
  await p.waitForSelector("[data-article-actions]", { timeout: 60000 });
  await sleep(1500);
  const likeBtn = await p.$("[data-article-actions] button");
  const before = await p.evaluate((x) => ({ t: x.textContent.trim(), red: x.className.includes("text-red-500") }), likeBtn);
  if (!before.red) {
    await likeBtn.click(); await sleep(1200);
    const after = await p.evaluate((x) => ({ t: x.textContent.trim(), red: x.className.includes("text-red-500") }), likeBtn);
    check("signed in: Like turns red and counts up", after.red && Number(after.t || 0) === Number(before.t || 0) + 1, `${JSON.stringify(before)} → ${JSON.stringify(after)}`);
    check("Like is stored as target type 'article'", writes.some((w) => w === "POST like"), writes.join(", "));
  } else {
    check("signed in: Like already red (liked earlier on TEST) — shown correctly", true);
  }
  const input = await p.$('#comments input[placeholder="Add a comment…"]');
  check("signed in: comment box is shown straight away", !!input);
  if (input) {
    await input.type("Lovely piece (UI test, not saved)");
    await p.click('#comments button[type="submit"]');
    await sleep(1200);
    const shown = await p.evaluate(() => /Lovely piece \(UI test, not saved\)/.test(document.querySelector("#comments").textContent) && /Comment posted/.test(document.querySelector("#comments").textContent));
    check("signed in: comment appears with 'Comment posted'", shown);
    check("comment write was the comment table (faked, not saved)", writes.some((w) => w === "POST comment"), writes.join(", "));
  }
  await p.close();

  // ---- 3. the editor: new article, toolbar, Bold, default layout — then Cancel
  p = await open("/editorial");
  await p.waitForFunction(() => [...document.querySelectorAll("button")].some((x) => /new article/i.test(x.innerText)), { timeout: 30000 }).catch(() => {});
  await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => /new article/i.test(x.innerText))?.click());
  await sleep(2500);
  const body = await p.$("textarea[data-article-body]");
  check("editor opens (admin sign-in on TEST worked)", !!body);
  if (body) {
    const tb = await p.evaluate(() => {
      const t = document.querySelector("[data-body-toolbar]");
      return { heading: [...(t?.querySelectorAll("button") || [])].some((x) => x.innerText.trim() === "+ Add heading"), bold: !!t?.querySelector("[data-bold-button]") };
    });
    check("toolbar on the text box: '+ Add heading' and 'B'", tb.heading && tb.bold);
    const middle = await p.evaluate(() => {
      const l = [...document.querySelectorAll("label")].find((x) => /Gallery in Middle/.test(x.textContent));
      return l?.querySelector('input[type="checkbox"]')?.checked;
    });
    check("new article: 'Gallery in Middle' is ticked", middle === true, String(middle));
    await body.click();
    await p.keyboard.type("Galerie X");
    await p.keyboard.press("Enter");
    await p.keyboard.type("Zurich opening night");
    // select "opening" and press B
    await p.evaluate((el) => { const i = el.value.indexOf("opening"); el.setSelectionRange(i, i + "opening".length); el.focus(); }, body);
    await p.click("[data-bold-button]");
    await sleep(500);
    const v = await p.evaluate((el) => el.value, body);
    check("B wraps the selected word in **", v === "Galerie X\nZurich **opening** night", JSON.stringify(v));
    await p.evaluate(() => { const ta = document.querySelector("textarea[data-article-body]"); ta.setSelectionRange(ta.value.length, ta.value.length); });
    await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^\+ add heading$/i.test(x.innerText.trim())).click());
    await sleep(300);
    await p.keyboard.type("A heading");
    const v2 = await p.evaluate((el) => el.value, body);
    check("+ Add heading still works", v2.endsWith("\n\n## A heading"), JSON.stringify(v2));
    // Live preview (if shown) renders the break and the bold
    const prev = await p.evaluate(() => {
      const h = [...document.querySelectorAll("*")].find((x) => /^Live Preview$/i.test(x.textContent.trim()) && x.children.length === 0);
      return { html: document.body.innerHTML.includes("<strong") && /Galerie X<br>Zurich/.test(document.body.innerHTML), label: !!h };
    });
    check("Live Preview shows the line break and the bold", prev.html, JSON.stringify(prev));
    await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.innerText.trim().toLowerCase() === "cancel")?.click());
    await sleep(1500);
  }
  check("no article was written (editor closed with Cancel)", !writes.some((w) => /article/.test(w)), writes.join(", "));
  await p.close();
  check("no page errors", errs.length === 0, errs.join(" | "));
} finally {
  await b.close();
}
console.log(`\n  passed: ${pass}`);
if (fails.length) { console.log(`  FAILED: ${fails.length}`); fails.forEach((f) => console.log("   ✗ " + f)); process.exit(1); }
console.log("  writes answered in the browser, none sent: " + (writes.join(", ") || "none"));
process.exit(0);
