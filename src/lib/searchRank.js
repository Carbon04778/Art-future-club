/**
 * Search for the list pages (K1 in docs/CLIENT-REQUESTS.md).
 *
 * Julie 21/12: looking for a gallery, she had to type most of its name before
 * it showed. The pages matched the letters anywhere in the name, city OR the
 * whole description, then listed everything A–Z, so "pa" gave 410 galleries
 * with the first "Pa…" name at #318 ("space", "paintings" in descriptions).
 *
 * Now the best matches come first, alphabetical within each group:
 *   0  the name starts with what was typed          "pa"  -> Pace Gallery
 *   1  a word of the name starts with it            "pa"  -> Galerie Patrick
 *   2  the name contains it                         "ace" -> Pace Gallery
 *   3  a word of a place field starts with it       city, address, discipline
 *   4  a word of a longer text starts with it       description
 *   5  a place field or text contains it
 * With one or two letters typed only groups 0, 1 and 3 count: a single "q"
 * should find names and cities with a word starting "q", not every
 * description that says "unique". Accents and capitals are ignored
 * ("spruth" finds Sprüth Magers), and so is punctuation ("billis williams"
 * finds Billis/Williams).
 */

/** Lower case, no accents, punctuation as spaces. */
export const fold = (s) => String(s ?? "")
  .normalize("NFKD")
  .replace(/[̀-ͯ]/g, "")
  .toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, " ")
  .trim();

const wordStarts = (text, q) => (` ${text}`).includes(` ${q}`);

/**
 * How well one item matches, or null for no match.
 * `fields`: { name, places: [..], texts: [..] }, plain strings.
 */
export function matchScore(q, { name = "", places = [], texts = [] }) {
  const query = fold(q);
  if (!query) return 0;
  const n = fold(name);
  const short = query.length < 3;
  if (n.startsWith(query)) return 0;
  if (wordStarts(n, query)) return 1;
  if (!short && n.includes(query)) return 2;
  const p = places.map(fold).filter(Boolean);
  if (p.some((x) => wordStarts(x, query))) return 3;
  if (short) return null;
  const t = texts.map(fold).filter(Boolean);
  if (t.some((x) => wordStarts(x, query))) return 4;
  if ([...p, ...t].some((x) => x.includes(query))) return 5;
  return null;
}

/**
 * Filter and order a list by a search. `fieldsOf(item)` returns
 * { name, places, texts }; `byName` is the page's usual A–Z order, kept
 * within each group. An empty search returns the list in that order.
 */
export function rankSearch(items, q, fieldsOf, byName) {
  const list = Array.isArray(items) ? items : [];
  if (!fold(q)) return byName ? [...list].sort(byName) : [...list];
  return list
    .map((item) => ({ item, score: matchScore(q, fieldsOf(item)) }))
    .filter((x) => x.score != null)
    .sort((a, b) => a.score - b.score || (byName ? byName(a.item, b.item) : 0))
    .map((x) => x.item);
}
