import React, { useState, useEffect } from "react";
import { artistPath } from "@/lib/slugs";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Users, Star, ShoppingBag, FileText, Trash2, Check, X, Building2, Landmark, Gem, Plus, Pencil, Eye } from "lucide-react";
import { OpenCallForm, deadlineInfo, openCallPath } from "@/components/openCalls";
import { VENUE_TYPES } from "@/lib/venueTypes";
import SlimFooter from "@/components/SlimFooter";
import { Image } from "@/components/ui/image";
import AdminCreatePanel from "@/components/AdminCreatePanel";
import AdminImportPanel from "@/components/AdminImportPanel";
import AdminMembersPanel from "@/components/AdminMembersPanel";
import AdminArticlesPanel from "@/components/AdminArticlesPanel";
import AdminSubscribersPanel from "@/components/AdminSubscribersPanel";
import AdminEditListingsPanel from "@/components/AdminEditListingsPanel";
import AdminEventsPanel from "@/components/AdminEventsPanel";
import AdminAiEventsPanel from "@/components/AdminAiEventsPanel";
import AdminEmailsPanel from "@/components/AdminEmailsPanel";
import AdminApprovalsPanel from "@/components/AdminApprovalsPanel";
import { useDataRevision } from "@/lib/dataRevision";

// Approvals leads, and is the tab the dashboard opens on. Profiles waiting for
// review are the only thing here that blocks somebody else — a queue nobody
// looks at is the same as no review at all.
const TABS = ["Approvals", "Add Listing", "Import CSV", "Edit Listings", "Events", "AI Events", "Members", "Editorial", "Artists", "Inquiries", "Forum", "Open Calls", "Newsletter", "Emails", "Subscriptions"];

export default function AdminDashboard() {
  // The weekly report email links straight to its tab.
  const [tab, setTab] = useState(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    return TABS.includes(t) ? t : "Approvals";
  });
  const [artists, setArtists] = useState([]);
  const [inquiries, setInquiries] = useState([]);
  const [posts, setPosts] = useState([]);
  const [openCalls, setOpenCalls] = useState([]);
  const [subs, setSubs] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [subBusy, setSubBusy] = useState(null);
  const [subError, setSubError] = useState("");

  /**
   * Mark a subscription cancelled and remove the features it granted.
   *
   * This is the record-keeping side only. The Stripe subscription itself must
   * be cancelled in the Stripe dashboard, otherwise billing continues and the
   * next payment webhook will reactivate this row.
   */
  const deactivateSub = async (s) => {
    setSubError("");
    setSubBusy(s.id);
    try {
      await base44.entities.Subscription.update(s.id, { status: "cancelled" });
      setSubs((prev) => prev.map((x) => (x.id === s.id ? { ...x, status: "cancelled" } : x)));
    } catch (e) {
      const msg = String(e?.message || e);
      setSubError(
        /row-level security|policy|coerce/i.test(msg)
          ? "Subscriptions are written by the Stripe webhook only. Cancel it in Stripe instead — the webhook will update this automatically."
          : msg
      );
    } finally {
      setSubBusy(null);
    }
  };
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const rev = useDataRevision();

  useEffect(() => {
    base44.auth.me().then((u) => {
      setUser(u);
      if (u.role !== "admin") { setLoading(false); return; }
      Promise.all([
        base44.entities.ArtistProfile.list("-created_date", 200),
        base44.entities.Inquiry.list("-created_date", 100),
        base44.entities.ForumPost.list("-created_date", 100),
        base44.entities.OpenCall.list("-created_date", 100),
        base44.entities.Subscription.list("-created_date", 100),
        // Subscriptions store only a user_id. Without the profiles the tab
        // showed a raw uuid, which tells an admin nothing about who paid.
        base44.entities.Profile.list("-created_date", 500).catch(() => []),
      ]).then(([a, i, p, oc, s, pr]) => { setArtists(a); setInquiries(i); setPosts(p); setOpenCalls(oc); setSubs(s); setProfiles(pr || []); setLoading(false); });
    }).catch(() => setLoading(false));
  }, [rev]);

  /*
   * B12: how many artists, galleries, venues and collectors — exact counts from
   * the database, each with how many are not yet published. Its own effect, so
   * a failed count leaves a card at "…" and never touches the rest of the page.
   */
  const [counts, setCounts] = useState({});
  useEffect(() => {
    let alive = true;
    const count = async (entity, where) => (await entity.page({ where, limit: 1, columns: "id" })).count;
    const tally = async (entity, where) => {
      const [total, published] = await Promise.all([count(entity, where), count(entity, { ...where, status: "approved" })]);
      return { total, drafts: Math.max(0, total - published) };
    };
    base44.auth.me().then(async (u) => {
      if (u.role !== "admin") return;
      const [artists, galleries, venues, collectors] = await Promise.all([
        tally(base44.entities.ArtistProfile, {}),
        tally(base44.entities.CollectorProfile, { type: "Gallery" }),
        tally(base44.entities.CollectorProfile, { type: { $in: VENUE_TYPES } }),
        tally(base44.entities.CollectorProfile, { type: "Collector" }),
      ]);
      if (alive) setCounts({ artists, galleries, venues, collectors });
    }).catch(() => {});
    return () => { alive = false; };
  }, [rev]);

  /*
   * Grant or revoke a complimentary membership.
   *
   * These went through a direct update, which a database trigger refuses —
   * is_premium and is_featured are set by billing only, and that is what
   * makes the paywall real. There was no error handling either, so the
   * buttons silently did nothing.
   *
   * Comping now runs through an Edge Function holding the service-role key,
   * which checks the caller is an admin. The paywall stays intact for
   * everyone else, and each grant is recorded so a comped membership is not
   * mistaken for a sale.
   */
  const [compBusy, setCompBusy] = useState(null);
  const [compError, setCompError] = useState("");

  const comp = async (artist, kind) => {
    setCompError("");
    setCompBusy(`${artist.id}-${kind}`);
    const currently = kind === "premium" ? artist.is_premium : artist.is_featured;
    try {
      const res = await base44.functions.invoke("grantMembership", {
        profile_id: artist.id,
        kind,
        grant: !currently,
      });
      if (res?.error) throw new Error(res.error);
      setArtists((prev) =>
        prev.map((a) =>
          a.id === artist.id
            ? { ...a, [kind === "premium" ? "is_premium" : "is_featured"]: !currently }
            : a
        )
      );
    } catch (e) {
      const msg = String(e?.message || e);
      setCompError(
        /Failed to send|non-2xx|not found|fetch/i.test(msg)
          ? "Could not reach the membership service. Deploy the grantMembership function in Supabase → Edge Functions."
          : msg
      );
    } finally {
      setCompBusy(null);
    }
  };

  const featureArtist = (artist) => comp(artist, "featured");
  const premiumArtist = (artist) => comp(artist, "premium");

  const deletePost = async (id) => {
    if (!confirm("Delete this post?")) return;
    await base44.entities.ForumPost.delete(id);
    setPosts((prev) => prev.filter((p) => p.id !== id));
  };

  const updateInquiry = async (id, status) => {
    await base44.entities.Inquiry.update(id, { status });
    setInquiries((prev) => prev.map((i) => i.id === id ? { ...i, status } : i));
  };

  // Deleting used to happen on one click with no question asked.
  const deleteOpenCall = async (c) => {
    if (!window.confirm(`Delete "${c.title}"? This cannot be undone.`)) return;
    try {
      await base44.entities.OpenCall.delete(c.id);
      setOpenCalls((prev) => prev.filter((x) => x.id !== c.id));
    } catch (e) {
      window.alert(`Could not delete: ${String(e?.message || e)}`);
    }
  };

  // null = closed, "new" = posting, a call = editing it.
  const [callForm, setCallForm] = useState(null);
  const onCallSaved = (saved) => {
    setCallForm(null);
    if (!saved?.id) return;
    setOpenCalls((prev) => (prev.some((c) => c.id === saved.id) ? prev.map((c) => (c.id === saved.id ? saved : c)) : [saved, ...prev]));
  };

  if (loading) return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="w-6 h-6 border-2 border-border border-t-foreground rounded-full animate-spin" />
    </div>
  );

  if (user?.role !== "admin") return (
    <div className="flex min-h-screen items-center justify-center">
      <p className="font-mono-caps text-[11px] text-muted-foreground">Admin access required.</p>
    </div>
  );

  const STATUS_COLOR = { new: "text-primary", replied: "text-green-600", closed: "text-muted-foreground" };

  return (
    <>

      <div className="px-6 py-12 md:px-10 max-w-7xl mx-auto">
        <h1 className="font-heading text-5xl font-medium tracking-[-0.02em] mb-8">Admin</h1>
        <p className="font-mono-caps text-[11px] text-muted-foreground mb-8">{counts.artists?.total ?? artists.length} artists</p>

        {/* Stats */}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4 mb-10">
          {/* B12: exact counts from the database (the artist list is capped at
              200, so its length would stop counting there). */}
          {[
            { label: "Artists", value: counts.artists?.total ?? artists.length, drafts: counts.artists?.drafts, icon: Users },
            { label: "Galleries", value: counts.galleries?.total ?? "…", drafts: counts.galleries?.drafts, icon: Building2 },
            { label: "Venues", value: counts.venues?.total ?? "…", drafts: counts.venues?.drafts, icon: Landmark },
            { label: "Collectors", value: counts.collectors?.total ?? "…", drafts: counts.collectors?.drafts, icon: Gem },
            { label: "Inquiries", value: inquiries.filter((i) => i.status === "new").length, icon: ShoppingBag, suffix: " new" },
            { label: "Forum Posts", value: posts.length, icon: FileText },
            { label: "Open Calls", value: openCalls.length, icon: FileText },
            { label: "Subscriptions", value: subs.filter((s) => s.status === "active").length, icon: Star, suffix: " active" },
          ].map(({ label, value, icon: Icon, suffix, drafts }) => (
            <div key={label} className="border border-border p-4">
              <Icon className="h-4 w-4 text-muted-foreground mb-2" />
              <p className="font-heading text-3xl">{value}{suffix}</p>
              <p className="font-mono-caps text-[10px] text-muted-foreground">{label}</p>
              {drafts > 0 && (
                <p className="mt-1 font-mono-caps text-[9px] text-muted-foreground/80">{drafts} not published</p>
              )}
            </div>
          ))}
        </div>

        {/* Tabs */}
        {/* The row scrolls by itself on a phone: 13 tabs are ~1350px wide,
            and without this the whole admin page scrolled sideways. */}
        <div className="flex gap-px overflow-x-auto border-b border-border mb-8" data-testid="admin-tabs">
          {TABS.map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={`shrink-0 whitespace-nowrap px-5 py-3 font-mono-caps text-[11px] border-b-2 transition-colors ${tab === t ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              {t}
            </button>
          ))}
        </div>

        {tab === "Approvals" && <AdminApprovalsPanel user={user} />}

        {/* Artists tab */}
        {/*
          Was window.location.reload() — a full browser reload after every
          listing, which threw away the whole app and refetched everything just
          to show one new row. The create already bumps the data revision via
          the facade, so every mounted list refreshes itself.
        */}
        {tab === "Add Listing" && <AdminCreatePanel />}

        {/* C12 (B8): many galleries and venues from one spreadsheet. */}
        {tab === "Import CSV" && <AdminImportPanel />}

        {tab === "Edit Listings" && <AdminEditListingsPanel />}

        {tab === "Events" && <AdminEventsPanel />}

        {tab === "AI Events" && <AdminAiEventsPanel />}

        {tab === "Emails" && <AdminEmailsPanel />}

        {tab === "Members" && <AdminMembersPanel />}

        {tab === "Editorial" && <AdminArticlesPanel user={user} />}

        {tab === "Newsletter" && <AdminSubscribersPanel />}

        {tab === "Artists" && (
          <div>
            {compError && (
              <p className="mb-4 text-sm text-destructive">{compError}</p>
            )}
            <p className="mb-4 text-xs text-muted-foreground">
              Set Premium and Feature grant a complimentary membership. The
              member gets the same features as a paying one, and it is recorded
              separately so it is not counted as a sale.
            </p>
            <table className="w-full">
              <thead>
                <tr className="border-b border-border">
                  {["Artist", "Discipline", "Chapter", "Premium", "Featured", "Actions"].map((h) => (
                    <th key={h} className="pb-3 text-left font-mono-caps text-[10px] text-muted-foreground">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {artists.map((a) => (
                  <tr key={a.id} className="border-b border-border hover:bg-muted/30">
                    <td className="py-4">
                      <div className="flex items-center gap-3">
                        <div className="h-8 w-8 shrink-0 overflow-hidden rounded-full bg-muted flex items-center justify-center">
                          {a.avatar_url ? <Image src={a.avatar_url} alt={a.display_name} fittingType="fill" className="h-full w-full object-cover" /> : <span className="font-mono-caps text-[10px]">{a.display_name?.[0]}</span>}
                        </div>
                        <Link to={artistPath(a)} className="font-heading text-base hover:text-primary">{a.display_name}</Link>
                      </div>
                    </td>
                    <td className="py-4 font-mono-caps text-[11px] text-muted-foreground">{a.discipline}</td>
                    <td className="py-4 font-mono-caps text-[11px] text-muted-foreground">{a.chapter || "—"}</td>
                    <td className="py-4">
                      <button onClick={() => premiumArtist(a)}
                        className={`font-mono-caps text-[10px] px-2 py-0.5 border ${a.is_premium ? "border-primary text-primary" : "border-border text-muted-foreground"}`}>
                        {a.is_premium ? "Premium" : "Set Premium"}
                      </button>
                    </td>
                    <td className="py-4">
                      <button onClick={() => featureArtist(a)}
                        className={`font-mono-caps text-[10px] px-2 py-0.5 border ${a.is_featured ? "border-yellow-500 text-yellow-600" : "border-border text-muted-foreground"}`}>
                        {a.is_featured ? "Featured ✓" : "Feature"}
                      </button>
                    </td>
                    <td className="py-4">
                      <Link to={artistPath(a)} className="font-mono-caps text-[10px] text-primary hover:underline">View →</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Inquiries tab */}
        {tab === "Inquiries" && (
          <div className="space-y-4">
            {inquiries.map((inq) => (
              <div key={inq.id} className="border border-border p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-3 mb-1">
                      <span className={`font-mono-caps text-[10px] uppercase ${STATUS_COLOR[inq.status]}`}>{inq.status}</span>
                      <span className="font-mono-caps text-[10px] text-muted-foreground">{inq.type}</span>
                    </div>
                    <p className="font-heading text-xl">{inq.work_title || "Commission Request"}</p>
                    <p className="font-mono-caps text-[11px] text-primary mt-0.5">For: {inq.artist_name}</p>
                    <p className="mt-2 text-sm text-muted-foreground">From: <strong>{inq.buyer_name}</strong> — {inq.buyer_email}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{inq.message}</p>
                    {inq.price && <p className="mt-2 font-mono-caps text-[11px] text-primary">{inq.currency} {inq.price}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    {inq.status !== "replied" && (
                      <button onClick={() => updateInquiry(inq.id, "replied")} className="flex items-center gap-1 font-mono-caps text-[10px] border border-green-600 px-2 py-1 text-green-600 hover:bg-green-600 hover:text-white transition-colors">
                        <Check className="h-3 w-3" /> Replied
                      </button>
                    )}
                    {inq.status !== "closed" && (
                      <button onClick={() => updateInquiry(inq.id, "closed")} className="flex items-center gap-1 font-mono-caps text-[10px] border border-border px-2 py-1 text-muted-foreground hover:text-foreground transition-colors">
                        <X className="h-3 w-3" /> Close
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
            {inquiries.length === 0 && <p className="font-mono-caps text-[11px] text-muted-foreground py-8 text-center">No inquiries yet.</p>}
          </div>
        )}

        {/* Forum tab */}
        {tab === "Forum" && (
          <div className="space-y-2">
            {posts.map((p) => (
              <div key={p.id} className="flex items-center justify-between border-b border-border py-4">
                <div>
                  <p className="font-heading text-lg">{p.title}</p>
                  <p className="font-mono-caps text-[10px] text-muted-foreground">{p.author_name} · {p.category} · {p.reply_count} replies</p>
                </div>
                <button onClick={() => deletePost(p.id)} className="flex items-center gap-1 font-mono-caps text-[10px] border border-destructive px-2 py-1 text-destructive hover:bg-destructive hover:text-white transition-colors">
                  <Trash2 className="h-3 w-3" /> Delete
                </button>
              </div>
            ))}
            {posts.length === 0 && <p className="font-mono-caps text-[11px] text-muted-foreground py-8 text-center">No posts.</p>}
          </div>
        )}

        {/* Open Calls tab */}
        {tab === "Open Calls" && (
          <div className="space-y-2" data-testid="admin-open-calls">
            <div className="flex justify-end pb-2">
              <button type="button" onClick={() => setCallForm("new")} data-testid="admin-open-call-new"
                className="flex items-center gap-1.5 bg-primary px-4 py-2 font-mono-caps text-[11px] text-primary-foreground hover:opacity-80">
                <Plus className="h-3 w-3" /> New open call
              </button>
            </div>
            {openCalls.map((c) => {
              const d = deadlineInfo(c.deadline);
              return (
                <div key={c.id} className="flex flex-col gap-3 border-b border-border py-4 sm:flex-row sm:items-center sm:justify-between" data-testid="admin-open-call-row">
                  <div className="min-w-0">
                    <Link to={openCallPath(c)} className="font-heading text-lg hover:text-primary break-words">{c.title}</Link>
                    <p className="font-mono-caps text-[10px] text-muted-foreground">
                      {c.organizer} · {c.type}{d ? ` · Deadline: ${d.label}` : ""}{d?.closed ? " · Closed" : ""}{c.posted_by_name ? ` · Posted by ${c.posted_by_name}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Link to={openCallPath(c)} className="flex items-center gap-1 font-mono-caps text-[10px] border border-border px-2 py-1 text-muted-foreground hover:border-foreground hover:text-foreground transition-colors">
                      <Eye className="h-3 w-3" /> View
                    </Link>
                    <button onClick={() => setCallForm(c)} data-testid="admin-open-call-edit" className="flex items-center gap-1 font-mono-caps text-[10px] border border-border px-2 py-1 text-foreground hover:border-primary hover:text-primary transition-colors">
                      <Pencil className="h-3 w-3" /> Edit
                    </button>
                    <button onClick={() => deleteOpenCall(c)} className="flex items-center gap-1 font-mono-caps text-[10px] border border-destructive px-2 py-1 text-destructive hover:bg-destructive hover:text-white transition-colors">
                      <Trash2 className="h-3 w-3" /> Delete
                    </button>
                  </div>
                </div>
              );
            })}
            {openCalls.length === 0 && <p className="font-mono-caps text-[11px] text-muted-foreground py-8 text-center">No open calls.</p>}
          </div>
        )}

        {/* Subscriptions tab */}
        {tab === "Subscriptions" && (
          <div className="space-y-2">
            {subError && <p className="pb-3 text-sm text-destructive">{subError}</p>}
            {subs.map((s) => (
              <div key={s.id} className="flex items-center justify-between border-b border-border py-4">
                <div>
                  <p className="font-mono-caps text-[11px]">{s.plan}</p>
                  <p className="font-mono-caps text-[10px] text-muted-foreground">
                    {(() => {
                      const who = profiles.find((x) => x.id === s.user_id);
                      return who ? (who.full_name || who.email) : `Unknown member (${String(s.user_id).slice(0, 8)}…)`;
                    })()}
                    {s.expires_at ? ` · expires ${new Date(s.expires_at).toLocaleDateString()}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`font-mono-caps text-[10px] border px-2 py-0.5 ${s.status === "active" ? "border-green-600 text-green-600" : "border-border text-muted-foreground"}`}>{s.status}</span>
                  {/*
                    Marks the record inactive here only. It does NOT cancel the
                    Stripe subscription, so the member may still be billed —
                    cancel in Stripe as well, or the webhook will set it back
                    to active on the next successful payment.
                  */}
                  {s.status === "active" && (
                    <button
                      type="button"
                      onClick={() => deactivateSub(s)}
                      disabled={subBusy === s.id}
                      className="border border-border px-3 py-1 font-mono-caps text-[10px] text-muted-foreground transition-colors hover:border-destructive hover:text-destructive disabled:opacity-50"
                    >
                      {subBusy === s.id ? "Working…" : "Mark inactive"}
                    </button>
                  )}
                </div>
              </div>
            ))}
            {subs.length === 0 && <p className="font-mono-caps text-[11px] text-muted-foreground py-8 text-center">No subscriptions.</p>}
          </div>
        )}
      </div>
      <SlimFooter />
      {callForm && (
        <OpenCallForm
          user={user}
          call={callForm === "new" ? null : callForm}
          onClose={() => setCallForm(null)}
          onSaved={onCallSaved}
        />
      )}
    </>
  );
}