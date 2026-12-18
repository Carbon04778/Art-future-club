import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { UserPlus, UserCheck, Loader2 } from "lucide-react";

/**
 * Follow / unfollow a member.
 *
 * THREE BUGS THIS FIXES
 *
 * 1. No error handling. Every call was unguarded, so a rejected insert left
 *    the button looking unchanged with no explanation — the reported
 *    "follow button does not work".
 *
 * 2. No loading state. Clicking twice quickly fired two inserts, creating
 *    duplicate follow rows.
 *
 * 3. Unclaimed profiles. Admin-created listings have no user_id, so the
 *    component returned early and rendered nothing at all — no button, no
 *    follower count, no explanation.
 *
 * I1 (Julie 17/12: "lots of artists who dont have a follow button"): 17 of 86
 * published artists, and most galleries, have no account behind them. They
 * can be followed now: the follow points at the page itself (its id) until
 * someone claims it. Follows on either id are counted, so nobody loses their
 * followers when a page is claimed. Signed out, Follow leads to sign in.
 */
/*
 * alwaysCount (C2, Julie: "A visible follower count"): the count is shown as
 * "N followers" beside the button, 0 included — used in the header of gallery,
 * venue and directory pages. Elsewhere the count only appears once it is > 0.
 */
export default function FollowButton({ artistProfile, currentUserId, alwaysCount = false }) {
  const [following, setFollowing] = useState(false);
  const [followId, setFollowId] = useState(null);
  const [count, setCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const navigate = useNavigate();
  // The account when there is one, otherwise the page itself.
  const targetId = artistProfile?.user_id || artistProfile?.id || null;
  const ids = [artistProfile?.user_id, artistProfile?.id].filter(Boolean).map(String);
  const idsKey = ids.join(",");

  useEffect(() => {
    if (!idsKey) return undefined;
    let alive = true;
    base44.entities.Follow
      .filter({ following_id: { $in: idsKey.split(",") } })
      .then((follows) => {
        if (!alive) return;
        setCount(new Set(follows.map((f) => f.follower_id)).size);
        const mine = currentUserId
          ? follows.find((f) => f.follower_id === currentUserId)
          : null;
        setFollowing(!!mine);
        setFollowId(mine?.id ?? null);
      })
      .catch(() => {
        if (alive) setCount(0);
      });
    return () => { alive = false; };
  }, [idsKey, currentUserId]);

  const toggle = async () => {
    if (!currentUserId) { navigate("/login"); return; }
    if (busy) return;
    setError("");
    setBusy(true);

    // Optimistic, then reconciled — the button responds immediately rather
    // than appearing to do nothing while the request is in flight.
    const wasFollowing = following;
    setFollowing(!wasFollowing);
    setCount((c) => (wasFollowing ? Math.max(0, c - 1) : c + 1));

    try {
      if (wasFollowing) {
        if (followId) await base44.entities.Follow.delete(followId);
        setFollowId(null);
      } else {
        const f = await base44.entities.Follow.create({
          follower_id: currentUserId,
          following_id: targetId,
          following_name: artistProfile.display_name || "",
        });
        setFollowId(f?.id ?? null);
      }
    } catch (e) {
      // Put it back the way it was, and say why.
      setFollowing(wasFollowing);
      setCount((c) => (wasFollowing ? c + 1 : Math.max(0, c - 1)));
      setError(String(e?.message || e) || "Could not update.");
    } finally {
      setBusy(false);
    }
  };

  // Nothing to follow (no page given).
  if (!targetId) return null;

  // Following yourself makes no sense.
  if (currentUserId && currentUserId === artistProfile?.user_id) {
    return count > 0 || alwaysCount ? (
      <div className="flex items-center gap-1.5 font-mono-caps text-[11px] text-muted-foreground">
        <UserPlus className="h-4 w-4" />
        <span data-follower-count>{count} {count === 1 ? "follower" : "followers"}</span>
      </div>
    ) : null;
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        data-follow-button
        title={currentUserId ? undefined : "Sign in to follow"}
        aria-pressed={following}
        className={`flex items-center gap-2 border px-4 py-2 font-mono-caps text-[11px] transition-colors disabled:opacity-60 ${
          following
            ? "border-foreground bg-foreground text-background"
            : "border-border text-muted-foreground hover:border-foreground hover:text-foreground"
        }`}
      >
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : following ? (
          <UserCheck className="h-3.5 w-3.5" />
        ) : (
          <UserPlus className="h-3.5 w-3.5" />
        )}
        {following ? "Following" : "Follow"}
        {count > 0 && !alwaysCount && <span className="opacity-60">· {count}</span>}
      </button>
      {alwaysCount && (
        <span className="font-mono-caps text-[10px] text-muted-foreground" data-follower-count>
          {count} {count === 1 ? "follower" : "followers"}
        </span>
      )}
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}