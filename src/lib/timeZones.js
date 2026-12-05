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
