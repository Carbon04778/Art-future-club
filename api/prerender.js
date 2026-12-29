/**
 * Crawler prerendering.
 *
 * THE PROBLEM
 *
 * This site is a client-rendered React app. The HTML a request actually
 * receives is the shell in index.html — an empty <div id="root"> plus a script
 * tag. Everything a search engine would want to read is produced by JavaScript
 * after the bundle has downloaded, parsed and fetched from Supabase.
 *
 * Googlebot does render JavaScript, eventually, on a second pass. Almost
 * nothing else does:
 *
 *   - GPTBot, ClaudeBot, PerplexityBot and the other AI crawlers do not execute
 *     JavaScript at all. They see an empty page.
 *   - Facebook, LinkedIn, X, Slack, WhatsApp and iMessage read only the raw
 *     HTML when building a link preview. Every shared link showed the generic
 *     site title and no image, because the real tags were injected later by a
 *     hook that a preview crawler never runs.
 *
 * So 322 profiles and events were, to everything except Google, one identical
 * blank page.
 *
 * THE APPROACH
 *
 * For a crawler, fetch the record server-side and return the shell with the
 * real <title>, description, canonical, Open Graph tags, JSON-LD and a readable
 * block of body text already in it.
 *
 * IT DEGRADES SAFELY. The response is the REAL index.html shell with the app's
 * own script tag intact, so a browser that lands here still boots the full
 * React app and replaces the prerendered block. That matters: if the
 * user-agent matching in vercel.json is ever too broad, a human gets a working
 * site rather than a dead static page. On any failure at all it serves the
 * untouched shell, which is exactly the behaviour before this file existed.
 */

import { formatRange, isoForSeo } from "../src/lib/eventDates.js";
import { CHAPTERS } from "../src/lib/chaptersData.js";
import { openCallTitle, chapterTitle } from "../src/lib/shareTitles.js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
const SUPABASE_KEY = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || "";
// www, not the apex: the apex answers 308 and redirects to www, so www is the
// address that actually serves the page. See the note in src/lib/seo.js.
const SITE_URL = (process.env.VITE_SITE_URL || "https://www.artfutureclub.com").replace(/\/+$/, "");
const SITE_NAME = "Art Future Club";

/** Which table and shape each public route maps to. */
const ROUTES = [
  { prefix: "/artists",    table: "artist_profile",    kind: "artist" },
  { prefix: "/gallery",    table: "collector_profile", kind: "space" },
  { prefix: "/venues",     table: "collector_profile", kind: "space", venue: true },
  { prefix: "/directory",  table: "collector_profile", kind: "space", directory: true },
  { prefix: "/events",     table: "event",             kind: "event" },
  { prefix: "/editorial",  table: "article",           kind: "article" },
  // Shared open calls and chapters showed the home page's title and picture
  // (audit 2026-11-22: 4 of 4 open calls, 10 of 10 chapters).
  { prefix: "/open-calls", table: "open_call",         kind: "opencall" },
  { prefix: "/chapter",    table: null,                kind: "chapter" },
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const absolute = (v) => {
  const s = String(v || "").trim();
  if (!s) return "";
  if (/^(https?:)?\/\//i.test(s) || s.startsWith("data:")) return s;
  return `${SITE_URL}/${s.replace(/^\/+/, "")}`;
};

/*
 * An outside address as typed on a profile — "www.anna.com", "anna.com",
 * "https:/anna.com" — made whole, or null for a handle, "n/a", a name. The
 * browser reads these through src/lib/links.js (B13); this is the same rule
 * for websites, kept here because this function imports nothing.
 * verify:links checks the two agree.
 */
const outsideUrl = (v) => {
  let s = String(v || "").trim();
  if (!s || /\s/.test(s)) return null;
  s = s.replace(/^(https?)[:/]+/i, (_, p) => `${p.toLowerCase()}://`);
  if (!/^https?:\/\//i.test(s)) {
    if (s.includes("@") || !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(?=$|[/:?#])/i.test(s)) return null;
    s = `https://${s}`;
  }
  try {
    const u = new URL(s);
    return /\./.test(u.hostname) ? u.href : null;
  } catch {
    return null;
  }
};

/*
 * The image a link preview shows.
 *
 * WhatsApp, Telegram, Signal and iMessage silently drop an og:image much over
 * ~300 KB, and uploaded originals routinely are (21 of 39 artist portraits,
 * median 800 KB, some near 4 MB). Supabase's own on-the-fly resize keeps the
 * source format, so a PNG portrait stayed over a megabyte. So a stored image
 * is served through api/og-image.js instead, which returns a 1200x630 JPEG of
 * a few tens of KB whatever the source. Anything not in this project's
 * storage is passed through untouched. The reasoning is in that file.
 */
const OG_W = 1200;
const OG_H = 630;
const STORAGE_OBJECT = "/storage/v1/object/public/";
const isStored = (abs) => !!SUPABASE_URL && abs.startsWith(`${SUPABASE_URL}${STORAGE_OBJECT}`);
/*
 * The site's own pictures (/images/...) go through the converter too: chapter
 * photos are WebP, which WhatsApp does not reliably show, and some are large.
 * Either host form counts — imported rows hold both www and the bare domain.
 */
const SITE_IMAGES = /^https:\/\/(www\.)?artfutureclub\.com\/images\//i;
const isSiteImage = (abs) => SITE_IMAGES.test(abs) || abs.startsWith(`${SITE_URL}/images/`);
const isConverted = (abs) => isStored(abs) || isSiteImage(abs);
const ogImage = (url) => {
  const abs = absolute(url);
  if (!isConverted(abs)) return abs;
  return `${SITE_URL}/api/og-image?src=${encodeURIComponent(abs)}`;
};

/*
 * When a page has no picture of its own that loads, the card carries the
 * club's own card (logo on the site's dark background) — never the home
 * page's photograph, which made an unrelated gallery or event look as if it
 * were pictured by it (owner, 2026-11-22). The page's name is in the card's
 * title beside it.
 */
const BRAND_CARD = `${SITE_URL}/api/og-image?card=brand`;
// Kept for the home page and older checks: index.html's own picture.
const DEFAULT_OG_IMAGE = `${SITE_URL}/images/AdobeStock_528827486.jpg`;

/*
 * Does this picture actually load? Audit 2026-11-22: 105 of 121 articles named
 * a share picture (og_image_url) that does not exist — /images/<name>.jpg left
 * from the old site, or a page address — and the site answers those with its
 * HTML shell, so every one of them shared as a blank card although each has
 * a working cover photo. So each candidate is checked, in the page's own
 * order, and the first real picture wins.
 */
async function loads(abs) {
  if (!/^https?:\/\//i.test(abs)) return false;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2500);
  try {
    let r = await fetch(abs, { method: "HEAD", signal: ctrl.signal, redirect: "follow" });
    // A few hosts refuse HEAD; ask for the first byte instead.
    if (r.status === 405 || r.status === 403) r = await fetch(abs, { headers: { Range: "bytes=0-0" }, signal: ctrl.signal, redirect: "follow" });
    return (r.ok || r.status === 206) && /^image\//i.test(r.headers.get("content-type") || "");
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function pickImage(candidates, check = loads) {
  const seen = new Set();
  for (const c of candidates) {
    const abs = absolute(c);
    if (!abs || abs.startsWith("data:") || seen.has(abs)) continue;
    seen.add(abs);
    if (seen.size > 5) break;
    if (await check(abs)) return abs;
  }
  return "";
}

/** A list of pictures as stored: strings, or objects with url / image_url. */
const pics = (list) =>
  (Array.isArray(list) ? list : []).map((x) => (typeof x === "string" ? x : x?.image_url || x?.url || "")).filter(Boolean);

// Named exports are for verify-seo only; Vercel invokes the default export.
export { ogImage, isStored, isSiteImage, DEFAULT_OG_IMAGE, BRAND_CARD, OG_W, OG_H, pickImage, describe, ROUTES };

const clamp = (text, max = 160) => {
  const flat = String(text || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
};

/* ------------------------------------------------------------------ data */

async function fetchRecord(table, segment) {
  if (!SUPABASE_URL || !SUPABASE_KEY) return null;
  // A slug first, then the id — the same order the app itself resolves in, so a
  // crawler following an old UUID link still gets the right record.
  const column = UUID.test(segment) ? "id" : "slug";
  const url =
    `${SUPABASE_URL}/rest/v1/${table}` +
    `?select=*&${column}=eq.${encodeURIComponent(segment)}&limit=1`;

  const res = await fetch(url, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
  });
  /*
   * Deliberately NOT bailing out on a non-ok response. Filtering on a column
   * that does not exist is a hard 400, and before migration 019 has run that is
   * exactly what a `slug` filter is — so a 400 here has to fall through to the
   * retry below rather than return null.
   */
  const rows = res.ok ? await res.json() : null;
  if (Array.isArray(rows) && rows[0]) return rows[0];

  /*
   * No slug column yet, or a slug that looks like a UUID. Retry on the other
   * column rather than giving up — this is what keeps the prerenderer working
   * both before and after migration 019 has been run.
   */
  const other = column === "slug" ? "id" : "slug";
  if (other === "id" && !UUID.test(segment)) return null;
  const retry = await fetch(
    `${SUPABASE_URL}/rest/v1/${table}?select=*&${other}=eq.${encodeURIComponent(segment)}&limit=1`,
    { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
  );
  if (!retry.ok) return null;
  const more = await retry.json();
  return (Array.isArray(more) && more[0]) || null;
}

/* --------------------------------------------------------------- page SEO */

/**
 * Build the tags and the visible text for one record.
 *
 * Deliberately mirrors src/hooks/useEntitySeo.js, useGallerySeoMeta.js and
 * useSeoMeta.js — a crawler and a browser must be shown the same thing, or the
 * page is cloaking and gets penalised for it.
 */
function describe(route, row, path) {
  const canonical = `${SITE_URL}${path}`;

  if (route.kind === "artist") {
    const name = row.display_name || "Artist";
    const where = row.based_in || row.chapter || "";
    const discipline = row.discipline || "";
    const works = Array.isArray(row.portfolio_works) ? row.portfolio_works : [];
    const subtitle = [discipline, where && `in ${where}`].filter(Boolean).join(" ");
    return {
      title: `${[name, subtitle].filter(Boolean).join(" — ")} | ${SITE_NAME}`,
      description:
        row.bio ||
        [name, discipline && `${discipline} artist`, where && `based in ${where}`]
          .filter(Boolean)
          .join(", "),
      images: [row.avatar_url, ...pics(works)],
      type: "profile",
      canonical,
      noindex: row.status && row.status !== "approved",
      heading: name,
      sub: subtitle,
      body: row.bio || "",
      items: works.filter((w) => w?.image_url).slice(0, 24).map((w) => ({
        title: w.title || "Untitled",
        meta: [w.medium, w.year, w.dimensions].filter(Boolean).join(", "),
        image: w.image_url,
      })),
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "Person",
        name,
        description: row.bio || undefined,
        image: row.avatar_url ? absolute(row.avatar_url) : undefined,
        url: canonical,
        jobTitle: discipline ? `${discipline} Artist` : "Artist",
        homeLocation: where ? { "@type": "Place", name: where } : undefined,
        sameAs: [row.website, row.instagram, row.twitter, row.linkedin].map(outsideUrl).filter(Boolean),
        workExample: works.filter((w) => w?.image_url).slice(0, 12).map((w) => ({
          "@type": "VisualArtwork",
          name: w.title || undefined,
          image: absolute(w.image_url),
          artMedium: w.medium || undefined,
          dateCreated: w.year || undefined,
          creator: { "@type": "Person", name },
        })),
      },
    };
  }

  if (route.kind === "space") {
    const name = row.display_name || "Gallery";
    const typeLabel = row.type || "Gallery";
    const where = row.based_in || "";
    const schemaType =
      row.type === "Museum" || row.type === "Institution"
        ? "Museum"
        : row.type === "Foundation"
        ? "Organization"
        : row.type === "Restaurant"
        ? "Restaurant"
        : row.type === "Event Space"
        ? "EventVenue"
        : row.type === "Art Store"
        ? "Store"
        : row.type === "Framer" || row.type === "Printer"
        ? "LocalBusiness"
        : "Gallery";
    const hasGeo = row.geo_lat != null && row.geo_lng != null;
    return {
      title: row.seo_title || `${name} — ${typeLabel}${where ? ` in ${where}` : ""} | ${SITE_NAME}`,
      description: row.seo_description || row.bio || "",
      images: [row.cover_image_url, row.avatar_url, ...pics(row.space_images)],
      type: "profile",
      canonical,
      noindex: row.status && row.status !== "approved",
      heading: name,
      sub: [typeLabel, where].filter(Boolean).join(" · "),
      body: row.bio || "",
      facts: [
        row.address && ["Address", row.address],
        row.opening_hours && ["Opening hours", row.opening_hours],
        row.phone && ["Telephone", row.phone],
        outsideUrl(row.website) && ["Website", outsideUrl(row.website)],
      ].filter(Boolean),
      jsonLd: {
        "@context": "https://schema.org",
        "@type": schemaType,
        name,
        description: row.seo_description || row.bio || undefined,
        image: row.cover_image_url ? [absolute(row.cover_image_url)] : undefined,
        url: canonical,
        telephone: row.phone || undefined,
        email: row.email || undefined,
        openingHours: row.opening_hours || undefined,
        sameAs: outsideUrl(row.website) ? [outsideUrl(row.website)] : undefined,
        address: row.address
          ? { "@type": "PostalAddress", streetAddress: row.address, addressLocality: where || undefined }
          : undefined,
        geo: hasGeo
          ? { "@type": "GeoCoordinates", latitude: Number(row.geo_lat), longitude: Number(row.geo_lng) }
          : undefined,
      },
    };
  }

  if (route.kind === "event") {
    const city = row.chapter || "";
    const starts = formatRange(row);
    return {
      title: `${row.title || "Event"}${city ? ` — ${city}` : ""} | ${SITE_NAME}`,
      description:
        row.description || [row.event_type, row.venue, city, starts].filter(Boolean).join(" · "),
      images: [row.image_url],
      type: "article",
      canonical,
      heading: row.title || "Event",
      sub: [row.event_type, row.venue, city].filter(Boolean).join(" · "),
      body: row.description || "",
      facts: [
        starts && ["Date", starts],
        row.venue && ["Venue", row.venue],
        row.address && ["Address", row.address],
        row.is_free ? ["Admission", "Free"] : row.ticket_price && ["Tickets", row.ticket_price],
      ].filter(Boolean),
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "Event",
        name: row.title,
        description: row.description || undefined,
        image: row.image_url ? [absolute(row.image_url)] : undefined,
        url: canonical,
        startDate: isoForSeo(row, row.start_date),
        endDate: isoForSeo(row, row.end_date || row.start_date),
        eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
        eventStatus: "https://schema.org/EventScheduled",
        location:
          row.venue || row.address || city
            ? {
                "@type": "Place",
                name: row.venue || city || undefined,
                address: {
                  "@type": "PostalAddress",
                  streetAddress: row.address || undefined,
                  addressLocality: city || undefined,
                },
              }
            : undefined,
        organizer: row.organizer_name
          ? { "@type": "Organization", name: row.organizer_name }
          : undefined,
        offers: {
          "@type": "Offer",
          url: row.external_link || canonical,
          price: row.is_free ? "0" : row.ticket_price || undefined,
          priceCurrency: row.is_free || row.ticket_price ? "HKD" : undefined,
          availability: "https://schema.org/InStock",
        },
      },
    };
  }

  if (route.kind === "opencall") {
    const deadline = row.deadline
      ? new Date(`${String(row.deadline).slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
      : "";
    const title = openCallTitle(row);
    return {
      title,
      description: row.description || [row.type, row.organizer, row.location, deadline && `Deadline ${deadline}`].filter(Boolean).join(" · "),
      images: [row.image_url],
      type: "article",
      canonical,
      heading: row.title || "Open Call",
      sub: [row.type, row.organizer, row.location].filter(Boolean).join(" · "),
      body: row.description || "",
      facts: [
        deadline && ["Deadline", deadline],
        row.location && ["Location", row.location],
        row.prize && ["Prize / Stipend", row.prize],
        ["Application fee", row.is_free === false ? row.fee || "Fee applies" : "Free"],
        outsideUrl(row.external_link) && ["Apply", outsideUrl(row.external_link)],
      ].filter(Boolean),
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: row.title,
        description: row.description || undefined,
        url: canonical,
        image: row.image_url ? [absolute(row.image_url)] : undefined,
        publisher: { "@type": "Organization", name: SITE_NAME, url: `${SITE_URL}/` },
      },
    };
  }

  if (route.kind === "chapter") {
    return {
      title: chapterTitle(row),
      description: [row.tagline, row.about].filter(Boolean).join(" "),
      images: [row.image],
      type: "website",
      canonical,
      heading: `${row.city} Chapter`,
      sub: [row.chapter, row.tagline].filter(Boolean).join(" · "),
      body: row.about || "",
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: `${SITE_NAME} — ${row.city}`,
        description: row.tagline || undefined,
        url: canonical,
        image: row.image ? [absolute(row.image)] : undefined,
      },
    };
  }

  // article
  return {
    title: row.seo_title || `${row.title} — ${SITE_NAME} Editorial`,
    description: row.seo_description || row.subtitle || "",
    // The page's own order; a missing share picture falls back to the cover.
    images: [row.og_image_url, row.cover_image_url, ...pics(row.images), row.closing_image_url],
    type: "article",
    canonical: row.canonical_url || canonical,
    noindex: row.published === false,
    heading: row.title || "Article",
    sub: row.subtitle || "",
    // "## " marks a heading in article text (B4) and **…** bold (M3); crawlers
    // get the words, not the markers. Same rules as src/lib/articleText.js.
    body: String(row.body || row.content || "").replace(/^##(?=[ \t]|$)[ \t]*/gm, "").replace(/\*\*(?=\S)([^*\n]*?\S)\*\*/g, "$1"),
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: row.title,
      description: row.seo_description || row.subtitle || undefined,
      image: row.cover_image_url ? [absolute(row.cover_image_url)] : undefined,
      url: row.canonical_url || canonical,
      datePublished: row.publish_date || row.created_date || undefined,
      dateModified: row.updated_date || undefined,
      author: row.author_name ? { "@type": "Person", name: row.author_name } : undefined,
      publisher: { "@type": "Organization", name: SITE_NAME, url: `${SITE_URL}/` },
    },
  };
}

/* ---------------------------------------------------------------- markup */

function headTags(seo, crumbs) {
  // seo.image is the first candidate that really loaded (pickImage), or "".
  const img = seo.image ? ogImage(seo.image) : BRAND_CARD;
  const transformed = !seo.image || isConverted(absolute(seo.image));
  const desc = clamp(seo.description);
  const out = [
    `<title>${esc(seo.title)}</title>`,
    `<meta name="description" content="${esc(desc)}">`,
    `<link rel="canonical" href="${esc(seo.canonical)}">`,
    `<meta property="og:site_name" content="${esc(SITE_NAME)}">`,
    `<meta property="og:title" content="${esc(seo.title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:type" content="${esc(seo.type)}">`,
    `<meta property="og:url" content="${esc(seo.canonical)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(seo.title)}">`,
    `<meta name="twitter:description" content="${esc(desc)}">`,
  ];
  out.push(`<meta property="og:image" content="${esc(img)}">`);
  out.push(`<meta name="twitter:image" content="${esc(img)}">`);
  // Declared dimensions let Facebook and WhatsApp render the large card on the
  // first share instead of a small one until they have fetched the file.
  if (transformed) {
    out.push(`<meta property="og:image:width" content="${OG_W}">`);
    out.push(`<meta property="og:image:height" content="${OG_H}">`);
  }
  if (seo.noindex) out.push(`<meta name="robots" content="noindex, follow">`);
  out.push(
    `<script type="application/ld+json">${JSON.stringify(seo.jsonLd, (_k, v) =>
      v == null || v === "" ? undefined : v
    )}</script>`
  );
  if (crumbs) out.push(`<script type="application/ld+json">${JSON.stringify(crumbs)}</script>`);
  return out.join("\n    ");
}

/**
 * A readable version of the page for a crawler that cannot run the app.
 *
 * Placed INSIDE #root, so React replaces it the moment the real app mounts.
 * There is nothing here a human visitor does not also get from the rendered
 * page — the same name, the same text, the same images.
 */
function bodyMarkup(seo) {
  const parts = [`<h1>${esc(seo.heading)}</h1>`];
  if (seo.sub) parts.push(`<p>${esc(seo.sub)}</p>`);
  if (seo.body) parts.push(`<p>${esc(clamp(seo.body, 2000))}</p>`);
  if (seo.facts?.length) {
    parts.push(
      `<dl>${seo.facts
        .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`)
        .join("")}</dl>`
    );
  }
  if (seo.items?.length) {
    parts.push(
      `<ul>${seo.items
        .map(
          (w) =>
            `<li><img src="${esc(absolute(w.image))}" alt="${esc(
              `${w.title} by ${seo.heading}`
            )}" width="600" height="600" loading="lazy"><span>${esc(w.title)}</span>${
              w.meta ? `<span>${esc(w.meta)}</span>` : ""
            }</li>`
        )
        .join("")}</ul>`
    );
  }
  return parts.join("\n      ");
}

function crumbTrail(route, seo, path) {
  const label =
    route.kind === "artist"
      ? ["Artists", "/artists"]
      : route.kind === "event"
      ? ["Events", "/events"]
      : route.kind === "article"
      ? ["Editorial", "/editorial"]
      : route.kind === "opencall"
      ? ["Open Calls", "/open-calls"]
      : route.kind === "chapter"
      ? ["Chapters", "/"]
      : route.venue
      ? ["Venues", "/venues"]
      : route.directory
      ? ["Directory", "/directory"]
      : ["Gallery", "/gallery"];
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: label[0], item: `${SITE_URL}${label[1]}` },
      { "@type": "ListItem", position: 3, name: seo.heading, item: `${SITE_URL}${path}` },
    ],
  };
}

/* --------------------------------------------------------------- handler */

/** The deployed shell, with the real hashed bundle filenames in it. */
async function loadShell(host) {
  const res = await fetch(`https://${host}/index.html`);
  if (!res.ok) throw new Error(`shell ${res.status}`);
  return res.text();
}

export default async function handler(req, res) {
  const host = req.headers["x-forwarded-host"] || req.headers.host || "www.artfutureclub.com";
  const path = (req.url || "/").split("?")[0].replace(/\/+$/, "") || "/";

  let shell = "";
  try {
    shell = await loadShell(host);
  } catch {
    /*
     * Cannot even reach the shell. Redirect rather than serve something broken:
     * the rewrite is invisible to the client, so ?__noprerender is enough to
     * come back and be served the static file directly.
     */
    res.statusCode = 302;
    res.setHeader("Location", `${path}?__noprerender=1`);
    res.end();
    return;
  }

  // Serve the shell untouched unless this is a route we know how to describe.
  const serveShell = () => {
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60");
    res.end(shell);
  };

  try {
    const route = ROUTES.find(
      (r) => path === r.prefix || path.startsWith(`${r.prefix}/`)
    );
    const segment = route ? path.slice(route.prefix.length + 1) : "";
    // A listing page (/artists) has no segment, and a nested path is not a
    // detail page either — both just get the shell.
    if (!route || !segment || segment.includes("/")) return serveShell();

    const row = route.kind === "chapter"
      ? CHAPTERS.find((c) => c.slug === decodeURIComponent(segment)) || null
      : await fetchRecord(route.table, decodeURIComponent(segment));
    if (!row) {
      // Genuinely missing: say 404 so it is not indexed, but still return the
      // app so a human sees the real "not available" screen.
      res.statusCode = 404;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(shell);
      return;
    }

    const seo = describe(route, row, path);
    seo.image = await pickImage(seo.images || []);
    const html = shell
      /*
       * Drop the shell's own site-wide tags so they cannot compete with the
       * page-specific ones.
       *
       * The canonical link matters most. index.html declares
       * <link rel="canonical" href="https://www.artfutureclub.com/">, and
       * leaving it in place meant a prerendered profile shipped TWO canonicals —
       * the home page and itself. Conflicting canonicals are not a tie-break;
       * a search engine discards both signals and decides for itself, so the
       * duplicate it was added to collapse came straight back.
       *
       * The JSON-LD in the shell is deliberately kept: Organization and WebSite
       * describe the site, and sit quite correctly alongside the Person or Event
       * describing this page.
       */
      .replace(/\s*<title>[\s\S]*?<\/title>/i, "")
      .replace(/\s*<meta\s+name="description"[^>]*>/gi, "")
      .replace(/\s*<meta\s+property="og:[^"]*"[^>]*>/gi, "")
      .replace(/\s*<meta\s+name="twitter:[^"]*"[^>]*>/gi, "")
      .replace(/\s*<link\s+rel="canonical"[^>]*>/gi, "")
      .replace("</head>", `  ${headTags(seo, crumbTrail(route, seo, path))}\n  </head>`)
      .replace('<div id="root"></div>', `<div id="root">\n      ${bodyMarkup(seo)}\n    </div>`);

    res.statusCode = 200;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    // Cached at the edge for an hour; a crawler revisit is cheap and an edit
    // shows up for humans immediately because they render the live app anyway.
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400");
    res.end(html);
  } catch {
    // Any failure at all falls back to the plain shell, which is exactly the
    // behaviour before this file existed.
    serveShell();
  }
}
