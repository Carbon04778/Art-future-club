import React from "react";
import { Link } from "react-router-dom";
import { Bookmark } from "lucide-react";
import { Image } from "@/components/ui/image";

/**
 * C5 (Julie, Batch C): collections as compact cards — the collection name and
 * a cover picture (the first artwork added). Clicking opens the collection's
 * own page. Used for a member's Collections and for "Featured in Curated
 * Collections" (C6).
 */
export function CollectionCard({ card: c, testId = "collection-card" }) {
  return (
        <Link to={c.href} className="group block min-w-0" data-testid={testId} data-collection-id={c.id}>
          <div className="aspect-square overflow-hidden bg-muted">
            {c.cover ? (
              <Image src={c.cover} alt={c.name} fittingType="fill" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
            ) : (
              <div className="flex h-full w-full items-center justify-center"><Bookmark className="h-6 w-6 text-muted-foreground/40" /></div>
            )}
          </div>
          <p className="mt-3 break-words font-heading text-lg leading-tight tracking-[-0.01em] group-hover:text-primary">{c.name}</p>
          <p className="mt-0.5 font-mono-caps text-[10px] text-muted-foreground">
            {c.count} {c.count === 1 ? "work" : "works"}{c.by ? ` · ${c.by}` : ""}
          </p>
        </Link>
  );
}

export default function CollectionCards({ cards, testId = "collection-card" }) {
  return (
    <div className="mt-8 grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4">
      {cards.map((c) => <CollectionCard key={c.id} card={c} testId={testId} />)}
    </div>
  );
}
