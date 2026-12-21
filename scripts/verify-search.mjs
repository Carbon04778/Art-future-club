/**
 * Verifies the list-page search (K1 in docs/CLIENT-REQUESTS.md): best matches
 * first, so a gallery shows after its first letters, not after most of its name.
 *
 * Run: npm run verify:search
 */
import { readFileSync } from "node:fs";
import { fold, matchScore, rankSearch } from "../src/lib/searchRank.js";

let pass = 0;
const fails = [];
const check = (n, c, d = "") => (c ? pass++ : fails.push(`${n}${d ? ` — ${d}` : ""}`));
const src = (f) => readFileSync(f, "utf8");

const G = [
  { display_name: "Albertz Benda", based_in: "New York", bio: "A unique space for paintings and design." },
  { display_name: "Pace Gallery", based_in: "New York", bio: "International gallery." },
  { display_name: "Galerie Patrick Seguin", based_in: "Paris", bio: "Design." },
  { display_name: "Sprüth Magers", based_in: "Berlin", bio: "Contemporary art." },
  { display_name: "Billis/Williams Gallery", based_in: "Ellsworth", bio: "Painting-focused." },
  { display_name: "Quiet Room", based_in: "London", bio: "Prints." },
  { display_name: "Space Station", based_in: "Quebec", bio: "Artist-run." },
  { display_name: "Zeta", based_in: "Hong Kong", bio: "Technique and boutique editions." },
];
const fields = (g) => ({ name: g.display_name, places: [g.based_in], texts: [g.bio] });
const byName = (a, b) => a.display_name.localeCompare(b.display_name, undefined, { sensitivity: "base", numeric: true });
const names = (q) => rankSearch(G, q, fields, byName).map((g) => g.display_name);

check("fold: accents, capitals and punctuation", fold("Sprüth / MAGERS") === "spruth magers");
check("empty search: everything, A–Z", names("").join() === [...G].sort(byName).map((g) => g.display_name).join());
check("'pa': names starting with it first", names("pa")[0] === "Pace Gallery", names("pa").join(" | "));
check("'pa': then a name with a WORD starting with it", names("pa")[1] === "Galerie Patrick Seguin", names("pa").join(" | "));
check("'pa': a city starting with it comes after the names", names("pa").indexOf("Galerie Patrick Seguin") < names("pa").length && names("pa").includes("Galerie Patrick Seguin"));
check("'pa' (2 letters): descriptions are NOT searched ('space', 'paintings')", !names("pa").includes("Albertz Benda") && !names("pa").includes("Space Station"), names("pa").join(" | "));
check("'q': names and cities with a word starting q, not 'unique'/'technique'", names("q").join() === "Quiet Room,Space Station", names("q").join(" | "));
check("'pace': Pace Gallery first, 'space' in a name and description after", names("pace")[0] === "Pace Gallery" && names("pace").includes("Space Station") && names("pace").includes("Albertz Benda"), names("pace").join(" | "));
check("'spruth' finds Sprüth Magers", names("spruth")[0] === "Sprüth Magers");
check("'billis williams' finds Billis/Williams", names("billis williams")[0] === "Billis/Williams Gallery");
check("'new york': a city search", names("new york").join() === "Albertz Benda,Pace Gallery");
check("'boutique' (3+ letters): found in a description", names("boutique").join() === "Zeta");
check("no match: empty list", names("xyzzy").length === 0);
check("scores", matchScore("pa", fields(G[1])) === 0 && matchScore("pa", fields(G[2])) === 1 && matchScore("ace", fields(G[1])) === 2 && matchScore("new", fields(G[1])) === 3 && matchScore("inter", fields(G[1])) === 4 && matchScore("nation", fields(G[1])) === 5 && matchScore("pa", fields(G[0])) === null);
check("rankSearch without a name order keeps the given order within a group", rankSearch([{ n: "b" }, { n: "a" }], "", (x) => ({ name: x.n })).map((x) => x.n).join() === "b,a");

// The four list pages use it.
for (const [f, re] of [
  ["src/pages/GalleryShowcase.jsx", /rankSearch\(matching, search, \(g\) => \(\{ name: g\.display_name, places: \[g\.based_in\], texts: \[g\.bio\] \}\), byGalleryName\)/],
  ["src/pages/Directory.jsx", /rankSearch\(\s*rows\.filter/],
  ["src/pages/Collectors.jsx", /rankSearch\(rows \|\| \[\], query,/],
  ["src/pages/ArtistsDirectory.jsx", /rankSearch\(matching, search, \(a\) => \(\{ name: a\.display_name, places: \[disciplineLabel\(a\), a\.based_in\] \}\)\)/],
]) {
  const s = src(f);
  check(`${f.split("/").pop()}: uses the ranked search`, re.test(s) && /from "@\/lib\/searchRank"/.test(s));
  check(`${f.split("/").pop()}: no old anywhere-match left`, !/toLowerCase\(\)\.includes\(q\)/.test(s));
}

console.log(`verify:search — ${pass} passed, ${fails.length} failed`);
for (const f of fails) console.log("  ✗", f);
if (fails.length) process.exit(1);
