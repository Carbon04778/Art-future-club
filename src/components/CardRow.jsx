import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/**
 * A heading and one row of cards with ‹ › arrows, like Julie's Saatchi Art
 * reference (More from, Similar Artworks, Featured in Curated Collections).
 * The row can be swiped on a phone or moved with the arrows (shown on
 * phones too: without them a swipeable row was easy to miss). On a phone the
 * third card clearly peeks in, as a hint that there is more. The arrows only
 * appear when there is more to see, and each greys out at its end. Cards keep
 * their own links, so keyboard users Tab through them.
 *
 *   <CardRow title="More from Jane" extra={<Link…>View all</Link>}
 *            items={…} keyOf={…} render={(item) => <Card/>} />
 */
export default function CardRow({ title, eyebrow, extra, items, render, keyOf }) {
  const ref = useRef(null);
  const [edge, setEdge] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setEdge({ start: el.scrollLeft <= 2, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 });
  }, []);

  useEffect(() => {
    measure();
    const el = ref.current;
    if (!el) return undefined;
    el.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    // Pictures arriving can change the row's width after the first measure.
    const t = setTimeout(measure, 600);
    return () => { clearTimeout(t); el.removeEventListener("scroll", measure); window.removeEventListener("resize", measure); };
  }, [measure, items.length]);

  const move = (dir) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: "smooth" });
  };
  const scrolls = !(edge.start && edge.end);
  const arrow = "flex h-9 w-9 items-center justify-center rounded-full border border-border text-foreground hover:border-foreground disabled:opacity-30 disabled:hover:border-border";

  return (
    <div>
      {/* On a narrow phone the arrows (and "View all") drop under the heading
          rather than squeezing it. */}
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-60">
          {eyebrow && <p className="font-mono-caps text-[11px] text-muted-foreground">{eyebrow}</p>}
          <h2 className={`break-words font-heading text-3xl tracking-[-0.01em] ${eyebrow ? "mt-3 md:text-4xl" : ""}`}>{title}</h2>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-4">
          {extra}
          {scrolls && (
            <div className="flex gap-2" data-row-arrows>
              <button type="button" className={arrow} onClick={() => move(-1)} disabled={edge.start} aria-label={`Previous: ${title}`} data-row-prev>
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button type="button" className={arrow} onClick={() => move(1)} disabled={edge.end} aria-label={`Next: ${title}`} data-row-next>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>
      <div
        ref={ref}
        role="region"
        aria-label={title}
        className="mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-6"
        data-row-track
      >
        {items.map((item, i) => (
          <div key={keyOf ? keyOf(item, i) : i} className="w-[38%] shrink-0 snap-start sm:w-[30%] lg:w-[calc((100%-4.5rem)/4)]" data-row-item>
            {render(item, i)}
          </div>
        ))}
      </div>
    </div>
  );
}
