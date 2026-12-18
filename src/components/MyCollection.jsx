import React, { useState, useEffect, useMemo } from "react";
import { base44 } from "@/api/base44Client";
import { Bookmark, Loader2, Plus } from "lucide-react";
import { useDataRevision } from "@/lib/dataRevision";
import CollectionCards from "@/components/CollectionCards";
import { collectionCards } from "@/lib/artworks";

/**
 * A member's collections on their artist, gallery or collector page (B10:
 * "Like in pinterest").
 *
 * C5 (Julie, Batch C): "To keep profiles from becoming overcrowded, display
 * each collection as a card containing the collection name [and] a cover
 * image using the first artwork added. Do not display every saved artwork
 * directly on the profile. Clicking a collection card should open a dedicated
 * collection page". So this shows cards only; the works, and the owner's
 * tools (rename, delete, move, add to another collection, remove), are on the
 * collection page (src/pages/CollectionPage.jsx).
 *
 * Who may see a member's collections is decided by the database (migration
 * 029). If it returns nothing, nothing is shown.
 */
export default function MyCollection({ userId, isOwner = false }) {
  const [works, setWorks] = useState([]);
  const [collections, setCollections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [newName, setNewName] = useState("");
  const rev = useDataRevision();

  useEffect(() => {
    if (!userId) { setLoading(false); return undefined; }
    let alive = true;
    Promise.all([
      base44.entities.CollectedWork.filter({ user_id: userId }, "-created_date", 1000).catch(() => []),
      base44.entities.Collection.filter({ user_id: userId }, "name", 200).catch(() => []),
    ]).then(([w, k]) => {
      if (!alive) return;
      setWorks(w);
      setCollections(k);
    }).finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [userId, rev]);

  // Owners also see their empty collections, so they know they exist.
  const cards = useMemo(
    () => collectionCards(collections, works, { unsortedOf: userId, keepEmpty: isOwner }),
    [collections, works, userId, isOwner],
  );
  const unique = useMemo(() => new Set(works.map((w) => w.work_ref)).size, [works]);

  const create = async () => {
    const name = newName.trim();
    if (!name) return;
    setBusy(true); setError("");
    try {
      const k = await base44.entities.Collection.create({ user_id: userId, name });
      setCollections((prev) => [...prev, k].sort((a, b) => a.name.localeCompare(b.name)));
      setNewName("");
    } catch (e) {
      setError(String(e?.message || e) || "Could not save. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  // Nothing collected and not your own page: show nothing.
  if (!loading && cards.length === 0 && !isOwner) return null;

  return (
    <section className="border-t border-border px-6 py-16 md:px-10" data-testid="collections">
      <p className="font-mono-caps text-[11px] text-muted-foreground">Collection</p>
      <h2 className="mt-3 font-heading text-3xl tracking-[-0.02em] md:text-4xl">
        {isOwner ? "My Collections" : "Collections"}
      </h2>

      {isOwner && (
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={80} placeholder="New collection…"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); create(); } }}
            className="w-48 border border-border bg-transparent px-2 py-1 text-xs outline-none focus:border-foreground" aria-label="New collection name" />
          <button type="button" onClick={create} disabled={!newName.trim() || busy}
            className="flex items-center gap-1 font-mono-caps text-[10px] text-primary disabled:opacity-40">
            <Plus className="h-3 w-3" /> Create
          </button>
          <span className="text-xs text-muted-foreground">Open a collection to rename it, or to move or remove works.</span>
        </div>
      )}

      {error && <p className="mt-4 text-sm text-destructive" role="alert">{error}</p>}

      {loading ? (
        <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : cards.length === 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">
          Nothing collected yet. Use the Collect button on any artwork to save it into a collection.
        </p>
      ) : (
        <>
          <CollectionCards cards={cards} />
          {unique > 0 && (
            <p className="mt-6 flex items-center gap-1.5 font-mono-caps text-[10px] text-muted-foreground">
              <Bookmark className="h-3 w-3" /> {unique} work{unique === 1 ? "" : "s"}
              {collections.length > 0 && ` · ${collections.length} collection${collections.length === 1 ? "" : "s"}`}
            </p>
          )}
        </>
      )}
    </section>
  );
}
