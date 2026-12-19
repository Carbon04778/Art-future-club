import { base44 } from "@/api/base44Client";

/**
 * Where an event is, for the map (B7, corrected by J1 in docs/CLIENT-REQUESTS.md).
 *
 * J1 (Julie 19/12): "its using the gallery locations for the event address
 * that is in the event ... sometimes the event are at different locations to
 * the gallery and sometimes the galleries have multiple locations". The
 * event's OWN address now decides:
 *
 *   1. The event has an address that is a known listing's address (the pin
 *      passed in, or a listing whose name is the venue), written alike: that
 *      listing's exact pin.
 *   2. Otherwise the address is looked up (geocodeAddress, like the gallery
 *      editor's Locate button). If that lands right beside such a listing,
 *      the listing's exact pin; else the looked-up point.
 *   3. No address at all: the pin passed in, then the one listing whose name
 *      is the venue (the old B7 rule, now only when nothing else is known).
 *
 * A gallery's pin is never used for an address that is somewhere else, and
 * of a gallery's several listings the one at the event's address is chosen.
 *
 * Returns { geo_lat, geo_lng }, or {} when nothing can place it. Never
 * throws: an event that cannot be placed is still saved — it just is not on
 * the map until its venue or address is.
 */
const num = (v) => (v == null || v === "" ? null : Number(v));
const hasPin = (p) => !!p && num(p.geo_lat) != null && num(p.geo_lng) != null && Number.isFinite(num(p.geo_lat)) && Number.isFinite(num(p.geo_lng));
const asPin = (p) => ({ geo_lat: num(p.geo_lat), geo_lng: num(p.geo_lng) });

/** Words of an address, for comparing two ways of writing it. */
const WORD_SWAP = {
  street: "st", avenue: "ave", road: "rd", drive: "dr", lane: "ln", place: "pl", boulevard: "blvd", square: "sq",
  west: "w", east: "e", north: "n", south: "s",
  ontario: "on", quebec: "qc", "québec": "qc", california: "ca", massachusetts: "ma", maine: "me",
  milan: "milano", "zürich": "zurich",
};
export const addressWords = (s) => String(s || "")
  .toLowerCase()
  .normalize("NFKC")
  .split(/[^\p{L}\p{N}]+/u)
  .filter(Boolean)
  .map((w) => WORD_SWAP[w] || w);

/**
 * Is `a` the same place as the listing address `b`, written differently?
 * Every house number of the listing's address must be in the event's, and
 * most of its other words too ("Via Statuto, 13, Milano" = "Via Statuto 13
 * 20121 Milano (MI)"; "5130 W. Edgewood Pl., Los Angeles" ≠ "520 W. 20th St.
 * New York").
 */
export function sameAddress(a, b) {
  const x = new Set(addressWords(a)), y = addressWords(b);
  if (!x.size || !y.length) return false;
  const nums = y.filter((w) => /\d/.test(w) && !/^\d{5,}$/.test(w)); // house / unit numbers, not postcodes
  const words = y.filter((w) => !/\d/.test(w) && w.length > 1);
  if (!nums.length || !nums.every((w) => x.has(w))) return false;
  const shared = words.filter((w) => x.has(w)).length;
  return words.length ? shared / words.length >= 0.6 : true;
}

/** Kilometres between two points. */
export function km(a, b) {
  const r = (d) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.geo_lat - a.geo_lat) / 2) ** 2 + Math.cos(r(a.geo_lat)) * Math.cos(r(b.geo_lat)) * Math.sin(r(b.geo_lng - a.geo_lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** A looked-up point this close to a listing's pin is that listing. */
export const SNAP_KM = 0.25;
/** Further than this from every location of the gallery: checked again. */
export const FAR_KM = 50;
/** Addresses that are not a place. */
export const NOWHERE = /^\s*(online( only| exhibition| event)?|virtual|digital|tba|tbc|to be (announced|confirmed)|various( locations| venues)?)\s*[.!]?\s*$/i;
/**
 * The place parts of a listing's address, city first where it can tell:
 * every part after the street that is not a postcode, a unit or a two-letter
 * code. "1134 Dupont Street, Toronto, ON, M6R 1A4, Canada" -> Toronto, Canada.
 */
export function placesOf(address) {
  const parts = String(address || "").split(",").map((p) => p.trim()).slice(1)
    .filter((p) => p.length > 2 && !/\d/.test(p));
  return parts.slice(-2);
}
export const cityOf = (address) => placesOf(address)[0] || "";
/** A real street address has a house number standing on its own ("38 White St", "11-13 rue"), not "MKG127". */
export const hasHouseNumber = (s) => /(^|[\s,#])\d+[a-z]?(-\d+)?([\s,]|$)/i.test(String(s || ""));

async function venueListings(venue) {
  const name = String(venue || "").trim().toLowerCase();
  if (!name) return [];
  try {
    const { rows } = await base44.entities.CollectorProfile.page({
      where: { status: "approved" },
      search: { q: String(venue).trim(), columns: ["display_name"] },
      columns: "id,display_name,address,geo_lat,geo_lng",
      limit: 25,
    });
    return (rows || []).filter((r) => String(r.display_name || "").trim().toLowerCase() === name && hasPin(r));
  } catch {
    return [];
  }
}

async function lookUp(addr) {
  try {
    const res = await base44.functions.invoke("geocodeAddress", { address: addr });
    const hit = res?.data || res;
    const lat = num(hit?.lat), lng = num(hit?.lng);
    if (!res?.error && lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng)) return { geo_lat: lat, geo_lng: lng };
  } catch {
    /* not placed */
  }
  return null;
}

export async function placeEvent({ venue, address, pin } = {}) {
  const addr = String(address || "").trim();
  const known = [...(hasPin(pin) ? [pin] : []), ...(await venueListings(venue))];

  if (!addr) {
    if (hasPin(pin)) return asPin(pin);
    // Two listings of the same name in different places: ambiguous, not guessed.
    const places = new Set(known.map((r) => `${num(r.geo_lat)},${num(r.geo_lng)}`));
    return places.size === 1 ? asPin(known[0]) : {};
  }

  // Not a place at all: no pin.
  if (NOWHERE.test(addr)) return {};

  const written = known.find((r) => sameAddress(addr, r.address));
  if (written) return asPin(written);

  let hit = await lookUp(addr);
  // Far from every location of the gallery: often the address just leaves out
  // its city ("12P Smithfield", "H303, Hollywood" are in Hong Kong). Try it in
  // each of the gallery's cities; only a result in that city counts.
  const far = (p) => known.length > 0 && known.every((r) => km(p, asPin(r)) > FAR_KM);
  if (known.length && (!hit || far(hit))) {
    const cities = [...new Set(known.flatMap((r) => placesOf(r.address)))].slice(0, 4);
    for (const city of cities) {
      if (addressWords(addr).join(" ").includes(addressWords(city).join(" "))) continue;
      const local = await lookUp(`${addr}, ${city}`);
      if (local && !far(local)) { hit = local; break; }
    }
    // Still far, and no house number to show it is a real street address
    // (a pasted menu, a building name): not trusted.
    if (hit && far(hit) && !hasHouseNumber(addr)) hit = null;
  }
  if (!hit) return {};
  const close = known.map((r) => ({ r, d: km(hit, asPin(r)) })).filter((x) => x.d <= SNAP_KM).sort((a, b) => a.d - b.d)[0];
  return close ? asPin(close.r) : hit;
}

/**
 * J1: after an AI draft is published. The database copies the gallery's pin
 * only when the event is at the gallery (043); otherwise the pin is empty and
 * is filled here from the event's own address. Never throws: a pin that
 * cannot be set leaves the event published, just not on the map yet.
 */
export async function placePublishedDraft(draftId) {
  try {
    const [draft] = await base44.entities.AiEventDraft.filter({ id: draftId }, null, 1, "id,event_id");
    if (!draft?.event_id) return false;
    const [ev] = await base44.entities.Event.filter({ id: draft.event_id }, null, 1, "id,venue,address,geo_lat,geo_lng");
    if (!ev || ev.geo_lat != null) return false;
    const place = await placeEvent({ venue: ev.venue, address: ev.address });
    if (!Object.keys(place).length) return false;
    await base44.entities.Event.update(ev.id, place);
    return true;
  } catch {
    return false;
  }
}

/**
 * The position to save with an event, given what changed. A new event, or
 * one whose venue or address changed, is placed again; an edit that leaves
 * both alone keeps the position it has (an admin may have corrected it).
 */
export async function eventPosition(next, prev = null, pin = null) {
  const moved = !prev
    || String(prev.venue || "").trim() !== String(next.venue || "").trim()
    || String(prev.address || "").trim() !== String(next.address || "").trim()
    || prev.geo_lat == null;
  if (!moved) return {};
  const place = await placeEvent({ venue: next.venue, address: next.address, pin });
  // Moved but now unplaceable: clear the old position rather than leave the
  // event on the map somewhere it no longer is.
  return Object.keys(place).length ? place : prev ? { geo_lat: null, geo_lng: null } : {};
}
