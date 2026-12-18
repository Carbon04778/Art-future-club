import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Plus, Search, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { Image } from "@/components/ui/image";
import { artistPath } from "@/lib/slugs";
import { disciplineLabel } from "@/lib/disciplines";

/**
 * C1 (Julie, Batch C): on a gallery's page the "Works" section becomes
 * "Represented Artists" — links to the artists' existing AFC profiles.
 *
 * The list is collector_profile.represented_artist_ids (migration 040), kept in
 * the order the gallery added them. Only approved artist profiles are shown,
 * to visitors and owner alike, so an artist who is unpublished later simply
 * drops out without anyone touching the gallery.
 *
 * The owner (or an admin) adds artists by searching published AFC artists by
 * name, and removes them with the × on a card. Nothing is uploaded here.
 */

export const MAX_REPRESENTED = 200;
const COLS = "id,display_name,discipline,disciplines,based_in,avatar_url,portfolio_works,slug,status";

export const representedIds = (profile) =>
  Array.isArray(profile?.represented_artist_ids) ? profile.represented_artist_ids.filter(Boolean) : [];

/** The loaded artists, in the gallery's own order; unknown ids dropped. */
export function inGalleryOrder(ids, artists) {
  const byId = new Map((artists || []).map((a) => [a.id, a]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

export default function RepresentedArtists({ profile, isOwner, onUpdated }) {
  const ids = useMemo(() => representedIds(profile), [profile]);
  const idKey = ids.join(",");
  const [artists, setArtists] = useState([]);
  const [loading, setLoading] = useState(ids.length > 0);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(null);
  const [error, setError] = useState("");
  const searchRef = useRef(null);

  // The represented artists themselves. Only ids not fetched yet are asked
  // for, so adding or removing one does not reload (and flash) the whole list.
  const fetched = useRef(new Set());
  useEffect(() => {
    let alive = true;
    const missing = ids.filter((x) => !fetched.current.has(x));
    if (!missing.length) { setLoading(false); return undefined; }
    if (!fetched.current.size) setLoading(true);
    base44.entities.ArtistProfile
      .filter({ id: { $in: missing }, status: "approved" }, "display_name", MAX_REPRESENTED, COLS)
      .then((rows) => {
        if (!alive) return;
        missing.forEach((x) => fetched.current.add(x));
        setArtists((prev) => [...prev.filter((a) => !missing.includes(a.id)), ...(rows || [])]);
      })
      .catch(() => {})
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // idKey stands for ids: the array is rebuilt on every profile change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idKey]);

  // Search published artists by name, a moment after typing stops.
  useEffect(() => {
    if (!adding) return undefined;
    const q = query.trim();
    if (q.length < 2) { setResults([]); setSearching(false); return undefined; }
    let alive = true;
    setSearching(true);
    const t = setTimeout(() => {
      base44.entities.ArtistProfile.page({
        where: { status: "approved" },
        search: { q, columns: ["display_name"] },
        sort: "display_name",
        limit: 10,
        columns: COLS,
      })
        .then(({ rows }) => { if (alive) setResults(rows || []); })
        .catch(() => { if (alive) setResults([]); })
        .finally(() => { if (alive) setSearching(false); });
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [query, adding]);

  useEffect(() => { if (adding) searchRef.current?.focus(); }, [adding]);

  const shown = inGalleryOrder(ids, artists);
  const freshResults = results.filter((a) => !ids.includes(a.id));

  const save = async (next, busyId) => {
    setError("");
    setSaving(busyId);
    try {
      const updated = await base44.entities.CollectorProfile.update(profile.id, { represented_artist_ids: next });
      onUpdated?.({ ...profile, ...(updated || {}), represented_artist_ids: next });
      return true;
    } catch (e) {
      const msg = String(e?.message || e || "");
      setError(/represented_artist_ids/.test(msg)
        ? "This needs a database update first (migration 040). Nothing was saved."
        : msg || "Could not save. Nothing was changed.");
      return false;
    } finally {
      setSaving(null);
    }
  };

  const add = async (artist) => {
    if (ids.includes(artist.id)) return;
    if (ids.length >= MAX_REPRESENTED) { setError(`A gallery can list up to ${MAX_REPRESENTED} artists.`); return; }
    // Known before saving, so the reload effect has nothing to fetch.
    fetched.current.add(artist.id);
    setArtists((prev) => (prev.some((a) => a.id === artist.id) ? prev : [...prev, artist]));
    if (await save([...ids, artist.id], artist.id)) {
      setQuery("");
      setResults([]);
    }
  };

  const remove = (artist) => save(ids.filter((x) => x !== artist.id), artist.id);

  // Visitors see nothing at all when the gallery has listed no one.
  if (!isOwner && !loading && shown.length === 0) return null;

  return (
    <section className="mt-16" data-represented-artists>
      <div className="flex items-end justify-between gap-4 border-b border-border pb-4">
        <h2 className="font-heading text-3xl tracking-[-0.01em]">
          Represented Artists
          {shown.length > 0 && <span className="ml-3 align-middle font-mono-caps text-[11px] text-muted-foreground" data-represented-count>{shown.length}</span>}
        </h2>
        {isOwner && !adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex items-center gap-2 bg-primary px-4 py-2 font-mono-caps text-[11px] text-primary-foreground hover:opacity-80"
            data-add-represented
          >
            <Plus className="h-3 w-3" /> Add Artist
          </button>
        )}
      </div>

      {isOwner && adding && (
        <div className="mt-6 border border-border p-4" data-represented-search>
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") { setAdding(false); setQuery(""); } }}
              placeholder="Type an artist's name…"
              aria-label="Search Art Future Club artists"
              className="min-w-0 flex-1 bg-transparent py-1 text-sm outline-none"
            />
            <button
              type="button"
              onClick={() => { setAdding(false); setQuery(""); setResults([]); }}
              className="font-mono-caps text-[10px] text-muted-foreground hover:text-foreground"
            >
              Done
            </button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Only artists with a published Art Future Club profile can be added.
          </p>
          {query.trim().length >= 2 && (
            <ul className="mt-3 divide-y divide-border border-t border-border" data-represented-results>
              {searching && <li className="py-3 text-xs text-muted-foreground">Searching…</li>}
              {!searching && freshResults.length === 0 && (
                <li className="py-3 text-xs text-muted-foreground">
                  {results.length ? "Already on your list." : "No published artist by that name."}
                </li>
              )}
              {!searching && freshResults.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm">{a.display_name}</p>
                    <p className="truncate font-mono-caps text-[10px] text-muted-foreground">
                      {[disciplineLabel(a), a.based_in].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => add(a)}
                    disabled={saving === a.id}
                    className="flex shrink-0 items-center gap-1 border border-primary px-2.5 py-1 font-mono-caps text-[10px] text-primary hover:bg-primary hover:text-primary-foreground disabled:opacity-50"
                    data-represented-add={a.id}
                  >
                    {saving === a.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />} Add
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {error && <p className="mt-4 text-sm text-destructive" data-represented-error>{error}</p>}

      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : shown.length === 0 ? (
        <div className="mt-8 border border-border py-12 text-center">
          <p className="font-mono-caps text-[11px] text-muted-foreground">No represented artists listed yet.</p>
          {!adding && (
            <button type="button" onClick={() => setAdding(true)} className="mt-4 font-mono-caps text-[11px] text-primary hover:underline">
              Add the artists you represent →
            </button>
          )}
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" data-represented-list>
          {shown.map((a) => {
            // Laid out like Julie's reference (artmajeur.com/signaturefineart):
            // round portrait, name, discipline and place, the number of works,
            // then three small pictures of the artist's work.
            const works = (a.portfolio_works || []).filter((w) => w?.image_url);
            const pic = a.avatar_url || works[0]?.image_url;
            return (
              <div key={a.id} className="group relative border border-border p-4" data-represented-artist={a.id}>
                <Link to={artistPath(a)} className="block">
                  <div className="flex items-center gap-3 pr-6">
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full bg-muted">
                      {pic ? (
                        <Image src={pic} alt={a.display_name} fittingType="fill" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <span className="font-mono-caps text-xl text-muted-foreground/60">{a.display_name?.[0]}</span>
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="break-words font-heading text-lg leading-tight tracking-[-0.01em] transition-colors group-hover:text-primary">{a.display_name}</h3>
                      <p className="mt-1 break-words font-mono-caps text-[10px] text-muted-foreground" data-represented-meta>
                        {[a.based_in, works.length ? `${works.length} ${works.length === 1 ? "work" : "works"}` : null].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                  </div>
                  {disciplineLabel(a) && <p className="mt-3 break-words font-mono-caps text-[10px] text-primary">{disciplineLabel(a)}</p>}
                  {works.length > 0 && (
                    <div className="mt-3 grid grid-cols-3 gap-1.5" data-represented-thumbs>
                      {works.slice(0, 3).map((w, i) => (
                        <div key={i} className="aspect-square overflow-hidden bg-muted">
                          <Image src={w.image_url} alt={w.title || `${a.display_name}, work ${i + 1}`} fittingType="fill" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
                        </div>
                      ))}
                    </div>
                  )}
                </Link>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => remove(a)}
                    disabled={saving === a.id}
                    aria-label={`Remove ${a.display_name} from represented artists`}
                    title="Remove from this list (the artist's profile is not touched)"
                    className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center bg-background/90 text-muted-foreground hover:text-destructive disabled:opacity-50"
                    data-represented-remove={a.id}
                  >
                    {saving === a.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
