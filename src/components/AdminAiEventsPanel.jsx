import React, { useCallback, useEffect, useMemo, useState } from "react";
import ZonePicker from "@/components/ZonePicker";
import { AlertTriangle, ExternalLink, Loader2, Play } from "lucide-react";
import { base44 } from "@/api/base44Client";
import FocalPointPicker from "@/components/FocalPointPicker";
import ThumbImage from "@/components/ThumbImage";
import { useDataRevision } from "@/lib/dataRevision";
import { loadAll } from "@/lib/loadAll";
import { CHAPTER_OPTIONS } from "@/lib/chaptersData";
import { hoursFor } from "@/lib/openingHours";
import { placePublishedDraft } from "@/lib/eventPlace";
import { CHAPTER_ZONES, EVENT_TYPES, bookingFor, dateRange, daysWaiting, draftLastDay, draftSection, isSocial, listingFits, oneLocation, siteKey } from "@/lib/aiEvents";

/**
 * Admin → AI Events (C8): review what the weekly check found, choose which
 * websites it reads, and see each week's report. Every approval goes through
 * a database function (034), so nothing here can publish by itself.
 */
const SECTIONS = [
  ["ready", "Ready to review"], ["checking", "Needs checking"], ["duplicates", "Possible duplicates"],
  ["organiser", "Awaiting organiser"], ["websites", "Websites"], ["history", "History"], ["settings", "Settings"],
];
const btn = "border border-border px-3 py-1.5 font-mono-caps text-[10px] text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:opacity-50";
const box = "w-full border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary";
const STATUS = { ok: "Read", unchanged: "No change", shared: "Shared website", robots: "Not allowed by the site", blocked: "Blocked", empty: "Needs a browser", error: "Problem" };
const STATE = { checked: "Checked (trial)", published: "Published", rejected: "Rejected", declined: "Organiser declined" };
const when = (d) => (d ? new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "never");

export default function AdminAiEventsPanel() {
  const [drafts, setDrafts] = useState([]);
  const [sources, setSources] = useState([]);
  const [runs, setRuns] = useState([]);
  const [settings, setSettings] = useState(null);
  const [section, setSection] = useState("ready");
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [progress, setProgress] = useState(null);
  const rev = useDataRevision();

  const load = useCallback(async () => {
    try {
      const all = (e, sort) => (e.page ? loadAll(e, { sort }) : e.list(sort, 1000));
      const [d, s, r, set] = await Promise.all([
        all(base44.entities.AiEventDraft, "-created_date"), all(base44.entities.AiEventSource, "name"),
        base44.entities.AiEventRun.list("-started_at", 20), base44.entities.AiEventSettings.list("updated_date", 1),
      ]);
      setDrafts(d); setSources(s); setRuns(r); setSettings(set[0] || null); setError("");
    } catch (e) { setError(`Could not load AI events: ${e?.message || e}`); } finally { setLoading(false); }
  }, []);
  // Held while editing, so returning to the window never wipes typed text.
  useEffect(() => { if (!editing) load(); }, [rev, editing, load]);

  const counts = useMemo(() => drafts.reduce((m, d) => { const k = draftSection(d); m[k] = (m[k] || 0) + 1; return m; }, {}), [drafts]);
  const say = (m) => { setDone(m); setError(""); };

  const act = async (d, action, patch = {}, note = null) => {
    setBusy(d.id); setError(""); setDone("");
    try {
      const state = await base44.auth.reviewAiEvent({ draftId: d.id, action, patch, note });
      // J1: an event away from its gallery is placed from its own address.
      if (state === "published") await placePublishedDraft(d.id);
      setEditing(null);
      await load();
      say(action === "save" ? "Saved." : state === "published" ? `“${d.title}” is now live.` : state === "awaiting_organiser" ? "Approved. Waiting for the organiser." : state === "checked" ? "Marked as checked. Nothing was published (trial)." : state === "rejected" ? "Rejected. It will not be suggested again unless its dates change." : "Done.");
      return true;
    } catch (e) { setError(String(e?.message || e)); return false; } finally { setBusy(null); }
  };

  const run = async () => {
    setError(""); setDone(""); setProgress({ checked: 0, total: sources.filter((s) => s.active).length });
    try {
      let last = -1, stuck = 0;
      for (;;) {
        const p = await base44.auth.runAiEventCheck();
        setProgress(p);
        if (p.done) break;
        // Another check (the schedule) is working on it: wait for it.
        if (p.busy) await new Promise((r) => setTimeout(r, 6000));
        stuck = p.checked === last && !p.busy ? stuck + 1 : 0;
        last = p.checked;
        if (stuck > 5) throw new Error("The check is not moving. Press Run now to continue.");
      }
      await load();
      say("The check is finished.");
    } catch (e) { setError(String(e?.message || e)); } finally { setProgress(null); }
  };

  if (loading) return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;

  // Soonest-ending first, so nothing runs out while waiting; undated last.
  const rows = drafts.filter((d) => draftSection(d) === section)
    .sort((a, b) => (section === "history" ? 0 : (draftLastDay(a) || "9999").localeCompare(draftLastDay(b) || "9999")));
  const lastRun = runs[0];
  return (
    <div className="border border-border bg-card p-4 sm:p-6" data-testid="ai-events">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="font-heading text-2xl tracking-[-0.01em]">AI Events</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            The AI reads gallery websites and prepares drafts. Nothing is public until it is approved.
            {" "}Last check: {when(lastRun?.started_at)}. Weekly schedule: {settings?.schedule_on ? "on (Monday morning, Hong Kong)" : "off"}.
          </p>
        </div>
        <button type="button" onClick={run} disabled={!!progress || !sources.some((s) => s.active)} className={`${btn} inline-flex items-center gap-2 border-primary text-primary`}>
          {progress ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
          {progress ? `Checking ${progress.checked ?? 0} of ${progress.total ?? "…"}` : "Run now"}
        </button>
      </div>

      {settings?.trial_mode !== false && (
        <p className="mt-4 border border-yellow-600/50 bg-yellow-500/10 p-3 text-sm text-yellow-600">Trial: nothing here is public. Approve only marks a draft as checked.</p>
      )}
      {error && <p className="mt-4 text-sm text-destructive" role="alert">{error}</p>}
      {done && <p className="mt-4 text-sm text-primary" role="status">{done}</p>}

      <div className="mt-5 flex flex-wrap gap-2">
        {SECTIONS.map(([k, label]) => (
          <button key={k} type="button" onClick={() => { setSection(k); setEditing(null); }} aria-pressed={section === k} className={`${btn} ${section === k ? "border-primary text-primary" : ""}`}>
            {label}{!["websites", "history", "settings"].includes(k) ? ` (${counts[k] || 0})` : ""}
          </button>
        ))}
      </div>

      {section === "websites" ? <Websites sources={sources} reload={load} say={say} setError={setError} hold={setEditing} />
        : section === "settings" ? settings ? <Settings key={settings.updated_date} settings={settings} reload={load} say={say} setError={setError} /> : <p className="py-8 text-sm text-muted-foreground">Settings are not set up yet.</p>
        : (
          <>
            {section === "history" && <Runs runs={runs} />}
            {rows.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">{section === "history" ? "No decisions yet." : "Nothing here."}</p> : (
              <ul className="mt-5 divide-y divide-border border-t border-border">
                {rows.map((d) => (
                  <DraftRow key={d.id} d={d} from={sources.find((s) => s.id === d.source_id)} busy={busy === d.id} editing={editing === d.id} setEditing={setEditing} act={act} dup={d.duplicate_of} trial={settings?.trial_mode !== false} />
                ))}
              </ul>
            )}
          </>
        )}
    </div>
  );
}

function DraftRow({ d, from, busy, editing, setEditing, act, dup, trial }) {
  const [other, setOther] = useState(null);
  useEffect(() => {
    let alive = true;
    const id = dup || d.update_of;
    setOther(null);
    if (id) base44.entities.Event.get(id).then((e) => alive && setOther(e)).catch(() => {});
    return () => { alive = false; };
  }, [dup, d.update_of]);
  /*
   * L3: may AFC publish for this gallery? Read only for drafts waiting on a
   * gallery. Before migration 044 the column does not exist, the read fails,
   * and the row simply shows no Publish now button — nothing else changes.
   */
  const [allows, setAllows] = useState(null);
  useEffect(() => {
    let alive = true;
    setAllows(null);
    if (d.state === "awaiting_organiser" && d.listing_id) {
      base44.entities.CollectorProfile.filter({ id: d.listing_id }, null, 1, "id,afc_may_publish")
        .then((r) => alive && setAllows(r[0]?.afc_may_publish === true))
        .catch(() => {});
    }
    return () => { alive = false; };
  }, [d.state, d.listing_id]);
  const open = ["new", "changes"].includes(d.state);
  const late = d.state === "awaiting_organiser" && daysWaiting(d) >= 7;
  return (
    <li className="py-5">
      {d.photo_url && <div className="mb-3 h-24 w-40 overflow-hidden bg-muted" data-draft-photo><ThumbImage src={d.photo_url} alt="" width={320} className="h-full w-full" style={{ objectPosition: `${d.photo_focal_x ?? 50}% ${d.photo_focal_y ?? 50}%` }} /></div>}
      <p className="break-words font-heading text-xl">{d.title}</p>
      <p className="mt-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">
        {dateRange(d)}{d.start_time ? ` · ${String(d.start_time).slice(0, 5)}` : ""} · {[d.venue, d.address, d.chapter].filter(Boolean).join(", ") || "location missing"} · {d.event_type}
        {STATE[d.state] ? ` · ${STATE[d.state]}` : ["new", "changes"].includes(d.state) && draftSection(d) === "history" ? " · Ended before it was reviewed" : ""}
        {late ? " · No reply from the organiser" : d.state === "awaiting_organiser" ? ` · waiting ${daysWaiting(d)} day${daysWaiting(d) === 1 ? "" : "s"}` : ""}
        {d.state === "awaiting_organiser" && draftSection(d) === "history" ? " · Ended before the gallery answered" : ""}
      </p>
      {d.state === "awaiting_organiser" && allows === false && draftSection(d) !== "history" && (
        <p className="mt-1 text-xs text-muted-foreground" data-gallery-approves>
          This gallery approves its own events. If they tell you Art Future Club may publish for them, tick that on their listing (Edit Listings) and this becomes one click.
        </p>
      )}
      {from && <p className="mt-1 font-mono-caps text-[10px] text-muted-foreground">Found on: {from.name}</p>}
      {d.note && <p className="mt-2 text-sm text-yellow-600">Note: {d.note}</p>}
      {d.update_of && open && <p className="mt-2 text-sm text-yellow-600">Approving will update the existing event{other ? ` “${other.title}”` : ""}.</p>}
      {open && (d.flags || []).length > 0 && (
        <ul className="mt-2 space-y-1">
          {d.flags.map((f, i) => (
            <li key={i} className={`flex items-start gap-2 text-sm ${f.soft ? "text-muted-foreground" : "text-yellow-600"}`}>{!f.soft && <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}<span>{String(f.field || "").replace(/_/g, " ")}: {f.message}</span></li>
          ))}
        </ul>
      )}
      {dup && (
        <div className="mt-3 border border-yellow-600/50 p-3 text-sm">
          <p className="text-yellow-600">May already be on the site{other ? ":" : "."}</p>
          {other && <p className="mt-1">{other.title} · {new Date(other.start_date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} · {other.venue}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={btn} disabled={busy} onClick={() => act(d, "keep_both")}>Keep both</button>
            <button type="button" className={btn} disabled={busy} onClick={() => act(d, "update_existing")}>Update existing</button>
            <button type="button" className={btn} disabled={busy} onClick={() => act(d, "reject", {}, "Duplicate")}>Skip</button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground"><b>Skip</b>: it is the same event (it will not come back). <b>Update existing</b>: same event, use these new details. <b>Keep both</b>: only if it is a different event.</p>
        </div>
      )}
      {d.evidence?.date_text && <p className="mt-2 text-xs text-muted-foreground">On the page: “{d.evidence.date_text}”</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <a href={d.source_url} target="_blank" rel="noreferrer" className={`${btn} inline-flex items-center gap-1`}><ExternalLink className="h-3 w-3" /> View source</a>
        {(open || d.state === "awaiting_organiser") && <button type="button" className={btn} disabled={busy} onClick={() => setEditing(editing ? null : d.id)}>{editing ? "Close" : "Edit"}</button>}
        {open && !dup && <button type="button" className={`${btn} border-primary text-primary`} disabled={busy || editing} onClick={() => act(d, "approve")}>{trial ? "Approve (trial)" : "Approve"}</button>}
        {d.state === "awaiting_organiser" && allows === true && (
          <button type="button" className={`${btn} border-primary text-primary`} disabled={busy || editing} onClick={() => act(d, "publish_allowed")} data-publish-allowed>
            Publish now (the gallery allows it)
          </button>
        )}
        {(open || d.state === "awaiting_organiser") && <button type="button" className={btn} disabled={busy} onClick={() => act(d, "reject")}>Reject</button>}
        {["rejected", "declined", "checked"].includes(d.state) && <button type="button" className={btn} disabled={busy} onClick={() => act(d, "restore")}>Review again</button>}
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
      </div>
      {editing && <EditDraft d={d} busy={busy} save={(p) => act(d, "save", p)} />}
    </li>
  );
}

function EditDraft({ d, busy, save }) {
  // H4: an empty booking link starts as the page the show was found on.
  const [f, setF] = useState(() => ({ ...Object.fromEntries(["title", "description", "event_type", "start_date", "end_date", "start_time", "end_time", "timezone", "venue", "address", "chapter", "organiser", "booking_url"].map((k) => [k, /_time$/.test(k) ? String(d[k] || "").slice(0, 5) : d[k] || ""])), booking_url: bookingFor(d, !!d.update_of) || "" }));
  // H3: drafts saved before this change have no address. Start from the
  // linked gallery's own address when the show is in that gallery's city.
  const [addressNote, setAddressNote] = useState(() => ((d.flags || []).some((x) => x.field === "address" && x.soft) ? "From the gallery's listing. Change it if the show is somewhere else." : ""));
  // H2: the same for times, from the gallery's opening hours.
  const [timeNote, setTimeNote] = useState(() => (d.flags || []).find((x) => x.field === "start_time" && x.soft)?.message || "");
  useEffect(() => {
    const noAddress = !String(d.address || "").trim(), noTime = !d.start_time;
    if ((!noAddress && !noTime) || !d.listing_id) return undefined;
    let gone = false;
    base44.entities.CollectorProfile.filter({ id: d.listing_id }, null, 1, "id,address,based_in,opening_hours,website")
      .then(async (rows) => {
        const l = rows?.[0];
        if (gone || !l || (d.chapter && !listingFits(l.based_in, d.chapter))) return;
        if (noAddress && String(l.address || "").trim()) {
          // J1: never a gallery's address when it has more than one location.
          const same = l.website ? await base44.entities.CollectorProfile.filter({ website: l.website }, null, 50, "id,based_in").catch(() => null) : [];
          if (gone) return;
          if (same && oneLocation(l, same, d.chapter)) {
            setF((x) => (String(x.address || "").trim() ? x : { ...x, address: String(l.address).trim().slice(0, 300) }));
            setAddressNote("From the gallery's listing. Change it if the show is somewhere else.");
          } else if (same) {
            setAddressNote("This gallery has more than one location, so its address was not filled in. Add the event's own address.");
          }
        }
        const h = noTime && d.start_date ? hoursFor(l.opening_hours, d.start_date) : null;
        if (h) {
          setF((x) => (x.start_time || x.end_time ? x : { ...x, start_time: h.start, end_time: h.end }));
          const hrs = String(l.opening_hours).replace(/\s+/g, " ").slice(0, 120);
          setTimeNote(`${h.sameDay ? "From the gallery's opening hours" : "The gallery's usual hours (it does not list the opening day)"}: "${hrs}". Change them if the event has its own.${d.timezone ? "" : " Set the time zone too."}`);
        }
      })
      .catch(() => {});
    return () => { gone = true; };
  }, [d.id, d.address, d.start_time, d.start_date, d.timezone, d.listing_id, d.chapter]);
  // D6: the event's photo, chosen here and published with it.
  const [photo, setPhoto] = useState({ url: d.photo_url || "", x: d.photo_focal_x ?? 50, y: d.photo_focal_y ?? 50 });
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : ""), [file]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const submit = async (e) => {
    e.preventDefault();
    if (uploading) return;
    setPhotoError("");
    let url = photo.url;
    if (file) {
      setUploading(true);
      try { url = (await base44.integrations.Core.UploadFile({ file })).file_url; }
      catch (x) { setPhotoError(`The photo could not be uploaded, so nothing was saved: ${x?.message || x}`); setUploading(false); return; }
      // Kept, so saving again after an error does not upload it twice.
      setPhoto((o) => ({ ...o, url })); setFile(null);
      setUploading(false);
    }
    // Only when there is something to say about a photo.
    const touched = url !== (d.photo_url || "") || (url && (photo.x !== (d.photo_focal_x ?? 50) || photo.y !== (d.photo_focal_y ?? 50)));
    save({ ...f, ...(touched ? { photo_url: url, photo_focal_x: photo.x, photo_focal_y: photo.y } : {}) });
  };
  const set = (k, v) => setF((x) => ({ ...x, [k]: v, ...(k === "chapter" && CHAPTER_ZONES[v] ? { timezone: CHAPTER_ZONES[v] } : {}) }));
  const label = (k, text, child) => <label key={k} className="block font-mono-caps text-[10px] text-muted-foreground">{text}<div className="mt-1">{child}</div></label>;
  const input = (k, text, type = "text") => label(k, text, <input type={type} className={box} value={f[k]} onChange={(e) => set(k, e.target.value)} />);
  return (
    <form className="mt-4 grid gap-3 border border-border p-4 md:grid-cols-2" onSubmit={submit}>
      {input("title", "Title")}
      {label("event_type", "Type", <select className={box} value={f.event_type} onChange={(e) => set("event_type", e.target.value)}>{EVENT_TYPES.map((t) => <option key={t}>{t}</option>)}</select>)}
      {input("start_date", "Starts", "date")}{input("end_date", "Ends", "date")}
      {input("start_time", "Start time (leave empty if not known)", "time")}{input("end_time", "End time", "time")}
      {timeNote && <p className="-mt-1 text-xs text-muted-foreground md:col-span-2" data-time-note>{timeNote}</p>}
      {label("chapter", "Chapter", <select className={box} value={f.chapter} onChange={(e) => set("chapter", e.target.value)}><option value="">Choose…</option>{CHAPTER_OPTIONS.map((c) => <option key={c}>{c}</option>)}</select>)}
      <div className="block font-mono-caps text-[10px] text-muted-foreground">Time zone<div className="mt-1 font-sans normal-case">{<ZonePicker value={f.timezone} onChange={(z) => set("timezone", z)} className={box} />}</div></div>
      {input("venue", "Venue")}<div>{input("address", "Address")}{addressNote && <p className="mt-1 text-xs text-muted-foreground" data-address-note>{addressNote}</p>}</div>{input("organiser", "Organiser")}{input("booking_url", "Booking link", "url")}
      <div className="md:col-span-2">{label("description", "Description", <textarea rows={4} className={box} value={f.description} onChange={(e) => set("description", e.target.value)} />)}</div>
      <div className="md:col-span-2" data-photo-field>
        {label("photo", "Photo (shown on the event page)", <input type="file" accept="image/*" aria-label="Photo" className={`${box} file:mr-3 file:border-0 file:bg-muted file:px-2 file:py-1 file:font-mono-caps file:text-[10px]`} onChange={(e) => { const x = e.target.files?.[0]; if (x) { setFile(x); setPhoto((o) => ({ ...o, x: 50, y: 50 })); } }} />)}
        <p className="mt-1 text-xs text-muted-foreground">Please use a photo the club is allowed to publish.</p>
        {(preview || photo.url) && (
          <>
            <div className="max-w-lg"><FocalPointPicker src={preview || photo.url} aspect={16 / 9} x={photo.x} y={photo.y} onChange={(x, y) => setPhoto((o) => ({ ...o, x, y }))} /></div>
            <button type="button" className={`${btn} mt-2`} onClick={() => { setFile(null); setPhoto({ url: "", x: 50, y: 50 }); }}>Remove photo</button>
          </>
        )}
        {photoError && <p className="mt-2 text-sm text-destructive" role="alert">{photoError}</p>}
      </div>
      <p className="text-xs text-muted-foreground md:col-span-2 [overflow-wrap:anywhere]">Source (kept): {d.source_url}</p>
      <div><button type="submit" disabled={busy || uploading} className={`${btn} border-primary text-primary`}>{uploading ? "Uploading photo…" : "Save changes"}</button></div>
    </form>
  );
}

/** Add every listing with a website in one city, after showing how many. */
function AddMany({ sources, reload, say, setError, hold }) {
  const [chapter, setChapter] = useState("");
  const [list, setList] = useState(null);
  const [progress, setProgress] = useState(null);
  const find = async () => {
    setError(""); setList(null);
    try {
      const rows = await loadAll(base44.entities.CollectorProfile, { where: { status: "approved" }, sort: "display_name", columns: "id,display_name,based_in,website,type" });
      const haveId = new Set(sources.map((s) => s.listing_id)), haveSite = new Set(sources.map((s) => siteKey(s.url)));
      const seen = new Set();
      setList(rows.filter((r) => {
        const k = siteKey(r.website);
        if (!/^https?:\/\//i.test(r.website || "") || !k || isSocial(r.website) || haveId.has(r.id) || haveSite.has(k) || seen.has(k)) return false;
        if (["Collector", "Curator", "Advisor", "Art Store", "Framer", "Printer"].includes(r.type)) return false;
        if (!listingFits(r.based_in, chapter)) return false;
        seen.add(k);
        return true;
      }));
    } catch (e) { setError(String(e?.message || e)); }
  };
  const add = async () => {
    setError(""); hold("adding");
    let n = 0, failed = 0;
    const todo = [...list];
    setProgress({ n, total: list.length });
    const worker = async () => {
      for (let r = todo.shift(); r; r = todo.shift()) {
        try { await base44.entities.AiEventSource.create({ listing_id: r.id, name: r.display_name, url: r.website.trim(), city: r.based_in || null }); n++; } catch { failed++; }
        setProgress({ n, total: list.length });
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    setProgress(null); setList(null); hold(null);
    await reload();
    say(`${n} websites added.${failed ? ` ${failed} could not be added.` : ""}`);
  };
  return (
    <div className="border border-border p-4" data-testid="add-many">
      <p className="text-sm">Add many at once</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <select aria-label="City" className={`${box} max-w-xs`} value={chapter} onChange={(e) => { setChapter(e.target.value); setList(null); }}>
          <option value="">Choose a city…</option>
          {CHAPTER_OPTIONS.filter((c) => c !== "Other").map((c) => <option key={c}>{c}</option>)}
        </select>
        <button type="button" className={btn} disabled={!chapter || !!progress} onClick={find}>Find websites</button>
        {list && !progress && (list.length
          ? <button type="button" className={`${btn} border-primary text-primary`} onClick={add}>Add {list.length} websites</button>
          : <span className="text-sm text-muted-foreground">None left to add in {chapter}.</span>)}
        {progress && <span className="text-sm text-muted-foreground" role="status">Adding {progress.n} of {progress.total}…</span>}
      </div>
      {list?.length > 0 && !progress && <p className="mt-2 max-h-32 overflow-y-auto text-xs text-muted-foreground">{list.map((r) => r.display_name).join(" · ")}</p>}
    </div>
  );
}

function Websites({ sources, reload, say, setError, hold }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState([]);
  const [manual, setManual] = useState({ name: "", url: "", city: "" });
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const guard = async (fn, msg) => { setBusy(true); setError(""); try { await fn(); await reload(); say(msg); } catch (e) { setError(/duplicate key/i.test(e?.message) ? "That listing is already on the list." : String(e?.message || e)); } finally { setBusy(false); } };
  const search = async (e) => {
    e.preventDefault();
    if (!q.trim()) return;
    setBusy(true); setError("");
    try {
      const { rows } = await base44.entities.CollectorProfile.page({ where: { status: "approved" }, search: { q: q.trim(), columns: ["display_name", "based_in"] }, columns: "id,display_name,based_in,website", limit: 25 });
      const have = new Set(sources.map((s) => s.listing_id));
      setFound(rows.filter((r) => /^https?:\/\//i.test(r.website || "") && !have.has(r.id)));
      if (!rows.length) say("No listing matches.");
    } catch (x) { setError(String(x?.message || x)); } finally { setBusy(false); }
  };
  return (
    <div className="mt-6 space-y-6">
      <AddMany sources={sources} reload={reload} say={say} setError={setError} hold={hold} />
      <form onSubmit={search} className="flex flex-wrap gap-2">
        <input className={`${box} max-w-sm`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a listing by name or city" aria-label="Find a listing" />
        <button type="submit" disabled={busy} className={btn}>Search listings</button>
      </form>
      {found.length > 0 && (
        <ul className="divide-y divide-border border border-border">
          {found.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <span className="min-w-0 break-words">{r.display_name} <span className="text-muted-foreground">· {r.based_in} · {r.website}</span></span>
              <button type="button" disabled={busy} className={btn} onClick={() => guard(async () => { await base44.entities.AiEventSource.create({ listing_id: r.id, name: r.display_name, url: r.website.trim(), city: r.based_in || null }); setFound((f) => f.filter((x) => x.id !== r.id)); }, `${r.display_name} added.`)}>Add</button>
            </li>
          ))}
        </ul>
      )}
      <form className="grid gap-2 md:grid-cols-4" onSubmit={(e) => { e.preventDefault(); guard(async () => { await base44.entities.AiEventSource.create({ name: manual.name.trim(), url: manual.url.trim(), city: manual.city.trim() || null }); setManual({ name: "", url: "", city: "" }); }, "Website added."); }}>
        <input required className={box} value={manual.name} onChange={(e) => setManual({ ...manual, name: e.target.value })} placeholder="Or add another: name" aria-label="Name" />
        <input required type="url" pattern="https?://.+" className={box} value={manual.url} onChange={(e) => setManual({ ...manual, url: e.target.value })} placeholder="https://…" aria-label="Website" />
        <input className={box} value={manual.city} onChange={(e) => setManual({ ...manual, city: e.target.value })} placeholder="City (if only one)" aria-label="City" />
        <button type="submit" disabled={busy} className={btn}>Add website</button>
      </form>
      <p className="text-sm text-muted-foreground">{sources.filter((s) => s.active).length} of {sources.length} websites active.</p>
      <ul className="divide-y divide-border border-t border-border">
        {sources.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div className="min-w-0">
              <p className={s.active ? "" : "text-muted-foreground line-through"}>{s.name}</p>
              <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{s.url} · {s.city || "no city"} · last check {when(s.last_checked)}{s.last_status ? ` · ${STATUS[s.last_status] || s.last_status}` : ""}{s.last_detail ? ` (${s.last_detail})` : ""}</p>
            </div>
            <div className="flex gap-2">
              {/* Forgetting the last reading makes a resumed site be read again. */}
              <button type="button" disabled={busy} className={btn} onClick={() => guard(() => base44.entities.AiEventSource.update(s.id, { active: !s.active, last_hash: null }), s.active ? "Paused." : "Active again.")}>{s.active ? "Pause" : "Resume"}</button>
              {confirm === s.id
                ? <button type="button" disabled={busy} className={`${btn} border-destructive text-destructive`} onClick={() => guard(() => base44.entities.AiEventSource.delete(s.id), "Removed. Its drafts are kept.")}>Confirm remove</button>
                : <button type="button" disabled={busy} className={btn} onClick={() => setConfirm(s.id)}>Remove</button>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Runs({ runs }) {
  if (!runs.length) return null;
  return (
    <div className="mt-6">
      <p className="font-mono-caps text-[11px] text-muted-foreground">Weekly reports</p>
      <ul className="mt-2 divide-y divide-border border-y border-border">
        {runs.map((r) => {
          const res = r.results || [];
          const bad = res.filter((x) => !["ok", "unchanged", "shared"].includes(x.status));
          return (
            <li key={r.id} className="py-3 text-sm">
              <details>
                <summary className="cursor-pointer">{when(r.started_at)} · {r.status} · {res.length} of {(r.source_ids || []).length} checked · {res.reduce((n, x) => n + (x.found || 0), 0)} drafts · {res.reduce((n, x) => n + (x.onSite || 0), 0)} already on the site, skipped · {bad.length} could not be checked · AI ${Number(r.cost_usd || 0).toFixed(3)} · {r.report_sent_at ? "email sent" : r.report_error || "no email"}</summary>
                <ul className="mt-2 space-y-1 pl-4 text-xs text-muted-foreground">
                  {res.map((x, i) => <li key={i}>{x.name}: {STATUS[x.status] || x.status}{x.detail ? ` (${x.detail})` : ""} · {x.found || 0} drafts</li>)}
                </ul>
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Settings({ settings, reload, say, setError }) {
  const [emails, setEmails] = useState((settings.report_emails || []).join(", "));
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const save = async (patch, msg) => {
    setBusy(true); setError("");
    try { await base44.entities.AiEventSettings.update(settings.id, { ...patch, updated_date: new Date().toISOString() }); await reload(); say(msg); } catch (e) { setError(String(e?.message || e)); } finally { setBusy(false); setConfirm(false); }
  };
  const list = emails.split(/[,\s]+/).filter(Boolean);
  const bad = list.filter((x) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
  return (
    <div className="mt-6 max-w-xl space-y-6 text-sm">
      <div>
        <p>Weekly schedule: <b>{settings.schedule_on ? "on" : "off"}</b></p>
        <button type="button" disabled={busy} className={`${btn} mt-2`} onClick={() => save({ schedule_on: !settings.schedule_on }, settings.schedule_on ? "Schedule off." : "Schedule on. It runs early Monday morning, Hong Kong time.")}>{settings.schedule_on ? "Turn off" : "Turn on"}</button>
      </div>
      <div>
        <p>Trial: <b>{settings.trial_mode ? "on" : "off"}</b></p>
        <p className="text-muted-foreground">{settings.trial_mode ? "Approve only marks drafts as checked." : "Approved events are published."}</p>
        {settings.trial_mode && !confirm
          ? <button type="button" disabled={busy} className={`${btn} mt-2`} onClick={() => setConfirm(true)}>End trial</button>
          : <button type="button" disabled={busy} className={`${btn} mt-2 ${settings.trial_mode ? "border-destructive text-destructive" : ""}`} onClick={() => save({ trial_mode: !settings.trial_mode }, settings.trial_mode ? "Trial ended. Approved events will be published." : "Trial on. Nothing will be published.")}>{settings.trial_mode ? "Confirm: approved events go live" : "Turn trial on"}</button>}
      </div>
      <div>
        <label className="block" htmlFor="ai-report-emails">Send the weekly report to</label>
        <input id="ai-report-emails" className={`${box} mt-2`} value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="name@example.com, name@example.com" />
        {bad.length > 0 && <p className="mt-1 text-destructive">Not an email: {bad.join(", ")}</p>}
        <button type="button" disabled={busy || bad.length > 0} className={`${btn} mt-2`} onClick={() => save({ report_emails: list }, "Saved.")}>Save emails</button>
      </div>
    </div>
  );
}
