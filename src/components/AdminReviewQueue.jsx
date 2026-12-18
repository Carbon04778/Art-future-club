import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Loader2, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { spacePath } from "@/lib/slugs";
import { isVenueType } from "@/lib/venueTypes";
import { useDataRevision } from "@/lib/dataRevision";
import { Stars } from "@/components/gallery/ProfileReviews";
import { newsDate } from "@/components/gallery/ProfileNews";

/**
 * Reviews waiting for approval, in the Approvals tab (C2). A review only
 * appears on a gallery / venue / directory page once approved here. Shows
 * nothing while the queue is empty (or before migration 041 is run).
 */
export default function AdminReviewQueue() {
  const [pending, setPending] = useState([]);
  const [listings, setListings] = useState({});
  const [busy, setBusy] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const rev = useDataRevision();

  const load = async () => {
    try {
      const rows = await base44.entities.ProfileReview.filter({ status: "pending" }, "created_date", 200);
      setPending(rows || []);
      const ids = [...new Set((rows || []).map((r) => r.profile_id))];
      if (ids.length) {
        const ls = await base44.entities.CollectorProfile.filter({ id: { $in: ids } }, null, 200, "id,display_name,type,slug");
        setListings(Object.fromEntries(ls.map((l) => [l.id, l])));
      }
    } catch {
      setPending([]);
    }
  };
  useEffect(() => { load(); }, [rev]);

  const decide = async (r, approve) => {
    setBusy(r.id); setError("");
    try {
      await base44.entities.ProfileReview.update(r.id, { status: approve ? "approved" : "rejected", review_note: approve ? null : (note.trim() || null) });
      setPending((list) => list.filter((x) => x.id !== r.id));
      setRejecting(null); setNote("");
      setDone(approve ? "Review approved. It now shows on the page." : "Review turned down.");
      setTimeout(() => setDone(""), 3000);
    } catch (e) {
      setError(String(e?.message || e));
    } finally {
      setBusy(null);
    }
  };

  if (!pending.length && !done) return null;

  return (
    <div className="border border-border p-4" data-review-queue>
      <p className="font-mono-caps text-[11px] text-primary">Reviews waiting · {pending.length}</p>
      {done && <p className="mt-2 text-sm text-primary">{done}</p>}
      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
      <ul className="mt-3 divide-y divide-border">
        {pending.map((r) => {
          const l = listings[r.profile_id];
          return (
            <li key={r.id} className="py-4" data-review-pending={r.id}>
              <div className="flex flex-wrap items-center gap-3">
                <Stars value={r.rating} />
                <span className="text-sm">{r.reviewer_name || "Member"}</span>
                <span className="font-mono-caps text-[10px] text-muted-foreground">{newsDate(r.created_date)}</span>
                {l && (
                  <Link to={spacePath(l, isVenueType(l.type))} target="_blank" className="font-mono-caps text-[10px] text-primary hover:underline">
                    on {l.display_name}
                  </Link>
                )}
              </div>
              <p className="mt-2 whitespace-pre-line break-words text-sm text-muted-foreground">{r.body}</p>
              {rejecting === r.id ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason (optional, shown to the reviewer)" className="min-w-0 flex-1 border border-border bg-transparent px-3 py-1.5 text-sm" />
                  <button type="button" onClick={() => decide(r, false)} disabled={busy === r.id} className="border border-destructive px-3 py-1.5 font-mono-caps text-[10px] text-destructive">Turn down</button>
                  <button type="button" onClick={() => setRejecting(null)} className="font-mono-caps text-[10px] text-muted-foreground">Cancel</button>
                </div>
              ) : (
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={() => decide(r, true)} disabled={busy === r.id} className="flex items-center gap-1 bg-primary px-3 py-1.5 font-mono-caps text-[10px] text-primary-foreground disabled:opacity-50" data-review-approve>
                    {busy === r.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />} Approve
                  </button>
                  <button type="button" onClick={() => { setRejecting(r.id); setNote(""); }} className="flex items-center gap-1 border border-border px-3 py-1.5 font-mono-caps text-[10px] text-muted-foreground hover:text-destructive" data-review-reject>
                    <X className="h-3 w-3" /> Turn down
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
