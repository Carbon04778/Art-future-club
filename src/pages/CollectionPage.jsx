import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Check, Loader2, Pencil, Trash2, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { Image } from "@/components/ui/image";
import SlimFooter from "@/components/SlimFooter";
import { applySeo, absoluteUrl, SITE_NAME } from "@/lib/seo";
import { artistPath, spacePath, collectorPath } from "@/lib/slugs";
import { isVenueType, PEOPLE_TYPES } from "@/lib/venueTypes";
import { collectedWorkPath } from "@/lib/artworks";

const UNSORTED = "unsorted";

/**
 * C5 (Julie, Batch C): a collection's own page — "showing all the saved
 * artworks, each linked to its artwork detail page".
 *
 *   /collections/<collection id>   a named collection
 *   /collections/u-<member id>     that member's unsorted saves
 *
 * The owner manages it here (these tools used to sit on the profile):
 * rename, delete (its works go back to Unsorted), and per work: remove from
 * this collection, move to another, or also add to another (I2, Julie 17/12:
 * "collect and archive the same image more than one time in different
 * collections"). Each collection a work is in is its own row, so adding never
 * takes it out of the others.
 *
 * Who can see it is the database's rule (migration 029); if it returns
 * nothing, the page says it is not available.
 */
export default function CollectionPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [collection, setCollection] = useState(null);
  const [works, setWorks] = useState([]);
  const [missing, setMissing] = useState(false);
  const [owner, setOwner] = useState(null); // { name, href }
  const [user, setUser] = useState(null);
  const [mine, setMine] = useState({ works: [], collections: [] });
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [renameTo, setRenameTo] = useState("");

  const unsortedOf = id?.startsWith("u-") ? id.slice(2) : null;

  useEffect(() => {
    let alive = true;
    setMissing(false); setCollection(null); setWorks([]);
    (async () => {
      let k;
      if (unsortedOf) {
        k = { id: UNSORTED, name: "Unsorted", user_id: unsortedOf };
      } else {
        k = (await base44.entities.Collection.filter({ id }, null, 1).catch(() => []))[0];
      }
      if (!k) { if (alive) setMissing(true); return; }
      const w = await base44.entities.CollectedWork
        .filter(unsortedOf ? { user_id: unsortedOf, collection_id: null } : { collection_id: k.id }, "created_date", 1000)
        .catch(() => []);
      if (!alive) return;
      if (unsortedOf && w.length === 0) { setMissing(true); return; }
      setCollection(k);
      setWorks(w);
      // Whose collection: their artist, gallery or collector page.
      const [a, c] = await Promise.all([
        base44.entities.ArtistProfile.filter({ user_id: k.user_id }, null, 1, "id,slug,display_name").catch(() => []),
        base44.entities.CollectorProfile.filter({ user_id: k.user_id }, null, 1, "id,slug,display_name,type").catch(() => []),
      ]);
      if (!alive) return;
      if (a[0]) setOwner({ name: a[0].display_name, href: artistPath(a[0]) });
      else if (c[0]) setOwner({ name: c[0].display_name, href: PEOPLE_TYPES.includes(c[0].type) ? collectorPath(c[0]) : spacePath(c[0], isVenueType(c[0].type)) });
    })();
    base44.auth.me().then((u) => alive && setUser(u)).catch(() => {});
    return () => { alive = false; };
  }, [id, unsortedOf]);

  const isOwner = !!user?.id && !!collection && user.id === collection.user_id;

  // The owner's other collections and saves, for Move / Add to / "In: …".
  useEffect(() => {
    if (!isOwner) return undefined;
    let alive = true;
    Promise.all([
      base44.entities.CollectedWork.filter({ user_id: user.id }, "-created_date", 1000).catch(() => []),
      base44.entities.Collection.filter({ user_id: user.id }, "name", 200).catch(() => []),
    ]).then(([w, k]) => alive && setMine({ works: w, collections: k }));
    return () => { alive = false; };
  }, [isOwner, user?.id]);

  useEffect(() => {
    if (!collection) return undefined;
    return applySeo({
      title: `${collection.name}${owner ? ` — a collection by ${owner.name}` : ""} | ${SITE_NAME}`,
      description: `${works.length} ${works.length === 1 ? "artwork" : "artworks"} collected${owner ? ` by ${owner.name}` : ""} on ${SITE_NAME}.`,
      image: works.find((w) => w.work_image_url)?.work_image_url || "",
      canonical: absoluteUrl(`/collections/${id}`),
      noindex: !!unsortedOf,
    });
  }, [collection, owner, works, id, unsortedOf]);

  const here = collection?.id || UNSORTED;
  const inCollections = (w) => new Set(mine.works.filter((x) => x.work_ref === w.work_ref).map((x) => x.collection_id || UNSORTED));
  const nameOf = (cid) => (cid === UNSORTED ? "Unsorted" : mine.collections.find((k) => k.id === cid)?.name || "");

  const run = async (key, fn) => {
    setBusy(key); setError("");
    try { await fn(); } catch (e) { setError(String(e?.message || e) || "Could not save. Please try again."); }
    finally { setBusy(null); }
  };
  const rename = () => run("rename", async () => {
    const name = renameTo.trim();
    if (!name) return;
    await base44.entities.Collection.update(collection.id, { name });
    setCollection((k) => ({ ...k, name }));
    setRenaming(false);
  });
  const removeCollection = () => {
    if (!window.confirm(`Delete the collection "${collection.name}"? Its works are kept and move to Unsorted.`)) return;
    run("delete", async () => {
      await base44.entities.Collection.delete(collection.id);
      navigate(owner?.href || "/", { replace: true });
    });
  };
  const removeWork = (w) => run(w.id, async () => {
    await base44.entities.CollectedWork.delete(w.id);
    setWorks((prev) => prev.filter((x) => x.id !== w.id));
    setMine((m) => ({ ...m, works: m.works.filter((x) => x.id !== w.id) }));
  });
  const moveWork = (w, to) => run(w.id, async () => {
    const collection_id = to === UNSORTED ? null : to;
    await base44.entities.CollectedWork.update(w.id, { collection_id });
    setWorks((prev) => prev.filter((x) => x.id !== w.id));
    setMine((m) => ({ ...m, works: m.works.map((x) => (x.id === w.id ? { ...x, collection_id } : x)) }));
  });
  // I2: the same work into one more collection; it stays here too.
  const COPY = ["artist_id", "artist_name", "work_ref", "work_id", "work_title", "work_image_url", "work_medium", "work_dimensions", "work_year", "work_description", "work_price", "work_currency", "collector_profile_id"];
  const addWork = (w, to) => run(w.id, async () => {
    if (!to || inCollections(w).has(to)) return;
    const rec = await base44.entities.CollectedWork.create({
      user_id: user.id,
      collection_id: to === UNSORTED ? null : to,
      ...Object.fromEntries(COPY.filter((k) => w[k] != null).map((k) => [k, w[k]])),
    });
    setMine((m) => ({ ...m, works: [rec, ...m.works] }));
  });

  const cover = useMemo(() => works.find((w) => w.work_image_url)?.work_image_url, [works]);

  if (missing) {
    return (
      <>
        <div className="mx-auto max-w-3xl px-6 py-32 text-center" data-collection-missing>
          <p className="font-mono-caps text-[11px] text-muted-foreground">This collection is not available.</p>
          <p className="mt-3 text-sm text-muted-foreground">It may have been deleted, or it may be visible to members only.</p>
          <Link to="/" className="mt-6 inline-block font-mono-caps text-[11px] text-primary hover:underline">← Home</Link>
        </div>
        <SlimFooter />
      </>
    );
  }
  if (!collection) {
    return <div className="flex min-h-screen items-center justify-center"><div className="h-6 w-6 animate-spin rounded-full border-2 border-border border-t-foreground" /></div>;
  }

  return (
    <>
      <div className="px-6 pt-10 md:px-10">
        {owner && (
          <Link to={owner.href} className="inline-flex items-center gap-1 font-mono-caps text-[11px] text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3 w-3" /> {owner.name}
          </Link>
        )}
      </div>

      <section className="px-6 pb-24 pt-8 md:px-10" data-collection-page>
        <div className="flex flex-col gap-6 md:flex-row md:items-end">
          {cover && (
            <div className="h-28 w-28 shrink-0 overflow-hidden bg-muted">
              <Image src={cover} alt="" fittingType="fill" className="h-full w-full object-cover" />
            </div>
          )}
          <div className="min-w-0">
            <p className="font-mono-caps text-[11px] text-muted-foreground">Collection</p>
            {renaming ? (
              <div className="mt-2 flex items-center gap-2">
                <input value={renameTo} onChange={(e) => setRenameTo(e.target.value)} maxLength={80} aria-label="Collection name"
                  className="w-64 max-w-full border border-border bg-transparent px-2 py-1 text-lg outline-none focus:border-foreground" />
                <button type="button" onClick={rename} aria-label="Save name"><Check className="h-4 w-4 text-primary" /></button>
                <button type="button" onClick={() => setRenaming(false)} aria-label="Cancel"><X className="h-4 w-4" /></button>
              </div>
            ) : (
              <h1 className="mt-2 break-words font-heading text-4xl font-medium tracking-[-0.02em] md:text-5xl">{collection.name}</h1>
            )}
            <p className="mt-2 font-mono-caps text-[11px] text-muted-foreground">
              {works.length} {works.length === 1 ? "work" : "works"}
              {owner && <> · by <Link to={owner.href} className="text-primary hover:underline">{owner.name}</Link></>}
            </p>
            {isOwner && collection.id !== UNSORTED && !renaming && (
              <div className="mt-3 flex flex-wrap gap-4 font-mono-caps text-[10px] text-muted-foreground">
                <button type="button" onClick={() => { setRenaming(true); setRenameTo(collection.name); }} className="flex items-center gap-1 hover:text-foreground"><Pencil className="h-3 w-3" /> Rename</button>
                <button type="button" onClick={removeCollection} className="flex items-center gap-1 hover:text-destructive"><Trash2 className="h-3 w-3" /> Delete collection</button>
              </div>
            )}
          </div>
        </div>

        {error && <p className="mt-6 text-sm text-destructive" role="alert">{error}</p>}

        {works.length === 0 ? (
          <p className="mt-10 text-sm text-muted-foreground">No works in this collection yet. Use the Collect button on any artwork to add one.</p>
        ) : (
          <div className="mt-10 grid grid-cols-2 gap-6 md:grid-cols-3 lg:grid-cols-4">
            {works.map((w) => {
              const href = collectedWorkPath(w);
              const body = (
                <>
                  <div className="aspect-square overflow-hidden bg-muted" data-artwork>
                    {w.work_image_url && (
                      <Image src={w.work_image_url} alt={w.work_title || "Collected work"} fittingType="fill"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
                    )}
                  </div>
                  <p className="mt-3 break-words font-heading text-lg leading-tight tracking-[-0.01em] group-hover:text-primary">{w.work_title || "Untitled"}</p>
                  <p className="break-words font-mono-caps text-[10px] text-muted-foreground">{w.artist_name}{w.work_medium ? ` · ${w.work_medium}` : ""}</p>
                </>
              );
              const has = isOwner ? inCollections(w) : new Set();
              const others = mine.collections.filter((k) => !has.has(k.id));
              return (
                <div key={w.id} className="group relative min-w-0" data-testid="collected-work">
                  {href ? <Link to={href} className="block" data-work-link>{body}</Link> : <div>{body}</div>}
                  {isOwner && (
                    <div className="mt-2 space-y-1.5" data-work-collections>
                      <p className="truncate text-[11px] text-muted-foreground" title={[...has].map(nameOf).join(", ")}>
                        In: {[...has].map(nameOf).filter(Boolean).join(", ")}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <select value={here} onChange={(e) => moveWork(w, e.target.value)} disabled={busy === w.id} data-move-to
                          aria-label={`Move ${w.work_title || "work"} to another collection`} title="Move: takes it out of this collection"
                          className="max-w-[9rem] border border-border bg-background px-1 py-0.5 text-[11px]">
                          <option value={here}>Move to…</option>
                          {here !== UNSORTED && !has.has(UNSORTED) && <option value={UNSORTED}>Unsorted</option>}
                          {mine.collections.filter((k) => k.id !== here && !has.has(k.id)).map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
                        </select>
                        {others.length > 0 && (
                          <select value="" onChange={(e) => addWork(w, e.target.value)} disabled={busy === w.id} data-add-to
                            aria-label={`Also add ${w.work_title || "work"} to another collection`} title="Add: keeps it here too"
                            className="max-w-[9rem] border border-border bg-background px-1 py-0.5 text-[11px]">
                            <option value="">+ Add to…</option>
                            {others.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
                          </select>
                        )}
                      </div>
                    </div>
                  )}
                  {isOwner && (
                    <button type="button" onClick={() => removeWork(w)} disabled={busy === w.id}
                      aria-label={`Remove ${w.work_title || "work"} from this collection`}
                      className="absolute right-2 top-2 bg-background/80 p-1.5 opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100 focus:opacity-100 disabled:opacity-50">
                      {busy === w.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
      <SlimFooter />
    </>
  );
}
