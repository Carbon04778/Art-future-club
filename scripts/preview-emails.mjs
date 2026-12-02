/** Pictures of every email, phone and desktop width: reports/F-emails.html. Read-only. */
import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";
import { KINDS, SAMPLES, render } from "../src/lib/emails.js";
mkdirSync("reports/F-emails-shots", { recursive: true });
const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const p = await b.newPage();
let html = "<!doctype html><meta charset=utf-8><title>Emails</title><style>body{font:14px system-ui;margin:24px;background:#eee}figure{display:inline-block;margin:10px;vertical-align:top}img{border:1px solid #ccc;background:#fff}</style><h1>Every email (sample data)</h1>";
for (const k of KINDS) {
  const m = render(k, SAMPLES[k] || {}, { site: "http://localhost:5198", name: "Julie Petris", prefsUrl: "https://www.artfutureclub.com/email-settings?t=x", unsubUrl: "https://www.artfutureclub.com/email-settings?t=x&unsubscribe=1" });
  for (const w of [375, 680]) {
    await p.setViewport({ width: w, height: 600 });
    await p.setContent(m.html, { waitUntil: "load", timeout: 60000 });
    await p.screenshot({ path: `reports/F-emails-shots/${k}-${w}.png`, fullPage: true });
  }
  html += `<h2>${k} — “${m.subject}”</h2><figure><img src="F-emails-shots/${k}-375.png" width="300"><figcaption>phone</figcaption></figure><figure><img src="F-emails-shots/${k}-680.png" width="480"><figcaption>desktop</figcaption></figure>`;
}
writeFileSync("reports/F-emails.html", html);
await b.close();
console.log("reports/F-emails.html");
