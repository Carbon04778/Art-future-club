import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, Star } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { newsDate } from "@/components/gallery/ProfileNews";

/**
 * C2 (Julie, Batch C): "A Reviews section with a visible review count and an
 * option to submit a review." On gallery, venue and directory pages.
 *
 * Moderation (agreed with the owner, 2026-12-18; enforced by migration 041):
 *   - any signed-in member with a confirmed email may review, once per listing,
 *     never their own listing;
 *   - a review shows only after an admin approves it (Admin → Approvals);
 *   - the reviewer can edit (it goes back for approval) or delete theirs;
 *   - the listing's owner can reply to an approved review.
 */

export const REVIEW_MAX = 3000;

/** Count and average of the approved reviews. */
export function reviewSummary(reviews) {
  const ok = (reviews || []).filter((r) => r.status === "approved");
  const avg = ok.length ? ok.reduce((s, r) => s + Number(r.rating || 0), 0) / ok.length : 0;
  return { count: ok.length, average: Math.round(avg * 10) / 10 };
}

export function reviewPayload(form) {
  const rating = Number(form.rating);
  const body = (form.body || "").trim();
  if (!(rating >= 1 && rating <= 5)) return { error: "Choose a rating from 1 to 5 stars." };
  if (!body) return { error: "Write a few words about your visit." };
  if (body.length > REVIEW_MAX) return { error: `A review can be up to ${REVIEW_MAX.toLocaleString("en")} characters.` };
  return { row: { rating, body } };
}

const friendly = (e) => {
  const m = String(e?.message || e || "");
  if (/profile_review/.test(m) && /(does not exist|schema cache|relation)/i.test(m)) return "Reviews need a database update first (migration 041). Nothing was saved.";
  if (/duplicate key|unique/i.test(m)) return "You have already reviewed this page. You can edit your review instead.";
  if (/own listing/i.test(m)) return "You cannot review your own page.";
  if (/row-level security|permission/i.test(m)) return "Please confirm your email address first, then try again. (Owners cannot review their own page.)";
  return m || "Could not save. Nothing was changed.";
};

export function Stars({ value, size = "h-3.5 w-3.5", label }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={label || `${value} out of 5 stars`} role="img">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`${size} ${n <= Math.round(value) ? "fill-primary text-primary" : "text-muted-foreground/40"}`} />
      ))}
    </span>
  );
}

export default function ProfileReviews({ profile, user, canReply }) {
  const navigate = useNavigate();
  const [reviews, setReviews] = useState(null);
  const [writing, setWriting] = useState(false);
  const [form, setForm] = useState({ rating: 0, body: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [thanks, setThanks] = useState("");
  const [replying, setReplying] = useState(null);
  const [reply, setReply] = useState("");

  useEffect(() => {
    let alive = true;
    // The database returns approved reviews, plus this member's own (any
    // status), plus everything for an admin. Pending ones of other people are
    // filtered out here too, so an admin sees the page as visitors do.
    base44.entities.ProfileReview.filter({ profile_id: profile.id }, "-created_date", 500)
      .then((rows) => alive && setReviews(rows || []))
      .catch(() => alive && setReviews([]));
    return () => { alive = false; };
  }, [profile.id, user?.id]);

  if (reviews === null) return null;

  const isOwnPage = !!user?.id && user.id === profile.user_id;
  const mine = user?.id ? reviews.find((r) => r.reviewer_id === user.id) : null;
  const visible = reviews.filter((r) => r.status === "approved");
  const { count, average } = reviewSummary(reviews);

  const startWriting = () => {
    if (!user?.id) { navigate("/login"); return; }
    setError(""); setThanks("");
    setForm(mine ? { rating: mine.rating, body: mine.body } : { rating: 0, body: "" });
    setWriting(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    const { row, error: bad } = reviewPayload(form);
    if (bad) { setError(bad); return; }
    setBusy(true); setError("");
    try {
      const saved = mine
        ? await base44.entities.ProfileReview.update(mine.id, row)
        : await base44.entities.ProfileReview.create({ ...row, profile_id: profile.id, reviewer_id: user.id });
      const merged = { ...(mine || {}), ...row, ...(saved || {}), status: saved?.status || "pending" };
      setReviews((list) => [merged, ...list.filter((r) => r.id !== merged.id)]);
      setWriting(false);
      setThanks("Thank you! Your review will appear here once it has been approved.");
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  };

  const removeMine = async () => {
    if (!mine || !window.confirm("Delete your review?")) return;
    setBusy(true); setError("");
    try {
      await base44.entities.ProfileReview.delete(mine.id);
      setReviews((list) => list.filter((r) => r.id !== mine.id));
      setThanks("");
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  };

  const saveReply = async (r) => {
    setBusy(true); setError("");
    try {
      const saved = await base44.entities.ProfileReview.update(r.id, { reply: reply.trim() || null });
      setReviews((list) => list.map((x) => (x.id === r.id ? { ...x, ...(saved || {}), reply: saved?.reply ?? (reply.trim() || null) } : x)));
      setReplying(null); setReply("");
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  };

  const field = "w-full border border-border bg-transparent px-3 py-2 text-sm outline-none focus:border-primary";

  return (
    <section id="reviews" className="mt-16 scroll-mt-24" data-profile-reviews>
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 className="font-heading text-3xl tracking-[-0.01em]">Reviews</h2>
          <span className="font-mono-caps text-[11px] text-muted-foreground" data-review-count>
            {count} {count === 1 ? "review" : "reviews"}
          </span>
          {count > 0 && (
            <span className="flex items-center gap-1.5" data-review-average>
              <Stars value={average} label={`Average ${average} out of 5 stars`} />
              <span className="font-mono-caps text-[11px] text-muted-foreground">{average.toFixed(1)}</span>
            </span>
          )}
        </div>
        {!isOwnPage && !writing && (
          <button type="button" onClick={startWriting} className="bg-primary px-4 py-2 font-mono-caps text-[11px] text-primary-foreground hover:opacity-80" data-review-write>
            {mine ? "Edit your review" : user?.id ? "Write a review" : "Sign in to review"}
          </button>
        )}
      </div>

      {thanks && <p className="mt-4 text-sm text-primary" data-review-thanks>{thanks}</p>}
      {error && <p className="mt-4 text-sm text-destructive" data-review-error>{error}</p>}

      {writing && (
        <form onSubmit={submit} className="mt-6 space-y-3 border border-border p-4" data-review-form>
          <div className="flex items-center gap-1" role="radiogroup" aria-label="Your rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={form.rating === n}
                aria-label={`${n} star${n > 1 ? "s" : ""}`}
                onClick={() => setForm((f) => ({ ...f, rating: n }))}
                className="p-0.5"
                data-review-star={n}
              >
                <Star className={`h-6 w-6 ${n <= form.rating ? "fill-primary text-primary" : "text-muted-foreground/50"}`} />
              </button>
            ))}
          </div>
          <textarea value={form.body} onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))} rows={5} maxLength={REVIEW_MAX} placeholder="What was your visit like?" aria-label="Your review" className={field} />
          <p className="text-xs text-muted-foreground">Reviews are checked by the Art Future Club team before they appear{mine ? ". Editing sends yours for checking again." : "."}</p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className="flex items-center gap-2 bg-primary px-4 py-2 font-mono-caps text-[11px] text-primary-foreground hover:opacity-80 disabled:opacity-50">
              {busy && <Loader2 className="h-3 w-3 animate-spin" />} {mine ? "Send changes" : "Send review"}
            </button>
            <button type="button" onClick={() => { setWriting(false); setError(""); }} className="border border-border px-4 py-2 font-mono-caps text-[11px] text-muted-foreground hover:text-foreground">Cancel</button>
          </div>
        </form>
      )}

      {/* The member's own review while it waits (or was not approved). */}
      {mine && mine.status !== "approved" && !writing && (
        <div className="mt-6 border border-dashed border-border p-4" data-review-mine>
          <p className="font-mono-caps text-[10px] text-muted-foreground">
            {mine.status === "rejected" ? "Your review was not approved" : "Your review — waiting for approval"}
            {mine.status === "rejected" && mine.review_note ? `: ${mine.review_note}` : ""}
          </p>
          <div className="mt-2"><Stars value={mine.rating} /></div>
          <p className="mt-2 whitespace-pre-line break-words text-sm text-muted-foreground">{mine.body}</p>
          <button type="button" onClick={removeMine} disabled={busy} className="mt-3 font-mono-caps text-[10px] text-muted-foreground hover:text-destructive">Delete my review</button>
        </div>
      )}

      {visible.length === 0 ? (
        <p className="mt-8 font-mono-caps text-[11px] text-muted-foreground">No reviews yet.{!isOwnPage && !mine ? " Be the first to write one." : ""}</p>
      ) : (
        <ul className="mt-6 divide-y divide-border">
          {visible.map((r) => (
            <li key={r.id} className="py-6" data-review={r.id}>
              <div className="flex flex-wrap items-center gap-3">
                <Stars value={r.rating} />
                <span className="text-sm">{r.reviewer_name || "Member"}</span>
                <span className="font-mono-caps text-[10px] text-muted-foreground">{newsDate(r.created_date)}</span>
              </div>
              <p className="mt-2 max-w-2xl whitespace-pre-line break-words text-sm leading-relaxed text-muted-foreground">{r.body}</p>
              {r.reply && replying !== r.id && (
                <div className="mt-3 max-w-2xl border-l-2 border-primary pl-4" data-review-reply>
                  <p className="font-mono-caps text-[10px] text-primary">Reply from {profile.display_name}</p>
                  <p className="mt-1 whitespace-pre-line break-words text-sm text-muted-foreground">{r.reply}</p>
                </div>
              )}
              {canReply && replying !== r.id && (
                <button type="button" onClick={() => { setReplying(r.id); setReply(r.reply || ""); setError(""); }} className="mt-3 font-mono-caps text-[10px] text-primary hover:underline" data-review-reply-open>
                  {r.reply ? "Edit reply" : "Reply"}
                </button>
              )}
              {canReply && replying === r.id && (
                <div className="mt-3 max-w-2xl space-y-2">
                  <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={3} maxLength={2000} aria-label="Your reply" className={field} />
                  <div className="flex gap-2">
                    <button type="button" onClick={() => saveReply(r)} disabled={busy} className="bg-primary px-3 py-1.5 font-mono-caps text-[10px] text-primary-foreground hover:opacity-80 disabled:opacity-50" data-review-reply-save>Save reply</button>
                    <button type="button" onClick={() => setReplying(null)} className="border border-border px-3 py-1.5 font-mono-caps text-[10px] text-muted-foreground">Cancel</button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
