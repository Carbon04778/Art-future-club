import { slugify, pathId } from "@/lib/slugs";
import { disciplinesOf } from "@/lib/disciplines";

/**
 * Artwork pages (C3, Julie Batch C): /artists/<artist>/works/<title>-<id>.
 *
 * Artworks live inside artist_profile.portfolio_works. Migration 042 gives
 * each one a stable `id`; until that has run (or for a work saved before the
 * database added its id) the address falls back to the work's position,
 * "<title>-i<position>", so a page always opens.
 */

/** The last part of the address: "evening-light-3fa9c02b1e" or "evening-light-i2". */
export function artworkSlug(work, index) {
  const name = slugify(work?.title || "") || "artwork";
  return `${name}-${work?.id ? work.id : `i${index}`}`;
}

export function artworkPath(artist, work, index) {
  return `/artists/${pathId(artist)}/works/${artworkSlug(work, index)}`;
}

/** The work an address points at: { work, index }, or null. */
export function findWork(works, param) {
  const list = Array.isArray(works) ? works : [];
  const key = String(param || "").split("-").pop();
  if (!key) return null;
  const byId = list.findIndex((w) => w && w.id && String(w.id) === key);
  if (byId !== -1) return { work: list[byId], index: byId };
  const m = /^i(\d+)$/.exec(key);
  if (m) {
    const i = Number(m[1]);
    if (list[i]) return { work: list[i], index: i };
  }
  return null;
}

/**
 * Likes, comments and saved works were keyed "<artist>-work-<position>"
 * before works had ids. The artwork page keeps the same key so nothing
 * anyone liked, said or saved is lost.
 */
export const legacyWorkRef = (artist, index) => `${pathId(artist)}-work-${index}`;

const STOP = new Set(["and", "on", "with", "the", "of", "in", "a", "an", "mixed", "media", "cm", "inch", "inches", "x", "by", "for", "from"]);
export function mediumWords(medium) {
  return [...new Set(String(medium || "").toLowerCase().split(/[^a-zÀ-ɏ]+/).filter((w) => w.length >= 3 && !STOP.has(w)))];
}

const cityOf = (a) => String(a?.chapter || a?.based_in || "").split(",")[0].trim().toLowerCase();

/** Small stable number from a string, so ties are broken the same way every visit. */
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/**
 * C7 Similar Artworks: works by OTHER artists, ranked by
 *   3 points per shared discipline (painting, photography, …),
 *   2 points per shared medium word (oil, canvas, bronze, ink, …),
 *   1 point for the same city / chapter.
 * Ties are broken by a fixed shuffle so the same few artists are not always
 * first. If fewer than `limit` share anything, the rest are filled with other
 * artists' newest works, so the section is never half-empty.
 */
export function similarArtworks(artist, work, candidates, limit = 8) {
  const myDisc = disciplinesOf(artist);
  const myWords = mediumWords(work?.medium);
  const myCity = cityOf(artist);
  const seed = `${artist?.id || ""}:${work?.id || work?.title || ""}`;
  const scored = [];
  for (const a of candidates || []) {
    if (!a || a.id === artist?.id) continue;
    const disc = disciplinesOf(a).filter((d) => myDisc.includes(d)).length;
    const sameCity = myCity && cityOf(a) === myCity ? 1 : 0;
    (a.portfolio_works || []).forEach((w, index) => {
      if (!w?.image_url) return;
      const words = mediumWords(w.medium).filter((x) => myWords.includes(x)).length;
      const score = disc * 3 + words * 2 + sameCity;
      scored.push({ artist: a, work: w, index, score, tie: hash(`${seed}|${a.id}|${w.id || index}`), added: w.added_date || "" });
    });
  }
  const matches = scored.filter((s) => s.score > 0).sort((x, y) => y.score - x.score || x.tie - y.tie);
  // At most two works per artist, so one prolific artist cannot fill the row.
  const perArtist = {};
  const picked = [];
  const take = (s) => {
    const n = perArtist[s.artist.id] || 0;
    if (n >= 2 || picked.includes(s)) return;
    perArtist[s.artist.id] = n + 1;
    picked.push(s);
  };
  for (const s of matches) { if (picked.length >= limit) break; take(s); }
  if (picked.length < limit) {
    const rest = scored.filter((s) => s.score === 0).sort((x, y) => (y.added > x.added ? 1 : y.added < x.added ? -1 : x.tie - y.tie));
    for (const s of rest) { if (picked.length >= limit) break; take(s); }
  }
  return picked;
}

/* ------------------------------------------------------- collections (C5, C6) */

/** A member's named collection, or "u-<user>" for their unsorted saves. */
export const collectionPath = (k) => `/collections/${k.id}`;
export const unsortedPath = (userId) => `/collections/u-${userId}`;

/**
 * Where a saved work leads: its artwork page when it is an artist's portfolio
 * work ("<artist>-work-<n>", plus work_id since 042), otherwise null.
 */
export function collectedWorkPath(w) {
  const ref = String(w?.work_ref || "");
  const m = /-work-(\d+)$/.exec(ref);
  if (!m || !w?.artist_id || ref.startsWith("gallery-work-")) return null;
  return `/artists/${w.artist_id}/works/${artworkSlug({ title: w.work_title, id: w.work_id }, Number(m[1]))}`;
}

const byAdded = (a, b) => String(a.created_date || "").localeCompare(String(b.created_date || ""));

/**
 * Compact cards: { id, name, count, cover, href } per collection. The cover
 * is the FIRST work added to it (Julie: "a cover image using the first
 * artwork added to that collection"). Unsorted saves get a card of their own
 * when `unsortedOf` (the member's id) is given and there are any.
 */
export function collectionCards(collections, works, { unsortedOf = null, keepEmpty = false } = {}) {
  const groups = {};
  for (const w of works || []) (groups[w.collection_id || ""] ||= []).push(w);
  const card = (id, name, list, href) => {
    const sorted = [...(list || [])].sort(byAdded);
    return { id, name, count: sorted.length, cover: sorted.find((x) => x.work_image_url)?.work_image_url || null, href };
  };
  const out = (collections || [])
    .map((k) => card(k.id, k.name, groups[k.id], collectionPath(k)))
    .filter((c) => keepEmpty || c.count > 0);
  if (unsortedOf && groups[""]?.length) out.push(card("unsorted", "Unsorted", groups[""], unsortedPath(unsortedOf)));
  return out;
}
