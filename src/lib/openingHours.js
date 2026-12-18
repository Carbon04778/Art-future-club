/**
 * Reads a gallery's opening hours, written as free text, into times per day
 * (H2, Julie 18/12: "can the time automaticaly be the opening hours of the
 * gallery and when i check them if something is different I can go in and
 * edit then").
 *
 *   "Tuesday–Saturday 11am–6pm"                 Tue–Sat 11:00–18:00
 *   "Wed–Fri 12–5 pm, Sat 12–3 pm"              Wed–Fri 12:00–17:00, Sat 12:00–15:00
 *   "Mon–Fri 9:30am–5:30pm; Sat by appointment" Mon–Fri only
 *   "Aperti da martedì a sabato in orario 11-19" Tue–Sat 11:00–19:00
 *   "By appointment only"                        nothing
 *
 * Anything it cannot read clearly gives nothing, so a time is never invented:
 * the form then stays empty, as before.
 */

const DAY_WORDS = [
  // English, then Italian, French, Spanish, German (full names only).
  [0, "sun(?:day)?s?|domenica|dimanche|domingo|sonntag"],
  [1, "mon(?:day)?s?|luned[iì]|lundi|lunes|montag"],
  [2, "tue(?:s|sday)?s?|marted[iì]|mardi|martes|dienstag"],
  [3, "wed(?:s|nesday)?s?|mercoled[iì]|mercredi|mi[eé]rcoles|mittwoch"],
  [4, "thu(?:r|rs|rsday)?s?|gioved[iì]|jeudi|jueves|donnerstag"],
  [5, "fri(?:day)?s?|venerd[iì]|vendredi|viernes|freitag"],
  [6, "sat(?:urday)?s?|sabato|samedi|s[aá]bado|samstag"],
];
const ALL = [0, 1, 2, 3, 4, 5, 6];
const GROUPS = [
  [ALL, "daily|every ?day|7 days(?: a week)?|tutti i giorni|tous les jours|todos los d[ií]as|t[aä]glich"],
  [[1, 2, 3, 4, 5], "weekdays"],
  [[0, 6], "weekends?"],
];
const DAY = DAY_WORDS.map(([, w]) => `(?:${w})`).join("|");
const T = "(\\d{1,2})(?:[:.h,](\\d{2}))?\\s*(a\\.?m\\.?|p\\.?m\\.?)?";
const TO = "(?:-|to|through|thru|until|till|bis|au|al|a|à)";
/** The two ends of a day range: "tuesday-saturday" -> [2, 6]. */
const RANGE_ENDS = new RegExp(`^(${DAY})\\.?\\s*${TO}\\s*(${DAY})\\.?$`, "i");
const TOKEN = new RegExp([
  `(?<time>${T}\\s*(?:-|to|until|till|bis|alle|[àa])\\s*${T})`,
  `(?<range>(?:${DAY})\\.?\\s*(?:-|to|through|thru|until|till|bis|au|al|a|à)\\s*(?:${DAY})\\.?)`,
  `(?<group>${GROUPS.map(([, w]) => `(?:${w})`).join("|")})`,
  `(?<day>(?:${DAY})\\.?)`,
  "(?<skip>closed|chiuso|ferm[ée]|geschlossen|cerrado|appointment|appuntamento|rendez-vous|cita|vereinbarung|appt)",
  "(?<sep>[;|\\n·•]|\\. )",
].join("|"), "gi");

const dayOf = (word) => {
  const w = word.replace(/\.$/, "");
  const hit = DAY_WORDS.find(([, re]) => new RegExp(`^(?:${re})$`, "i").test(w));
  return hit ? hit[0] : null;
};
const span = (a, b) => { const out = []; for (let d = a; ; d = (d + 1) % 7) { out.push(d); if (d === b || out.length > 7) break; } return out; };

const hm = (h, m) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
const mins = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
const suffix = (s) => (s ? (/^p/i.test(s) ? "pm" : "am") : null);
const to24 = (h, suf) => (suf === "pm" && h < 12 ? h + 12 : suf === "am" && h === 12 ? 0 : h);

/** "11am-6pm" -> ["11:00", "18:00"], or null when it does not look like opening hours. */
function readRange(g) {
  const [h1, m1 = "0", s1, h2, m2 = "0", s2] = g;
  let a = Number(h1), b = Number(h2);
  const ma = Number(m1), mb = Number(m2);
  if (a > 24 || b > 24 || ma > 59 || mb > 59) return null;
  const sa = suffix(s1), sb = suffix(s2);
  if (sa || sb) {
    if (sa) {
      a = to24(a, sa);
      // "11:00 AM to 2:00": a closing time without am/pm is after the opening.
      b = sb ? to24(b, sb) : (to24(b, sa) * 60 + mb > a * 60 + ma ? to24(b, sa) : to24(b, "pm"));
    } else {
      b = to24(b, sb);
      // "12-5 pm", "10-6 pm": the first time takes the second's pm unless that
      // would put it after the closing time ("10-6 pm" opens at 10 am).
      if (to24(a, sb) * 60 + ma < b * 60 + mb) a = to24(a, sb);
    }
  } else {
    // No am/pm: 24-hour clock ("14:30-18:00"), or a gallery day written short:
    // "12:00-7:00" and "11-4" close in the afternoon, "3-6" is afternoon too.
    if (a < 7 && b <= 12) { a += 12; if (b < 12) b += 12; }
    if (b * 60 + mb <= a * 60 + ma && b < 12) b += 12;
  }
  const open = a * 60 + ma, close = b * 60 + mb;
  if (!(open >= 5 * 60 && close > open && close <= 24 * 60)) return null;
  return [hm(a, ma), hm(b === 24 ? 23 : b, b === 24 ? 59 : mb)];
}

/**
 * { 0..6: { open: "HH:MM", close: "HH:MM" } } for the days the text clearly
 * gives times for (0 = Sunday). Empty when nothing is clear.
 */
export function parseOpeningHours(text) {
  const s = String(text || "").toLowerCase()
    .replace(/[–—−‐⏤]/g, "-").replace(/\bnoon\b/g, "12pm").replace(/\bmidday\b/g, "12pm")
    .replace(/(\d)\s*o'?clock/g, "$1");
  const days = {};
  let pending = [], last = [], skipping = false, sawTime = false;
  for (const m of s.matchAll(TOKEN)) {
    const g = m.groups;
    if (g.sep) { skipping = false; continue; }
    if (g.skip) { pending = []; skipping = true; continue; }
    if (g.range || g.group || g.day) {
      if (skipping) continue;
      // Days after a time start a new list ("Mon-Fri 10-6 Sat 11-4").
      if (!pending.length) last = [];
      if (g.range) {
        const ends = RANGE_ENDS.exec(g.range.trim());
        const [a, b] = ends ? [dayOf(ends[1]), dayOf(ends[2])] : [null, null];
        if (a != null && b != null) pending.push(...span(a, b));
      } else if (g.group) {
        pending.push(...GROUPS.find(([, w]) => new RegExp(`^(?:${w})$`, "i").test(g.group))[0]);
      } else {
        const d = dayOf(g.day);
        if (d != null) pending.push(d);
      }
      continue;
    }
    if (g.time) {
      // Groups 2-7: hour, minutes, am/pm of the opening, then of the closing.
      const r = readRange([m[2], m[3], m[4], m[5], m[6], m[7]]);
      if (!r) continue;
      skipping = false;
      // No day named at all before the first time: every day ("11am-6pm").
      const target = pending.length ? pending : last.length ? last : sawTime ? [] : ALL;
      for (const d of target) {
        const had = days[d];
        // A second range for the same days ("11-1 / 2-7"): open to close.
        days[d] = had && last === target
          ? { open: mins(r[0]) < mins(had.open) ? r[0] : had.open, close: mins(r[1]) > mins(had.close) ? r[1] : had.close }
          : { open: r[0], close: r[1] };
      }
      last = target; pending = []; sawTime = true;
    }
  }
  return days;
}

/** Weekday of "2026-12-18" (0 = Sunday), the same wherever the browser is. */
const weekday = (date) => new Date(`${String(date).slice(0, 10)}T12:00:00Z`).getUTCDay();

/**
 * Times for an event starting on `date`: that day's hours, or — when the
 * gallery is not open that day — its usual hours (the most common ones).
 * { start, end, sameDay } or null when the text gives nothing clear.
 */
export function hoursFor(text, date) {
  const days = parseOpeningHours(text);
  const keys = Object.keys(days);
  if (!keys.length) return null;
  const d = date ? weekday(date) : NaN;
  if (days[d]) return { start: days[d].open, end: days[d].close, sameDay: true };
  const count = {};
  for (const k of keys) { const v = `${days[k].open}-${days[k].close}`; count[v] = (count[v] || 0) + 1; }
  const [best] = Object.entries(count).sort((a, b) => b[1] - a[1]);
  const [start, end] = best[0].split("-");
  return { start, end, sameDay: false };
}
