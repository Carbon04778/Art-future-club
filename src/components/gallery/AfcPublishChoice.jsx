import React, { useState } from "react";
import { Loader2 } from "lucide-react";
import { base44 } from "@/api/base44Client";

/**
 * L3 (Julie, 12/2026): "when they claim their account they can allow us to
 * post the exhibitions for them but they still have the option to do it
 * themselves as well".
 *
 * Shown to a listing's OWNER on their own page. `afc_may_publish`:
 *   null  -> not asked yet: the question, with both answers.
 *   true  -> AFC publishes the shows it finds on their website directly.
 *   false -> each one waits for their approval (the old behaviour).
 * Either way they can still post their own (Post Exhibition).
 *
 * Saves ONLY this one column, so it cannot disturb the rest of the profile.
 * Before migration 044 the column is absent from the row and nothing renders.
 */
export default function AfcPublishChoice({ profile, onUpdated }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [changing, setChanging] = useState(false);
  if (!profile || !("afc_may_publish" in profile)) return null;

  const value = profile.afc_may_publish;
  const choose = async (allow) => {
    setBusy(true); setError("");
    try {
      const row = await base44.entities.CollectorProfile.update(profile.id, { afc_may_publish: allow });
      onUpdated?.({ ...profile, ...(row || {}), afc_may_publish: allow });
      setChanging(false);
    } catch (e) {
      setError(String(e?.message || e) || "Could not save. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const btn = "border px-4 py-2 font-mono-caps text-[10px] transition-colors disabled:opacity-50";
  const asking = value === null || value === undefined || changing;

  return (
    <section className="mt-8 border border-primary/60 p-5" data-testid="afc-publish-choice">
      <h2 className="font-heading text-xl">Exhibitions from your website</h2>
      {asking ? (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            Art Future Club checks your website each week for new exhibitions and prepares them for this page.
            May we publish them for you? You can still post your own at any time, and change this whenever you like.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button type="button" disabled={busy} onClick={() => choose(true)} className={`${btn} border-primary text-primary hover:bg-primary hover:text-background`} data-choice="allow">
              Yes, Art Future Club may publish them
            </button>
            <button type="button" disabled={busy} onClick={() => choose(false)} className={`${btn} border-border hover:border-primary hover:text-primary`} data-choice="approve-each">
              No, I will approve each one
            </button>
            {changing && <button type="button" onClick={() => setChanging(false)} className="font-mono-caps text-[10px] text-muted-foreground hover:text-foreground">Cancel</button>}
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          </div>
        </>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <p data-choice-now={value ? "allow" : "approve-each"}>
            {value
              ? "Art Future Club publishes the exhibitions it finds on your website. You can still post your own."
              : "You approve each exhibition Art Future Club finds on your website before it is published."}
          </p>
          <button type="button" onClick={() => setChanging(true)} className="font-mono-caps text-[10px] text-primary hover:underline">Change</button>
        </div>
      )}
      {error && <p className="mt-3 text-sm text-destructive" role="alert">{error}</p>}
    </section>
  );
}
