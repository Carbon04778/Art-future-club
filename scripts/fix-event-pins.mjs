/**
 * J1 (Julie 19/12): put events that sit on their gallery's pin, but whose own
 * address is somewhere else, where their address is.
 *
 * Only current and upcoming events that sit EXACTLY on the pin of a listing
 * with the venue's name, and have an address, are looked at. Each is placed
 * again with the app's own rule (src/lib/eventPlace.js), looking addresses up
 * the way the browser does (OpenStreetMap, about one a second).
 *
 *   npx vite-node scripts/fix-event-pins.mjs --test --out <plan.json>   dry run on TEST: writes the plan file only
 *   npx vite-node scripts/fix-event-pins.mjs --out <plan.json>          dry run on LIVE
 *   npx vite-node scripts/fix-event-pins.mjs [--test] --commit <plan.json> --yes
 *                                     applies exactly that reviewed plan
 *
 * The plan:
 *   move  — the event's address is elsewhere: the new pin.
 *   clear — "Online", "TBA" and the like: no pin.
 *   check — moves that cannot be trusted (an address with no city or
 *           postcode): listed, NOT applied unless --include-check.
 *   An address that cannot be found keeps its pin (the old one may be right).
 * Writes nothing but the plan file unless --commit is given. A commit only
 * updates an event whose pin is still the one in the plan.
 */
import fs from "node:fs";
import { base44 } from "../src/api/base44Client.js";
import * as P from "../src/lib/eventPlace.js";
import { addressCandidates } from "../src/lib/addressQuery.js";

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const has = (k) => process.argv.includes(k);
const env = {};
for (const f of [".env", ".env.local"]) {
  try { for (const l of fs.readFileSync(f, "utf8").split(/\r?\n/)) { const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(l); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); } } catch { /* no file */ }
}
const TEST = has("--test");
const U = TEST ? env.COPY_SUPABASE_URL : env.VITE_SUPABASE_URL;
const K = TEST ? env.COPY_SUPABASE_SERVICE_ROLE_KEY : env.SUPABASE_SERVICE_ROLE_KEY;
if (!U || !K) throw new Error("Missing database settings in .env");
const WHERE = TEST ? "TEST" : "LIVE";
const H = { apikey: K, Authorization: "Bearer " + K };
const get = async (p) => { const r = await fetch(U + "/rest/v1/" + p, { headers: H }); if (!r.ok) throw new Error(p + " " + r.status + " " + (await r.text())); return r.json(); };
const n = (s) => String(s || "").trim().toLowerCase();
const same = (a, b) => a != null && b != null && Math.abs(Number(a) - Number(b)) < 1e-6;

if (has("--commit")) {
  const file = arg("--commit");
  if (!has("--yes")) throw new Error(`Add --yes to write to the ${WHERE} database.`);
  const plan = JSON.parse(fs.readFileSync(file, "utf8"));
  if (plan.where !== WHERE) throw new Error(`This plan was made on ${plan.where}, not ${WHERE}.`);
  const rows = plan.rows.filter((r) => r.action === "move" || r.action === "clear" || (r.action === "check" && has("--include-check")));
  let done = 0, skipped = 0;
  for (const r of rows) {
    // Only if the pin is still the one the plan saw (nobody fixed it meanwhile).
    const at = (k) => (r.from[k] == null ? `${k}=is.null` : `${k}=eq.${r.from[k]}`);
    const q = `event?id=eq.${r.id}&${at("geo_lat")}&${at("geo_lng")}`;
    const res = await fetch(U + "/rest/v1/" + q, { method: "PATCH", headers: { ...H, "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify(r.action === "clear" || !r.to ? { geo_lat: null, geo_lng: null } : r.to) });
    if (!res.ok) throw new Error(`event ${r.id}: ${res.status} ${await res.text()}`);
    const out = await res.json();
    if (out.length === 1) done++; else skipped++;
  }
  console.log(`${WHERE}: updated ${done} events, ${skipped} skipped (pin changed since the plan).`);
  process.exit(0);
}

// ---- dry run
const out = arg("--out");
if (!out) throw new Error("Give --out <plan.json>");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cache = {};
base44.functions.invoke = async (name, { address }) => {
  if (address in cache) { if (!cache[address]) throw new Error("not found"); return cache[address]; }
  for (const q of addressCandidates(address)) {
    const u = new URL("https://nominatim.openstreetmap.org/search");
    u.searchParams.set("q", q); u.searchParams.set("format", "json"); u.searchParams.set("limit", "1");
    const r = await fetch(u, { headers: { Accept: "application/json", "User-Agent": "event-address-check/1.0" } });
    await sleep(1200);
    if (!r.ok) throw new Error("lookup " + r.status);
    const [h] = await r.json();
    if (h) return (cache[address] = { lat: +h.lat, lng: +h.lon, where: h.display_name });
  }
  cache[address] = null;
  throw new Error("not found");
};
const today = new Date().toISOString().slice(0, 10);
const events = await get("event?select=id,title,venue,address,geo_lat,geo_lng&geo_lat=not.is.null&or=(end_date.gte." + today + ",and(end_date.is.null,start_date.gte." + today + "))&limit=5000");
const listings = await get("collector_profile?select=id,display_name,address,geo_lat,geo_lng&status=eq.approved&geo_lat=not.is.null&limit=10000");
const byName = {};
for (const l of listings) (byName[n(l.display_name)] ||= []).push(l);
base44.entities.CollectorProfile.page = async ({ search }) => ({ rows: byName[n(search.q)] || [] });

const rows = [];
for (const e of events) {
  const known = byName[n(e.venue)] || [];
  if (!e.address || !known.some((l) => same(l.geo_lat, e.geo_lat) && same(l.geo_lng, e.geo_lng))) continue;
  const from = { geo_lat: Number(e.geo_lat), geo_lng: Number(e.geo_lng) };
  const base = { id: e.id, title: e.title, venue: e.venue, address: e.address, from };
  if (P.NOWHERE.test(e.address)) { rows.push({ ...base, action: "clear" }); continue; }
  const to = await P.placeEvent({ venue: e.venue, address: e.address });
  if (to.geo_lat == null) { rows.push({ ...base, action: "keep", why: "address not found" }); continue; }
  const km = P.km(from, to);
  if (km < 1e-6) { rows.push({ ...base, action: "same" }); continue; }
  // No city and no postcode: the look-up may have picked a same-named street elsewhere.
  const vague = String(e.address).split(",").filter((x) => x.trim()).length < 2 && !/\b\d{4,5}\b|[A-Z]\d[A-Z]\s?\d[A-Z]\d|\b[A-Z]{1,2}\d{1,2}[A-Z]?\s?\d[A-Z]{2}\b/i.test(e.address);
  rows.push({ ...base, action: vague ? "check" : "move", to, km: Math.round(km * 10) / 10, found: cache[e.address]?.where || null });
}
fs.writeFileSync(out, JSON.stringify({ where: WHERE, made: new Date().toISOString(), rows }, null, 1));
const c = (a) => rows.filter((r) => r.action === a).length;
console.log(`${WHERE} dry run — nothing written. ${rows.length} events on a gallery pin with an address of their own:`);
console.log(`  same place: ${c("same")} | move: ${c("move")} | clear (online/TBA): ${c("clear")} | check by hand: ${c("check")} | not found, pin kept: ${c("keep")}`);
for (const r of rows.filter((x) => x.action === "check")) console.log(`  CHECK ${r.km} km | ${r.title.slice(0, 40)} | ${r.venue} | ${r.address.slice(0, 60)}`);
console.log(`Plan: ${out}`);
