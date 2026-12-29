import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import { ChevronRight, Maximize2, ScanSearch, ShoppingBag } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { Image } from "@/components/ui/image";
import SlimFooter from "@/components/SlimFooter";
import LikeButton from "@/components/LikeButton";
import CollectButton from "@/components/CollectButton";
import FollowButton from "@/components/FollowButton";
import ShareButtons from "@/components/ShareButtons";
import CommentsSection from "@/components/CommentsSection";
import InquiryModal from "@/components/InquiryModal";
import ExpandableText from "@/components/ExpandableText";
import PortfolioLightbox from "@/components/portfolio/PortfolioLightbox";
import CardRow from "@/components/CardRow";
import { findBySlugOrId, artistPath } from "@/lib/slugs";
import { absoluteUrl, applySeo, breadcrumbs, SITE_NAME } from "@/lib/seo";
import { addJsonLd } from "@/hooks/useEntitySeo";
import { isSold, isForSale, priceLabel, SOLD_LABEL } from "@/lib/workSale";
import { disciplineLabel } from "@/lib/disciplines";
import { loadAll } from "@/lib/loadAll";
import { STATUS, effectiveStatus } from "@/lib/profileReadiness";
import { artworkPath, findWork, legacyWorkRef, similarArtworks } from "@/lib/artworks";

/**
 * C3 (Julie, Batch C): an artwork's own page, laid out like her Saatchi Art
 * reference — "prioritise the selected artwork first, followed by
 * information about the artist":
 *   1. the artwork and its details (the picture is the main focus)
 *   2. About the Artist (information, profile link, Follow)
 *   3. More from [Artist]
 *   4. Similar Artworks (C7) — by other artists
 * Presentation after the Saatchi pages (checked 2026-12-18): a breadcrumb
 * trail, "Find similar" under the picture, About the Artist as its own
 * coloured band, and More from / Similar as one row with ‹ › arrows.
 * Saatchi puts More from BEFORE the artist; Julie asked for it after, so
 * her order is kept.
 */

const CANDIDATE_COLS = "id,display_name,slug,discipline,disciplines,based_in,chapter,status,portfolio_works";

function WorkCard({ artist, work, index, showArtist }) {
  return (
    <Link to={artworkPath(artist, work, index)} className="group block min-w-0" data-artwork-card>
      <div className="aspect-[4/5] overflow-hidden bg-muted" data-artwork>
        {work.image_url && (
          <Image src={work.image_url} alt={work.title || "Artwork"} fittingType="fill" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
        )}
      </div>
      <p className="mt-3 break-words font-heading text-lg leading-tight tracking-[-0.01em] group-hover:text-primary">{work.title || "Untitled"}</p>
      {showArtist && <p className="mt-0.5 break-words font-mono-caps text-[10px] text-primary">{artist.display_name}</p>}
      <p className="mt-0.5 break-words font-mono-caps text-[10px] text-muted-foreground">{[work.medium, work.year].filter(Boolean).join(" · ")}</p>
      {isSold(work) && <p className="mt-1 font-mono-caps text-[10px] text-muted-foreground">{SOLD_LABEL}</p>}
      {/* priceLabel is "" for a work for sale with no price: it used to show a bare "USD". */}
      {priceLabel(work) && <p className="mt-1 break-words font-mono-caps text-[10px] text-primary">{priceLabel(work)}</p>}
    </Link>
  );
}

export default function ArtworkDetail() {
  const { id, work: workParam } = useParams();
  const navigate = useNavigate();
  const [artist, setArtist] = useState(null);
  const [missing, setMissing] = useState(false);
  const [user, setUser] = useState(null);
  const [userName, setUserName] = useState("");
  const [shown, setShown] = useState(0); // which picture of the work
  const [zoom, setZoom] = useState(false);
  const [inquiry, setInquiry] = useState(false);
  const [candidates, setCandidates] = useState(null);

  useEffect(() => {
    let alive = true;
    setMissing(false); setArtist(null); setShown(0);
    findBySlugOrId(base44.entities.ArtistProfile, id).then((a) => {
      if (!alive) return;
      if (!a) { setMissing(true); return; }
      setArtist(a);
    }).catch(() => alive && setMissing(true));
    base44.auth.me().then((u) => {
      if (!alive) return;
      setUser(u);
      setUserName(u.full_name || "Member");
    }).catch(() => {});
    return () => { alive = false; };
  }, [id]);

  const found = useMemo(() => (artist ? findWork(artist.portfolio_works, workParam) : null), [artist, workParam]);

  // Tidy the address: slug for the artist, and the work's current title/id.
  useEffect(() => {
    if (!artist || !found) return;
    const want = artworkPath(artist, found.work, found.index);
    if (`/artists/${id}/works/${workParam}` !== want) navigate(want, { replace: true });
  }, [artist, found, id, workParam, navigate]);

  // Other artists' published works, for Similar Artworks.
  useEffect(() => {
    if (!artist) return undefined;
    let alive = true;
    loadAll(base44.entities.ArtistProfile, { where: { status: "approved" }, columns: CANDIDATE_COLS, sort: "display_name" })
      .then((rows) => alive && setCandidates(rows || []))
      .catch(() => alive && setCandidates([]));
    return () => { alive = false; };
  }, [artist]);

  // Title, description, share picture and VisualArtwork data for search.
  useEffect(() => {
    if (!artist || !found) return undefined;
    const { work, index } = found;
    const name = artist.display_name || "Artist";
    const path = artworkPath(artist, work, index);
    const cleanup = applySeo({
      title: `${work.title || "Artwork"} by ${name}${work.medium ? ` — ${work.medium}` : ""} | ${SITE_NAME}`,
      description: work.description || [work.title, `by ${name}`, work.medium, work.dimensions, work.year].filter(Boolean).join(", "),
      image: work.image_url || "",
      type: "article",
      canonical: absoluteUrl(path),
      keywords: [work.title, name, work.medium, disciplineLabel(artist, ", "), "artwork", SITE_NAME].filter(Boolean).join(", "),
      noindex: effectiveStatus(artist) !== STATUS.APPROVED,
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "VisualArtwork",
        name: work.title || undefined,
        image: work.image_url ? absoluteUrl(work.image_url) : undefined,
        description: work.description || undefined,
        artMedium: work.medium || undefined,
        dateCreated: work.year || undefined,
        url: absoluteUrl(path),
        creator: { "@type": "Person", name, url: absoluteUrl(artistPath(artist)) },
      },
    });
    const removeCrumbs = addJsonLd(breadcrumbs([
      { name: "Home", path: "/" },
      { name: "Artists", path: "/artists" },
      { name, path: artistPath(artist) },
      { name: work.title || "Artwork", path },
    ]));
    return () => { cleanup(); removeCrumbs(); };
  }, [artist, found]);

  const similar = useMemo(
    () => (artist && found && candidates ? similarArtworks(artist, found.work, candidates, 8) : []),
    [artist, found, candidates],
  );

  if (missing || (artist && !found)) {
    return (
      <>
        <div className="mx-auto max-w-3xl px-6 py-32 text-center" data-artwork-missing>
          <p className="font-mono-caps text-[11px] text-muted-foreground">This artwork is not available.</p>
          <p className="mt-3 text-sm text-muted-foreground">It may have been removed by the artist.</p>
          <Link to={artist ? artistPath(artist) : "/artists"} className="mt-6 inline-block font-mono-caps text-[11px] text-primary hover:underline">
            ← {artist ? `More by ${artist.display_name}` : "Back to all artists"}
          </Link>
        </div>
        <SlimFooter />
      </>
    );
  }

  if (!artist || !found) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-border border-t-foreground" />
      </div>
    );
  }

  const { work, index } = found;
  const ref = legacyWorkRef(artist, index);
  const images = [work.image_url, ...(work.additional_images || [])].filter(Boolean);
  const isOwner = !!user?.id && user.id === artist.user_id;
  const others = (artist.portfolio_works || [])
    .map((w, i) => ({ w, i }))
    .filter(({ w, i }) => i !== index && w?.image_url)
    .reverse()
    .slice(0, 8);
  const url = absoluteUrl(artworkPath(artist, work, index));

  return (
    <>
      <nav aria-label="Breadcrumb" className="px-6 pt-10 md:px-10" data-breadcrumb>
        <ol className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 font-mono-caps text-[11px] text-muted-foreground">
          <li><Link to="/artists" className="hover:text-foreground">Artists</Link></li>
          <li aria-hidden="true"><ChevronRight className="h-3 w-3" /></li>
          <li className="min-w-0 break-words"><Link to={artistPath(artist)} className="hover:text-foreground">{artist.display_name}</Link></li>
          <li aria-hidden="true"><ChevronRight className="h-3 w-3" /></li>
          <li className="min-w-0 break-words text-foreground" aria-current="page">{work.title || "Untitled"}</li>
        </ol>
      </nav>

      {/* 1. The artwork */}
      <section className="px-6 pt-8 md:px-10" data-artwork-main>
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <button type="button" onClick={() => setZoom(true)} className="group relative block w-full cursor-zoom-in bg-muted" aria-label="View larger" data-artwork-image>
              {images[shown] && (
                <Image src={images[shown]} alt={work.title || "Artwork"} fittingType="fit" className="mx-auto max-h-[80vh] w-auto max-w-full object-contain" />
              )}
              <span className="absolute right-3 top-3 bg-background/80 p-1.5 opacity-0 transition-opacity group-hover:opacity-100"><Maximize2 className="h-3.5 w-3.5" /></span>
            </button>
            {images.length > 1 && (
              <div className="mt-3 flex flex-wrap gap-2" data-artwork-thumbs>
                {images.map((src, i) => (
                  <button key={src + i} type="button" onClick={() => setShown(i)} aria-label={`Picture ${i + 1}`} aria-pressed={shown === i}
                    className={`h-16 w-16 overflow-hidden bg-muted ring-offset-2 ring-offset-background ${shown === i ? "ring-2 ring-primary" : "opacity-70 hover:opacity-100"}`}>
                    <Image src={src} alt="" fittingType="fill" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
            {similar.length > 0 && (
              <button type="button"
                onClick={() => document.getElementById("similar")?.scrollIntoView({ behavior: "smooth", block: "start" })}
                className="mt-4 inline-flex items-center gap-1.5 font-mono-caps text-[11px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                data-find-similar>
                <ScanSearch className="h-3.5 w-3.5" /> Find similar
              </button>
            )}
          </div>

          <div className="min-w-0 lg:col-span-5">
            <h1 className="break-words font-heading text-4xl font-medium tracking-[-0.02em] md:text-5xl">{work.title || "Untitled"}</h1>
            <Link to={artistPath(artist)} className="mt-3 inline-block font-mono-caps text-[12px] text-primary hover:underline" data-artwork-artist>
              {artist.display_name}
            </Link>
            {(artist.based_in || artist.chapter) && <p className="mt-1 font-mono-caps text-[10px] text-muted-foreground">{artist.based_in || artist.chapter}</p>}

            <dl className="mt-6 space-y-2 border-t border-border pt-6 text-sm" data-artwork-details>
              {work.medium && <div className="flex gap-3"><dt className="w-24 shrink-0 font-mono-caps text-[10px] text-muted-foreground">Medium</dt><dd className="min-w-0 break-words">{work.medium}</dd></div>}
              {work.dimensions && <div className="flex gap-3"><dt className="w-24 shrink-0 font-mono-caps text-[10px] text-muted-foreground">Size</dt><dd className="min-w-0 break-words">{work.dimensions}</dd></div>}
              {work.year && <div className="flex gap-3"><dt className="w-24 shrink-0 font-mono-caps text-[10px] text-muted-foreground">Year</dt><dd>{work.year}</dd></div>}
            </dl>

            {isSold(work) && (
              <p className="mt-6 inline-block border border-muted-foreground px-2 py-1 font-mono-caps text-[11px] text-muted-foreground">{SOLD_LABEL}</p>
            )}
            {isForSale(work) && (
              <div className="mt-6" data-work-price>
                {/* No price set: no bare "USD" (36 works on live, 12/2026) — Enquire still offered. */}
                {priceLabel(work) && <p className="break-words font-heading text-3xl">{priceLabel(work)}</p>}
                {!isOwner && (
                  <button type="button" onClick={() => setInquiry(true)} className="mt-4 inline-flex items-center gap-2 bg-primary px-6 py-3 font-mono-caps text-[11px] text-primary-foreground hover:opacity-80">
                    <ShoppingBag className="h-3.5 w-3.5" /> Enquire to Purchase
                  </button>
                )}
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-border pt-6">
              <LikeButton targetId={ref} targetType="portfolio_work" userId={user?.id} />
              {!isOwner && (
                <CollectButton userId={user?.id} artistId={artist.slug || artist.id} artistName={artist.display_name} work={work} workRef={ref} workId={work.id} />
              )}
            </div>
            <div className="mt-3"><ShareButtons url={url} title={`${work.title || "Artwork"} by ${artist.display_name}`} compact /></div>

            {work.description && (
              <div className="mt-6 border-t border-border pt-6">
                <ExpandableText text={work.description} lines={8} className="text-sm leading-relaxed text-muted-foreground" />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. About the Artist */}
      <section className="mt-20 bg-secondary px-6 py-14 md:px-10" data-about-artist>
        <h2 className="font-heading text-3xl tracking-[-0.01em]">About the Artist</h2>
        <div className="mt-8 flex flex-col gap-6 md:flex-row md:items-start">
          <Link to={artistPath(artist)} className="h-24 w-24 shrink-0 overflow-hidden rounded-full bg-muted">
            {artist.avatar_url
              ? <Image src={artist.avatar_url} alt={artist.display_name} fittingType="fill" className="h-full w-full object-cover" />
              : <span className="flex h-full w-full items-center justify-center font-mono-caps text-3xl text-muted-foreground">{artist.display_name?.[0]}</span>}
          </Link>
          <div className="min-w-0 flex-1">
            <Link to={artistPath(artist)} className="font-heading text-2xl tracking-[-0.01em] hover:text-primary">{artist.display_name}</Link>
            <p className="mt-1 font-mono-caps text-[10px] text-muted-foreground">{[disciplineLabel(artist), artist.based_in || artist.chapter].filter(Boolean).join(" · ")}</p>
            {artist.bio && <div className="mt-4 max-w-2xl"><ExpandableText text={artist.bio} lines={4} className="text-sm leading-relaxed text-muted-foreground" /></div>}
            <div className="mt-5 flex flex-wrap items-start gap-3">
              <FollowButton artistProfile={artist} currentUserId={user?.id} />
              <Link to={artistPath(artist)} className="border border-foreground px-4 py-2 font-mono-caps text-[11px] hover:bg-foreground hover:text-background" data-artist-profile-link>
                View profile
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 3. More from the artist */}
      {others.length > 0 && (
        <section className="mx-6 mt-20 md:mx-10" data-more-from>
          <CardRow
            title={`More from ${artist.display_name}`}
            extra={<Link to={artistPath(artist)} className="font-mono-caps text-[11px] text-primary hover:underline">View all</Link>}
            items={others}
            keyOf={({ w, i }) => w.id || i}
            render={({ w, i }) => <WorkCard artist={artist} work={w} index={i} />}
          />
        </section>
      )}

      {/* 4. Similar Artworks (C7) */}
      {similar.length > 0 && (
        <section id="similar" className="mx-6 mt-20 scroll-mt-24 md:mx-10" data-similar>
          <CardRow
            title="Similar Artworks"
            items={similar}
            keyOf={(s) => `${s.artist.id}-${s.work.id || s.index}`}
            render={(s) => <WorkCard artist={s.artist} work={s.work} index={s.index} showArtist />}
          />
        </section>
      )}

      {/* Conversation about this work, after the artwork and the artist. */}
      <section className="mx-6 mt-20 mb-24 border-t border-border pt-8 md:mx-10">
        <CommentsSection
          targetId={ref}
          targetType="portfolio_work"
          userId={user?.id}
          userName={userName}
          ownerId={artist.user_id}
          ownerLabel={work.title ? `"${work.title}"` : "your work"}
        />
      </section>

      <SlimFooter />

      {inquiry && <InquiryModal work={work} artistProfile={artist} type="purchase" onClose={() => setInquiry(false)} />}
      <AnimatePresence>
        {zoom && <PortfolioLightbox images={images} startIndex={shown} work={work} onClose={() => setZoom(false)} />}
      </AnimatePresence>
    </>
  );
}

