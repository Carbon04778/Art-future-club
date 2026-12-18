/**
 * Every time zone in the world, for the event forms (Julie, 03/12: "we need to
 * have normal time zones not just the time zones of the chapters").
 *
 * The chapter cities come first; then every zone the browser knows, grouped by
 * region and labelled "Lisbon (UTC+0)". Old browsers without the full list
 * fall back to a short list that still covers every chapter.
 */
import { CHAPTER_ZONES } from "@/lib/aiEvents";
import { CHAPTER_NAMES } from "@/lib/chaptersData";
import { zoneLabel } from "@/lib/eventDates";

const FALLBACK = [
  ...Object.values(CHAPTER_ZONES),
  "Europe/Paris", "Europe/Berlin", "Europe/Madrid", "Europe/Lisbon", "Europe/Amsterdam",
  "Asia/Tokyo", "Asia/Singapore", "Asia/Seoul", "Asia/Shanghai", "Asia/Dubai", "Asia/Kolkata",
  "Australia/Sydney", "Australia/Melbourne", "Pacific/Auckland",
  "America/Chicago", "America/Denver", "America/Mexico_City", "America/Sao_Paulo", "America/Vancouver",
  "Africa/Johannesburg", "Africa/Lagos", "Africa/Cairo", "UTC",
];

/**
 * Browsers still list some places by old names ("Asia/Calcutta"). Show today's
 * name instead — both work the same — when this browser accepts it.
 */
const MODERN = {
  "Asia/Calcutta": "Asia/Kolkata", "Asia/Saigon": "Asia/Ho_Chi_Minh", "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon", "Europe/Kiev": "Europe/Kyiv", "Africa/Asmera": "Africa/Asmara",
  "America/Godthab": "America/Nuuk", "Atlantic/Faeroe": "Atlantic/Faroe",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
};
const accepted = (z) => { try { new Intl.DateTimeFormat("en-US", { timeZone: z }); return true; } catch { return false; } };

/** Every zone name, e.g. "Europe/Lisbon". */
export function allZones(intl = Intl) {
  try {
    const z = intl.supportedValuesOf?.("timeZone");
    if (Array.isArray(z) && z.length > 50) {
      const names = z.map((x) => (MODERN[x] && accepted(MODERN[x]) ? MODERN[x] : x));
      return [...new Set(names.includes("UTC") ? names : [...names, "UTC"])];
    }
  } catch { /* old browser */ }
  return [...new Set(FALLBACK)];
}

/** "UTC+8", "UTC-5", "UTC+5:30", "UTC" — today's offset, so summer time shows. */
export function offsetOf(zone, at = new Date()) {
  try {
    const name = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "shortOffset" })
      .formatToParts(at).find((p) => p.type === "timeZoneName")?.value || "";
    return /^(GMT|UTC)([+-]0(:00)?)?$/.test(name) ? "UTC" : name.replace(/^GMT/, "UTC");
  } catch { return ""; }
}

/** "Hong Kong (UTC+8)" */
export function zoneOptionLabel(zone, at) {
  if (zone === "UTC") return "UTC";
  const off = offsetOf(zone, at);
  return off ? `${zoneLabel(zone)} (${off})` : zoneLabel(zone);
}

/** Sorts zones by offset, then name, so neighbours sit together. */
const minutes = (zone, at) => {
  const m = /UTC([+-])(\d+)(?::(\d+))?/.exec(offsetOf(zone, at));
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0)) : 0;
};

/**
 * [{ label, zones: [{ value, label }] }] — "Chapter cities" first, then one group
 * per region. `current` is kept even when it is not in the list (old events).
 */
export function zoneGroups({ current = "", at = new Date(), intl = Intl } = {}) {
  const opt = (z) => ({ value: z, label: zoneOptionLabel(z, at) });
  const chapterZones = [...new Set(CHAPTER_NAMES.map((c) => CHAPTER_ZONES[c]).filter(Boolean))];
  const chapters = chapterZones.map((z) => ({
    value: z,
    label: `${CHAPTER_NAMES.filter((c) => CHAPTER_ZONES[c] === z).join(" / ")} (${offsetOf(z, at) || zoneLabel(z)})`,
  }));
  const regions = new Map();
  for (const z of allZones(intl)) {
    if (z === "UTC") continue;
    const region = z.includes("/") ? z.split("/")[0] : "Other";
    if (!regions.has(region)) regions.set(region, []);
    regions.get(region).push(z);
  }
  const groups = [{ label: "Chapter cities", zones: chapters }];
  for (const region of [...regions.keys()].sort()) {
    const zones = regions.get(region).sort((a, b) => minutes(a, at) - minutes(b, at) || zoneLabel(a).localeCompare(zoneLabel(b)));
    groups.push({ label: region, zones: zones.map(opt) });
  }
  groups.push({ label: "Universal", zones: [opt("UTC")] });
  const known = new Set(groups.flatMap((g) => g.zones.map((z) => z.value)));
  if (current && !known.has(current)) groups.unshift({ label: "Saved", zones: [opt(current)] });
  return groups;
}

/*
 * H1 (Julie, 18/12): "its really hard to find, can we had a search bar so i
 * can just type in the city?"
 *
 * The world list only names one city per zone ("Los Angeles", not "Seattle").
 * These are the art cities people will type that are not zone names
 * themselves, each pointing at the zone it keeps time with.
 */
export const CITY_ZONES = {
  // North America
  Seattle: "America/Los_Angeles", "San Francisco": "America/Los_Angeles", "San Diego": "America/Los_Angeles",
  Portland: "America/Los_Angeles", "Las Vegas": "America/Los_Angeles", "Palm Springs": "America/Los_Angeles",
  Oakland: "America/Los_Angeles", "Santa Monica": "America/Los_Angeles", "Santa Fe": "America/Denver",
  Phoenix: "America/Phoenix", "Salt Lake City": "America/Denver", Dallas: "America/Chicago",
  Houston: "America/Chicago", Austin: "America/Chicago", "New Orleans": "America/Chicago",
  Minneapolis: "America/Chicago", "St. Louis": "America/Chicago", "Kansas City": "America/Chicago",
  Boston: "America/New_York", Washington: "America/New_York", "Washington DC": "America/New_York",
  Philadelphia: "America/New_York", Miami: "America/New_York", Atlanta: "America/New_York",
  Brooklyn: "America/New_York", Baltimore: "America/New_York", Pittsburgh: "America/New_York",
  Charlotte: "America/New_York", Orlando: "America/New_York", "Palm Beach": "America/New_York",
  Montreal: "America/Toronto", Ottawa: "America/Toronto", Quebec: "America/Toronto",
  Calgary: "America/Edmonton", Honolulu: "Pacific/Honolulu", Guadalajara: "America/Mexico_City",
  Oaxaca: "America/Mexico_City",
  // South America
  "Rio de Janeiro": "America/Sao_Paulo", Brasilia: "America/Sao_Paulo",
  // Europe
  Manchester: "Europe/London", Edinburgh: "Europe/London", Glasgow: "Europe/London", Liverpool: "Europe/London",
  Bristol: "Europe/London", Birmingham: "Europe/London", Oxford: "Europe/London", Cambridge: "Europe/London",
  Milan: "Europe/Rome", Milano: "Europe/Rome", Florence: "Europe/Rome", Venice: "Europe/Rome",
  Turin: "Europe/Rome", Naples: "Europe/Rome", Bologna: "Europe/Rome",
  Geneva: "Europe/Zurich", Basel: "Europe/Zurich", Bern: "Europe/Zurich", Lausanne: "Europe/Zurich", Lugano: "Europe/Zurich",
  Munich: "Europe/Berlin", Hamburg: "Europe/Berlin", Cologne: "Europe/Berlin", Frankfurt: "Europe/Berlin",
  Düsseldorf: "Europe/Berlin", Leipzig: "Europe/Berlin", Dresden: "Europe/Berlin",
  Barcelona: "Europe/Madrid", Valencia: "Europe/Madrid", Seville: "Europe/Madrid", Bilbao: "Europe/Madrid",
  Marseille: "Europe/Paris", Lyon: "Europe/Paris", Nice: "Europe/Paris", Bordeaux: "Europe/Paris", Arles: "Europe/Paris",
  Porto: "Europe/Lisbon", Rotterdam: "Europe/Amsterdam", "The Hague": "Europe/Amsterdam",
  Antwerp: "Europe/Brussels", Ghent: "Europe/Brussels", Salzburg: "Europe/Vienna",
  Krakow: "Europe/Warsaw", Kraków: "Europe/Warsaw", Gothenburg: "Europe/Stockholm",
  Thessaloniki: "Europe/Athens", "St Petersburg": "Europe/Moscow", "Saint Petersburg": "Europe/Moscow",
  Kiev: "Europe/Kyiv",
  // Middle East and Africa
  "Abu Dhabi": "Asia/Dubai", Sharjah: "Asia/Dubai", Doha: "Asia/Qatar", "Tel Aviv": "Asia/Jerusalem",
  Marrakech: "Africa/Casablanca", "Cape Town": "Africa/Johannesburg", Durban: "Africa/Johannesburg",
  Abuja: "Africa/Lagos", Accra: "Africa/Accra", Dakar: "Africa/Dakar",
  // Asia and Pacific
  Beijing: "Asia/Shanghai", Shenzhen: "Asia/Shanghai", Guangzhou: "Asia/Shanghai", Hangzhou: "Asia/Shanghai",
  Chengdu: "Asia/Shanghai", Kowloon: "Asia/Hong_Kong", Osaka: "Asia/Tokyo", Kyoto: "Asia/Tokyo", Busan: "Asia/Seoul",
  Mumbai: "Asia/Kolkata", Bombay: "Asia/Kolkata", Delhi: "Asia/Kolkata", "New Delhi": "Asia/Kolkata",
  Bangalore: "Asia/Kolkata", Bengaluru: "Asia/Kolkata", Chennai: "Asia/Kolkata", Calcutta: "Asia/Kolkata",
  Hanoi: "Asia/Bangkok", "Ho Chi Minh City": "Asia/Ho_Chi_Minh", Saigon: "Asia/Ho_Chi_Minh",
  Bali: "Asia/Makassar", Denpasar: "Asia/Makassar", Kaohsiung: "Asia/Taipei", Taichung: "Asia/Taipei",
  Tainan: "Asia/Taipei", Canberra: "Australia/Sydney", Wellington: "Pacific/Auckland",
};

/** "São Paulo" and "sao_paulo" both read "sao paulo". */
const fold = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[_./-]+/g, " ").replace(/\s+/g, " ").trim();

/**
 * Zones matching what was typed: a city ("Seattle"), a zone ("Lisbon"), a
 * region ("Europe") or an offset ("UTC+8"). Best first: names that start with
 * the text, then the rest. Each result says which zone it sets.
 */
export function searchZones(query, { at = new Date(), intl = Intl, limit = 12 } = {}) {
  const q = fold(query);
  if (!q) return [];
  const out = new Map();
  const add = (value, label, rank) => {
    const had = out.get(value);
    if (!had || rank < had.rank) out.set(value, { value, label, rank });
  };
  const offQ = q.replace(/\s+/g, "").replace(/^gmt/, "utc");
  const rankOf = (name) => {
    const n = fold(name);
    if (n === q) return 0;
    if (n.startsWith(q)) return 1;
    if (n.split(" ").some((w) => w.startsWith(q))) return 2;
    return n.includes(q) ? 3 : -1;
  };
  for (const [city, zone] of Object.entries(CITY_ZONES)) {
    const r = rankOf(city);
    if (r >= 0) add(zone, `${city} → ${zoneOptionLabel(zone, at)}`, r);
  }
  for (const [chapter, zone] of Object.entries(CHAPTER_ZONES)) {
    const r = rankOf(chapter);
    if (r >= 0) add(zone, `${chapter} → ${zoneOptionLabel(zone, at)}`, r);
  }
  for (const zone of allZones(intl)) {
    const label = zoneOptionLabel(zone, at);
    const r = Math.min(...[rankOf(zoneLabel(zone)), rankOf(zone)].map((x) => (x < 0 ? 9 : x)));
    if (r < 9) add(zone, label, r);
    else if (/^utc[+-]?\d/.test(offQ) && offsetOf(zone, at).toLowerCase().replace(/\s+/g, "") === offQ) add(zone, label, 4);
    else if (offQ === "utc" && zone === "UTC") add(zone, label, 0);
  }
  return [...out.values()].sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label))
    .slice(0, limit).map(({ value, label }) => ({ value, label }));
}
