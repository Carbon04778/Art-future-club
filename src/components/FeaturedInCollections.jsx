import React, { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { CollectionCard } from "@/components/CollectionCards";
import CardRow from "@/components/CardRow";
import { collectionCards } from "@/lib/artworks";

/**
 * C6 (Julie, Batch C): "Featured in Curated Collections" on an artist's
 * profile — collections, made by OTHER members, that include this artist's
 * work, in the same compact card format (name, cover, link to the full
 * collection). Kept apart from the artist's own "Collections".
 *
 * Saved works name the artist by the address they were saved from (slug, or
 * the id on old links), so both are looked up. What a visitor may see is
 * still the database's rule (migration 029); hidden collections simply do
 * not come back. Nothing is shown when there are none.
 */
export default function FeaturedInCollections({ artist }) {
  const [cards, setCards] = useState([]);

  useEffect(() => {
    if (!artist?.id) return undefined;
    let alive = true;
    (async () => {
      const keys = [artist.slug, artist.id].filter(Boolean).map(String);
      const mine = await base44.entities.CollectedWork
        .filter({ artist_id: { $in: keys } }, "-created_date", 1000, "collection_id,user_id")
        .catch(() => []);
      const ids = [...new Set(mine
        .filter((w) => w.collection_id && (!artist.user_id || w.user_id !== artist.user_id))
        .map((w) => w.collection_id))];
      if (!ids.length) { if (alive) setCards([]); return; }
      const [collections, works] = await Promise.all([
        base44.entities.Collection.filter({ id: { $in: ids } }, "name", 200).catch(() => []),
        base44.entities.CollectedWork.filter({ collection_id: { $in: ids } }, "created_date", 2000,
          "id,collection_id,work_ref,work_image_url,created_date").catch(() => []),
      ]);
      if (alive) setCards(collectionCards(collections, works));
    })();
    return () => { alive = false; };
  }, [artist?.id, artist?.slug, artist?.user_id]);

  if (!cards.length) return null;

  return (
    <section className="border-t border-border px-6 py-16 md:px-10" data-testid="featured-in">
      {/* One row with ‹ › arrows, like the Saatchi artist profile. */}
      <CardRow eyebrow="Curated" title="Featured in Curated Collections" items={cards} keyOf={(c) => c.id}
        render={(c) => <CollectionCard card={c} testId="featured-card" />} />
    </section>
  );
}
