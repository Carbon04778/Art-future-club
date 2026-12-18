/**
 * Event dates, status and time zones (C10). Run: npm run verify:event-dates
 * The visitor's zone matters, so this runs itself in several.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import * as D from "../src/lib/eventDates.js";

let pass = 0;
const fails = [];
const check = (n, c, d = "") => (c ? pass++ : fails.push(`${process.env.TZ || "default"}: ${n}${d ? ` — ${d}` : ""}`));
const ev = (s, e, x = {}) => ({ start_date: s, end_date: e, ...x });
const only = (s, e) => ev(`${s}T12:00:00Z`, e && `${e}T12:00:00Z`, { date_only: true });

// ---- Julie's example and the other shapes (date-only: the same for everyone)
for (const [x, want] of [
  [only("2026-12-08", "2026-12-15"), "8–15 December 2026"],
  [only("2026-12-08"), "8 December 2026"],
  [only("2026-12-08", "2026-12-08"), "8 December 2026"],
  [only("2026-10-08", "2026-12-15"), "8 October – 15 December 2026"],
  [only("2026-10-22", "2027-01-16"), "22 October 2026 – 16 January 2027"],
  [only("2028-09-22", "2026-09-25"), "22 September 2028"],
]) check(`range ${want}`, D.formatRange(x) === want, D.formatRange(x));
check("no dates: empty, no crash", D.formatRange({}) === "" && D.eventStatus({}) === "upcoming" && D.formatTimes({}) === "" && D.formatRange({ start_date: "junk" }) === "");
check("date-only never shows a time", D.formatTimes(only("2026-12-08")) === "");

// ---- a saved zone reads the same for every visitor
const hk = ev("2026-12-08T10:30:00Z", "2026-12-08T12:00:00Z", { timezone: "Asia/Hong_Kong" });
check("Hong Kong time for everyone", D.formatTimes(hk) === "18:30–20:00 (Hong Kong time)", D.formatTimes(hk));
check("Hong Kong date for everyone", D.formatRange(hk) === "8 December 2026", D.formatRange(hk));
const ny = ev("2026-11-14T00:00:00Z", null, { timezone: "America/New_York" });
check("a New York evening stays on its own day", D.formatRange(ny) === "13 November 2026" && /^19:00 \(New York time\)$/.test(D.formatTimes(ny)), D.formatRange(ny) + D.formatTimes(ny));
check("a bad zone does not crash", D.formatRange(ev("2026-12-08T10:00:00Z", null, { timezone: "Moon/Base" })).includes("2026"));
// ---- no zone (every event before C10): the visitor's own, as before
const old = ev("2026-11-21T03:00:00Z", "2027-02-21T03:00:00Z");
check("old event: same date the page showed before", D.formatPart(old, { day: "numeric" }) === String(new Date(old.start_date).getDate()));

// ---- status
const at = (s) => new Date(s);
check("running show is ongoing until its last day is over", D.eventStatus(old, at("2027-01-01T12:00:00Z")) === "ongoing" && D.eventStatus(old, at("2027-02-23T12:00:00Z")) === "past" && D.eventStatus(old, at("2026-11-01T12:00:00Z")) === "upcoming");
check("last day still counts after closing time", D.eventStatus(hk, at("2026-12-08T15:00:00Z")) === "ongoing" && D.eventStatus(hk, at("2026-12-08T17:00:00Z")) === "past");
check("one-day event: upcoming in the morning, past next day", D.eventStatus(hk, at("2026-12-08T01:00:00Z")) === "upcoming" && D.eventStatus(hk, at("2026-12-09T01:00:00Z")) === "past");
const loc = (y, m, d, h) => new Date(y, m - 1, d, h);
check("date-only follows the visitor's calendar", D.eventStatus(only("2026-12-08", "2026-12-15"), loc(2026, 12, 8, 1)) === "ongoing" && D.eventStatus(only("2026-12-08", "2026-12-15"), loc(2026, 12, 15, 23)) === "ongoing" && D.eventStatus(only("2026-12-08", "2026-12-15"), loc(2026, 12, 16, 1)) === "past" && D.eventStatus(only("2026-12-08", "2026-12-15"), loc(2026, 12, 7, 23)) === "upcoming");
check("end before start is ignored", D.eventStatus(ev("2028-09-22T03:00:00Z", "2026-09-25T03:00:00Z"), at("2026-11-23T00:00:00Z")) === "upcoming");

// ---- forms: what is typed is what is saved and shown again
for (const [text, zone, iso] of [
  ["2026-12-08T18:30", "Asia/Hong_Kong", "2026-12-08T10:30:00.000Z"], ["2026-07-08T18:30", "Europe/London", "2026-07-08T17:30:00.000Z"],
  ["2026-12-08T18:30", "Europe/London", "2026-12-08T18:30:00.000Z"], ["2026-03-29T12:00", "Europe/London", "2026-03-29T11:00:00.000Z"],
  ["2026-03-08T03:30", "America/New_York", "2026-03-08T07:30:00.000Z"], ["2026-11-01T12:00", "America/Los_Angeles", "2026-11-01T20:00:00.000Z"],
]) {
  check(`${text} ${zone}`, D.fromZonedInput(text, zone) === iso, String(D.fromZonedInput(text, zone)));
  check(`…and back`, D.toZonedInput(iso, zone) === text, D.toZonedInput(iso, zone));
}
check("no zone: the viewer's own time, unchanged on reopening", D.toZonedInput(D.fromZonedInput("2026-12-08T18:30", ""), "") === "2026-12-08T18:30");
for (const x of [hk, old, only("2026-12-08", "2026-12-15")]) {
  let w = D.whenFromEvent(x), r;
  for (let i = 0; i < 3; i++) { r = D.whenToEvent(w); w = D.whenFromEvent(r); }
  check("opening and saving three times moves nothing", new Date(r.start_date).getTime() === new Date(x.start_date).getTime() && new Date(r.end_date).getTime() === new Date(x.end_date).getTime() && r.date_only === !!x.date_only && (r.timezone || null) === (x.timezone || null), JSON.stringify(r));
}
const bad = (w) => { try { D.whenToEvent(w); return false; } catch { return true; } };
check("end before start and no start are refused", bad({ start: "2026-12-08T10:00", end: "2026-12-07T10:00", timezone: "" }) && bad({ start: "", end: "" }));
check("no end date is allowed", D.whenToEvent({ start: "2026-12-08T10:00", end: "", timezone: "Asia/Hong_Kong" }).end_date === null);
check("search engines get a plain date when there is no time", D.isoForSeo(only("2026-12-08"), "2026-12-08T12:00:00Z") === "2026-12-08");

// ---- every form and page uses these
const s = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
for (const f of ["src/pages/EventCalendar.jsx", "src/components/AdminEventsPanel.jsx", "src/components/gallery/ExhibitionsSection.jsx"]) check(`${f}: shared date fields`, /<EventWhenFields/.test(s(f)) && /whenToEvent\(when\)/.test(s(f)) && !/type="datetime-local"/.test(s(f)));
// ---- G3 (Julie 03/12): every time zone in the world, not only the chapters
{
  const Z = await import("../src/lib/timeZones.js");
  const groups = Z.zoneGroups({ at: new Date("2026-07-01T12:00:00Z") });
  const all = groups.flatMap((g) => g.zones.map((z) => z.value));
  const label = (v) => groups.flatMap((g) => g.zones).find((z) => z.value === v)?.label;
  check("zones: chapter cities come first", groups[0].label === "Chapter cities" && groups[0].zones.some((z) => z.value === "Asia/Hong_Kong" && /^Hong Kong \(UTC\+8\)$/.test(z.label)));
  check("zones: the whole world is offered (300+)", new Set(all).size > 300, String(new Set(all).size));
  check("zones: places outside the chapters are there", ["Europe/Lisbon", "Africa/Lagos", "America/Sao_Paulo", "Asia/Kolkata", "Pacific/Auckland", "America/Halifax"].every((z) => all.includes(z)));
  check("zones: labels show city and today's offset", label("Europe/Lisbon") === "Lisbon (UTC+1)" && label("Asia/Kolkata") === "Kolkata (UTC+5:30)" && label("America/Sao_Paulo") === "Sao Paulo (UTC-3)" && label("UTC") === "UTC", `${label("Europe/Lisbon")} | ${label("Asia/Kolkata")} | ${label("America/Sao_Paulo")}`);
  check("zones: winter offsets follow the date", Z.offsetOf("Europe/Lisbon", new Date("2026-01-15T12:00:00Z")) === "UTC" && Z.offsetOf("America/New_York", new Date("2026-01-15T12:00:00Z")) === "UTC-5");
  check("zones: grouped by region, closest offsets together", groups.some((g) => g.label === "Europe") && groups.some((g) => g.label === "Africa") && groups.some((g) => g.label === "America"));
  check("zones: an old saved zone stays selectable", Z.zoneGroups({ current: "Mars/Olympus" })[0].zones[0].value === "Mars/Olympus");
  const old = Z.zoneGroups({ intl: { supportedValuesOf: undefined } }).flatMap((g) => g.zones.map((z) => z.value));
  check("zones: old browsers still get every chapter and a short world list", Object.values((await import("../src/lib/aiEvents.js")).CHAPTER_ZONES).every((z) => old.includes(z)) && old.includes("Europe/Lisbon") && old.length > 20);
  // H1 (Julie 18/12): type a city instead of scrolling.
  const at = new Date("2026-07-01T12:00:00Z");
  const first = (q) => Z.searchZones(q, { at })[0];
  check("zone search: a city that is a zone name", first("Lisbon")?.value === "Europe/Lisbon", JSON.stringify(first("Lisbon")));
  check("zone search: a city that is not a zone name", first("Seattle")?.value === "America/Los_Angeles" && /^Seattle → Los Angeles \(UTC-7\)$/.test(first("Seattle").label), JSON.stringify(first("Seattle")));
  check("zone search: chapter names", first("Milano")?.value === "Europe/Rome" && first("hong")?.value === "Asia/Hong_Kong");
  check("zone search: small letters, accents and part words", first("sao")?.value === "America/Sao_Paulo" && first("São Paulo")?.value === "America/Sao_Paulo" && first("abu dhabi")?.value === "Asia/Dubai" && first("buenos")?.value === "America/Argentina/Buenos_Aires", JSON.stringify([first("sao"), first("buenos")]));
  check("zone search: common art cities", Object.entries({ Barcelona: "Europe/Madrid", Mumbai: "Asia/Kolkata", Beijing: "Asia/Shanghai", "Cape Town": "Africa/Johannesburg", Miami: "America/New_York", Geneva: "Europe/Zurich", Lagos: "Africa/Lagos", Auckland: "Pacific/Auckland" }).every(([c, z]) => first(c)?.value === z));
  check("zone search: offsets", Z.searchZones("UTC+8", { at, limit: 50 }).some((h) => h.value === "Asia/Hong_Kong") && first("utc")?.value === "UTC");
  check("zone search: the best match comes first", first("Paris")?.value === "Europe/Paris" && first("London")?.value === "Europe/London");
  check("zone search: nothing typed, nothing listed; nonsense finds nothing", Z.searchZones("").length === 0 && Z.searchZones("zzqqxx").length === 0);
  check("zone search: every alias points at a real zone", Object.values(Z.CITY_ZONES).every((z) => { try { new Intl.DateTimeFormat("en", { timeZone: z }); return true; } catch { return false; } }));
  check("zone search: a short list, not hundreds", Z.searchZones("a", { at }).length <= 12);
  check("zone search: Enter picks, and does not submit the form", /e\.key === "Enter"\) \{ e\.preventDefault\(\); if \(hits\[0\]\) pick/.test(s("src/components/ZonePicker.jsx")));
  check("zones: every event form and the AI editor use the full list", /<ZonePicker value=\{value\.timezone\}/.test(s("src/components/EventWhenFields.jsx")) && /<ZonePicker value=\{f\.timezone\}/.test(s("src/components/AdminAiEventsPanel.jsx")) && /<ZoneOptions current=\{value\}/.test(s("src/components/ZonePicker.jsx")) && !/Europe\/Paris", "Asia\/Tokyo"/.test(s("src/components/EventWhenFields.jsx")));
}
for (const f of ["src/pages/EventCalendar.jsx", "src/pages/EventDetail.jsx"]) check(`${f}: range and status shown`, /formatRange\(/.test(s(f)) && /STATUS_LABEL\[status\]/.test(s(f)) && !/new Date\((ev|e|event)\.start_date\) < /.test(s(f)));

if (!process.env.AFC_DATES_CHILD) {
  // ---- D4: small pictures
  const { thumb } = await import("../src/lib/thumb.js");
  process.env.VITE_SUPABASE_URL = "https://abc.supabase.co";
  const img = await import("../api/img.js");
  const sharp = (await import("sharp")).default;
  const U = "https://abc.supabase.co/storage/v1/object/public/uploads/a b.webp";
  check("thumb: next size up, address encoded", thumb(U, 192, true) === "/api/img?w=320&src=" + encodeURIComponent(U));
  check("thumb: other pictures and dev untouched", thumb("/images/x.webp", 192, true) === "/images/x.webp" && thumb("https://evil.com/x.png", 192, true) === "https://evil.com/x.png" && thumb(U, 192, false) === U && thumb(null, 192, true) === null);
  const call = async (query) => { const r = { h: {}, setHeader(k, v) { this.h[k] = v; }, status(c) { this.c = c; return this; }, send(b) { this.b = b; } }; await img.default({ query }, r); return r; };
  const real = globalThis.fetch;
  const big = await sharp({ create: { width: 2000, height: 1500, channels: 3, background: "#c33" } }).jpeg().toBuffer();
  let asked = 0;
  globalThis.fetch = async () => { asked++; return new Response(big, { headers: { "content-type": "image/jpeg" } }); };
  let r = await call({ src: U, w: "320" });
  check("img: 320px webp, kept a year", r.c === 200 && (await sharp(r.b).metadata()).width === 320 && r.h["Content-Type"] === "image/webp" && /immutable/.test(r.h["Cache-Control"]), String(r.c));
  asked = 0;
  for (const q of [{ src: "https://evil.com/x.png", w: "320" }, { src: "https://abc.supabase.co/rest/v1/profiles", w: "320" }, { src: "https://abc.supabase.co/storage/v1/object/public/../x", w: "320" }, { src: U, w: "321" }, { src: U }]) check("img: refused " + JSON.stringify(q).slice(0, 60), (await call(q)).c === 400);
  check("img: refused ones are never fetched", asked === 0);
  globalThis.fetch = async () => new Response("<html>", { headers: { "content-type": "text/html" } });
  r = await call({ src: U, w: "320" });
  check("img: a page is not a picture, and the error is not cached", r.c === 415 && r.h["Cache-Control"] === "no-store");
  globalThis.fetch = real;
  check("events page and For you use small pictures", /<ThumbImage/.test(s("src/pages/EventCalendar.jsx")) && /data-pick-image/.test(s("src/components/EventDiscovery.jsx")));

  // Again as a visitor in each of these places.
  for (const TZ of ["Asia/Hong_Kong", "America/Los_Angeles", "Pacific/Auckland", "Africa/Lagos", "UTC"]) {
    const r = spawnSync("npx vite-node --mode test scripts/verify-event-dates.mjs", { shell: true, env: { ...process.env, TZ, AFC_DATES_CHILD: "1" }, encoding: "utf8" });
    const m = /— (\d+) passed, (\d+) failed/.exec(r.stdout || "");
    if (!m) fails.push(`${TZ}: did not run ${(r.stderr || "").slice(0, 200)}`);
    else { pass += +m[1]; if (+m[2]) fails.push(...r.stdout.split("\n").filter((x) => /✗/.test(x))); }
  }
}
console.log(`verify:event-dates — ${pass} passed, ${fails.length} failed`);
if (fails.length) { for (const f of fails) console.log("  ✗", f); process.exit(1); }
process.exit(0);
