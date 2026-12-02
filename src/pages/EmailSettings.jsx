import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Check, Loader2 } from "lucide-react";
import SlimFooter from "@/components/SlimFooter";

/**
 * Email settings, opened from the link in every email (Batch F). No sign-in:
 * the link itself identifies the person, and only their own choices.
 */
export default function EmailSettings() {
  const [sp] = useSearchParams();
  const t = sp.get("t") || "";
  const [p, setP] = useState(null);
  const [state, setState] = useState("loading"); // loading | ready | saving | saved | error | invalid
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!t) { setState("invalid"); return; }
    fetch(`/api/email-preferences?t=${encodeURIComponent(t)}`)
      .then(async (r) => { const b = await r.json().catch(() => ({})); if (!r.ok) throw new Error(b.error || "This link is not valid."); return b; })
      .then(async (b) => {
        // "Unsubscribe" in an email: done straight away, with a way back.
        if (sp.get("unsubscribe") && !b.unsub_all) b = await save({ ...b, unsub_all: true }, true);
        setP(b); setState("ready");
      })
      .catch((e) => { setMsg(e.message); setState("invalid"); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t]);

  async function save(next, quiet = false) {
    if (!quiet) setState("saving");
    const r = await fetch("/api/email-preferences", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ t, unsub_all: next.unsub_all, off: next.off, opted_in: next.opted_in }) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(b.error || "Could not save. Please try again."); setState("error"); return next; }
    setP(b);
    if (!quiet) { setState("saved"); setMsg(b.unsub_all ? "You're unsubscribed from all emails." : "Your choices are saved."); }
    return b;
  }

  const toggle = (cat, on) => {
    const optIn = p.categories[cat].optIn;
    const next = optIn
      ? { ...p, opted_in: on ? [...p.opted_in, cat] : p.opted_in.filter((c) => c !== cat) }
      : { ...p, off: on ? p.off.filter((c) => c !== cat) : [...p.off, cat] };
    setP(next);
  };
  const isOn = (cat) => (p.categories[cat].optIn ? p.opted_in.includes(cat) : !p.off.includes(cat));

  return (
    <>
      <div className="mx-auto max-w-xl px-6 py-16 md:px-10">
        <p className="font-mono-caps text-[11px] text-muted-foreground">Art Future Club</p>
        <h1 className="mt-3 font-heading text-4xl font-medium tracking-[-0.02em]">Email settings</h1>
        {state === "loading" && <Loader2 className="mt-10 h-5 w-5 animate-spin text-muted-foreground" />}
        {state === "invalid" && <p className="mt-8 text-muted-foreground">{msg || "This link is not valid."} Please use the link from your most recent email.</p>}
        {p && state !== "invalid" && (
          <div className="mt-8" data-testid="email-settings">
            <p className="text-sm text-muted-foreground">For {p.email}</p>
            {p.unsub_all ? (
              <div className="mt-6 border border-border p-5">
                <p className="font-heading text-xl">You're unsubscribed from all emails.</p>
                <button type="button" onClick={() => save({ ...p, unsub_all: false })} className="mt-4 border border-primary px-5 py-2 font-mono-caps text-[11px] text-primary">Subscribe again</button>
              </div>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); save(p); }} className="mt-6 space-y-3">
                {Object.entries(p.categories).map(([cat, c]) => (
                  <label key={cat} className="flex cursor-pointer items-start gap-3 border border-border p-4">
                    <input type="checkbox" checked={isOn(cat)} onChange={(e) => toggle(cat, e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-primary" />
                    <span><span className="block">{c.label}</span><span className="block text-sm text-muted-foreground">{c.note}{c.optIn ? " (only if you choose it)" : ""}</span></span>
                  </label>
                ))}
                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <button type="submit" disabled={state === "saving"} className="flex items-center gap-2 bg-primary px-6 py-3 font-mono-caps text-[11px] text-primary-foreground disabled:opacity-50">
                    {state === "saving" && <Loader2 className="h-3 w-3 animate-spin" />} Save my choices
                  </button>
                  <button type="button" onClick={() => save({ ...p, unsub_all: true })} className="font-mono-caps text-[11px] text-muted-foreground underline">Unsubscribe from everything</button>
                </div>
              </form>
            )}
            {(state === "saved" || state === "error") && (
              <p className={`mt-4 flex items-center gap-2 text-sm ${state === "error" ? "text-destructive" : "text-primary"}`} role="status">{state === "saved" && <Check className="h-4 w-4" />}{msg}</p>
            )}
          </div>
        )}
      </div>
      <SlimFooter />
    </>
  );
}
