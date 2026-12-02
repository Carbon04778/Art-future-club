import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useDataRevision } from "@/lib/dataRevision";
import { KINDS, SAMPLES, categoryOf, render } from "@/lib/emails";

/**
 * Admin → Emails (Batch F): the switch, test mode, who receives admin emails,
 * a preview of every email, and a record of what was sent.
 */
const btn = "border border-border px-3 py-1.5 font-mono-caps text-[10px] text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:opacity-50";
const box = "w-full border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NAMES = {
  welcome: "Welcome", start_profile: "Start your profile (reminder)", finish_profile: "Finish your profile (reminder)",
  profile_submitted: "Profile received", profile_approved: "Profile approved", profile_changes: "Profile needs changes",
  switch_decided: "Account type decided", message: "New message", inquiry: "Artwork inquiry",
  ai_awaiting: "Event waiting for the gallery", ai_reminder: "Gallery reminder (3 days)", activity_digest: "Weekly activity",
  event_picks: "Events picked for you", open_calls: "Open calls", newsletter_welcome: "Newsletter welcome",
  admin_review: "Admin: profile to review", ai_owner_replied: "Admin: gallery replied", ai_no_reply: "Admin: gallery no reply (7 days)", ai_failed: "Admin: weekly check failed",
};
const when = (d) => (d ? new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const list = (s) => [...new Set(String(s).split(/[,\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean))];

export default function AdminEmailsPanel() {
  const [s, setS] = useState(null);
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState({ test: "", admins: "" });
  const [kind, setKind] = useState("welcome");
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [confirmOn, setConfirmOn] = useState(false);
  const rev = useDataRevision();

  const load = useCallback(async () => {
    try {
      const [set] = await base44.entities.EmailSettings.list("updated_date", 1);
      setS(set || null);
      if (set) setForm({ test: (set.test_recipients || []).join(", "), admins: (set.admin_emails || []).join(", ") });
      setRows(await base44.entities.EmailOutbox.list("-created_date", 200));
    } catch (e) { setErr(`Could not load emails: ${e?.message || e}`); }
  }, []);
  useEffect(() => { load(); }, [rev, load]);

  const save = async (patch, ok) => {
    setBusy("save"); setErr(""); setMsg("");
    try { await base44.entities.EmailSettings.update(s.id, { ...patch, updated_date: new Date().toISOString() }); await load(); setMsg(ok); }
    catch (e) { setErr(String(e?.message || e)); } finally { setBusy(""); setConfirmOn(false); }
  };
  const call = async (body, ok) => {
    setBusy(body.test ? "test" : "send"); setErr(""); setMsg("");
    try { const r = await base44.auth.emailAction(body); await load(); setMsg(typeof ok === "function" ? ok(r) : ok); }
    catch (e) { setErr(String(e?.message || e)); } finally { setBusy(""); }
  };

  const preview = useMemo(() => render(kind, SAMPLES[kind] || {}, { site: window.location.origin, name: "Julie", prefsUrl: "#", unsubUrl: "#" }), [kind]);
  const shown = rows.filter((r) => filter === "all" || r.status === filter);
  const counts = rows.reduce((m, r) => ((m[r.status] = (m[r.status] || 0) + 1), m), {});
  const badTest = list(form.test).filter((e) => !EMAIL.test(e)), badAdmins = list(form.admins).filter((e) => !EMAIL.test(e));

  if (!s) return <div className="py-10 text-center text-sm text-muted-foreground">{err || <Loader2 className="mx-auto h-5 w-5 animate-spin" />}</div>;
  return (
    <div className="border border-border bg-card p-4 sm:p-6" data-testid="admin-emails">
      <h3 className="font-heading text-2xl tracking-[-0.01em]">Emails</h3>
      <p className="mt-2 text-sm text-muted-foreground">Emails the site sends by itself. Every email has an unsubscribe link and email settings, and people get at most one non-urgent email a day.</p>
      {err && <p className="mt-4 text-sm text-destructive" role="alert">{err}</p>}
      {msg && <p className="mt-4 text-sm text-primary" role="status">{msg}</p>}

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <div className="space-y-4 text-sm">
          <div>
            <p>Sending: <b className={s.enabled ? "text-green-600" : "text-yellow-600"}>{s.enabled ? "on" : "off"}</b></p>
            {s.enabled ? <button type="button" className={`${btn} mt-2`} disabled={!!busy} onClick={() => save({ enabled: false }, "Sending is off. Nothing will be sent.")}>Turn off</button>
              : confirmOn ? <button type="button" className={`${btn} mt-2 border-primary text-primary`} disabled={!!busy} onClick={() => save({ enabled: true }, "Sending is on.")}>Confirm: start sending</button>
                : <button type="button" className={`${btn} mt-2`} disabled={!!busy} onClick={() => setConfirmOn(true)}>Turn on</button>}
          </div>
          <div>
            <p>Test mode: <b>{s.test_mode ? "on" : "off"}</b></p>
            <p className="text-muted-foreground">{s.test_mode ? "Every email goes to the test address below, not to members." : "Emails go to members."}</p>
            <button type="button" className={`${btn} mt-2`} disabled={!!busy} onClick={() => save({ test_mode: !s.test_mode }, s.test_mode ? "Test mode off: emails now go to members." : "Test mode on.")}>{s.test_mode ? "End test mode" : "Turn test mode on"}</button>
          </div>
          <div>
            <p>Reminders to accounts that never set up a profile: <b>{s.profile_reminders ? "on" : "off"}</b></p>
            <p className="text-muted-foreground">Every 15 days, at most 3 times. "Finish your profile" reminders always run.</p>
            <button type="button" className={`${btn} mt-2`} disabled={!!busy} onClick={() => save({ profile_reminders: !s.profile_reminders }, "Saved.")}>{s.profile_reminders ? "Turn off" : "Turn on"}</button>
          </div>
        </div>
        <div className="space-y-4 text-sm">
          <label className="block">Test address(es)
            <input className={`${box} mt-1`} value={form.test} onChange={(e) => setForm({ ...form, test: e.target.value })} placeholder="you@example.com" />
          </label>
          <label className="block">Admin emails (profiles to review, gallery replies, weekly AI report)
            <input className={`${box} mt-1`} value={form.admins} onChange={(e) => setForm({ ...form, admins: e.target.value })} placeholder="julie@artfutureclub.com" />
          </label>
          {(badTest.length > 0 || badAdmins.length > 0) && <p className="text-destructive">Not an email: {[...badTest, ...badAdmins].join(", ")}</p>}
          <button type="button" className={btn} disabled={!!busy || badTest.length > 0 || badAdmins.length > 0} onClick={() => save({ test_recipients: list(form.test), admin_emails: list(form.admins) }, "Addresses saved.")}>Save addresses</button>
        </div>
      </div>

      <div className="mt-8">
        <p className="font-mono-caps text-[11px] text-muted-foreground">Preview</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select aria-label="Email to preview" className={`${box} max-w-sm`} value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.map((k) => <option key={k} value={k}>{NAMES[k] || k}</option>)}
          </select>
          <button type="button" className={`${btn} inline-flex items-center gap-1`} disabled={!!busy} onClick={() => call({ test: kind }, "Test sent to the test address.")}>
            {busy === "test" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />} Send this as a test
          </button>
          <span className="text-xs text-muted-foreground">Kind: {categoryOf(kind)}</span>
        </div>
        <p className="mt-3 text-sm">Subject: <b>{preview.subject}</b></p>
        <iframe title="Email preview" srcDoc={preview.html} sandbox="" className="mt-2 h-[560px] w-full max-w-[620px] border border-border bg-white" />
      </div>

      <div className="mt-8">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-mono-caps text-[11px] text-muted-foreground">Recent emails</p>
          {["all", "queued", "sent", "skipped", "failed"].map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} className={`${btn} ${filter === f ? "border-primary text-primary" : ""}`} onClick={() => setFilter(f)}>{f}{f !== "all" ? ` (${counts[f] || 0})` : ""}</button>
          ))}
          <button type="button" className={btn} disabled={!!busy} onClick={() => call({ send: true }, (r) => (r.off ? `Not sent: ${r.reason}.` : `Sent ${r.sent}, skipped ${r.skipped}, failed ${r.failed}.`))}>Send what's due now</button>
        </div>
        {shown.length === 0 ? <p className="py-6 text-sm text-muted-foreground">Nothing here.</p> : (
          <ul className="mt-3 divide-y divide-border border-y border-border text-sm">
            {shown.map((r) => (
              <li key={r.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="min-w-0">{NAMES[r.kind] || r.kind} <span className="text-muted-foreground [overflow-wrap:anywhere]">· {r.sent_to || r.to_email || (r.to_admins ? "admins" : "member")}</span></span>
                <span className="text-xs text-muted-foreground">{r.status}{r.reason ? ` (${r.reason})` : ""} · {when(r.sent_at || r.send_after)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
