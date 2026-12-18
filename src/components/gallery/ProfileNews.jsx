import React, { useEffect, useState } from "react";
import { ExternalLink, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { websiteUrl } from "@/lib/links";

/**
 * C2 (Julie, Batch C): "A News section where the profile owner can add
 * updates." On gallery, venue and directory pages.
 *
 * Posts live in profile_news (migration 041). The database lets only the
 * listing's owner or an admin write; everyone who can see the listing can
 * read. Visitors see nothing while there is no news.
 */

export const NEWS_SHOWN = 3;
const EMPTY = { title: "", body: "", link_url: "" };

export function newsDate(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** The form's values as a row, or an error message. */
export function newsPayload(form) {
  const title = (form.title || "").trim();
  const body = (form.body || "").trim();
  const link = (form.link_url || "").trim();
  if (!title) return { error: "Give the update a title." };
  if (title.length > 200) return { error: "The title can be up to 200 characters." };
  if (body.length > 5000) return { error: "The text can be up to 5,000 characters." };
  const url = link ? websiteUrl(link) : null;
  if (link && !url) return { error: "That link does not look like a web address." };
  return { row: { title, body, link_url: url } };
}

const friendly = (e) => {
  const m = String(e?.message || e || "");
  if (/profile_news/.test(m) && /(does not exist|schema cache|relation)/i.test(m)) return "News needs a database update first (migration 041). Nothing was saved.";
  if (/row-level security|permission/i.test(m)) return "Only this page's owner can post news.";
  return m || "Could not save. Nothing was changed.";
};

export default function ProfileNews({ profile, isOwner }) {
  const [posts, setPosts] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState(null); // "new" | post id
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [confirmId, setConfirmId] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    base44.entities.ProfileNews.filter({ profile_id: profile.id }, "-created_date", 100)
      .then((rows) => alive && setPosts(rows || []))
      .catch(() => alive && setPosts([]));
    return () => { alive = false; };
  }, [profile.id]);

  if (posts === null) return null;
  if (!isOwner && posts.length === 0) return null;

  const start = (post) => {
    setError("");
    setEditing(post ? post.id : "new");
    setForm(post ? { title: post.title || "", body: post.body || "", link_url: post.link_url || "" } : EMPTY);
  };
  const cancel = () => { setEditing(null); setForm(EMPTY); setError(""); };

  const save = async (e) => {
    e.preventDefault();
    const { row, error: bad } = newsPayload(form);
    if (bad) { setError(bad); return; }
    setBusy(true); setError("");
    try {
      if (editing === "new") {
        const made = await base44.entities.ProfileNews.create({ ...row, profile_id: profile.id });
        setPosts((p) => [made, ...p]);
      } else {
        const upd = await base44.entities.ProfileNews.update(editing, row);
        setPosts((p) => p.map((x) => (x.id === editing ? { ...x, ...row, ...(upd || {}) } : x)));
      }
      cancel();
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (post) => {
    if (confirmId !== post.id) { setConfirmId(post.id); return; }
    setBusy(true); setError("");
    try {
      await base44.entities.ProfileNews.delete(post.id);
      setPosts((p) => p.filter((x) => x.id !== post.id));
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false); setConfirmId(null);
    }
  };

  const shown = showAll ? posts : posts.slice(0, NEWS_SHOWN);
  const field = "w-full border border-border bg-transparent px-3 py-2 text-sm outline-none focus:border-primary";

  const formEl = (
    <form onSubmit={save} className="mt-6 space-y-3 border border-border p-4" data-news-form>
      <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="Title, e.g. New opening hours over the holidays" aria-label="News title" maxLength={200} className={field} />
      <textarea value={form.body} onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))} placeholder="Your update" aria-label="News text" rows={5} maxLength={5000} className={field} />
      <input value={form.link_url} onChange={(e) => setForm((f) => ({ ...f, link_url: e.target.value }))} placeholder="Link (optional), e.g. https://…" aria-label="News link" className={field} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="flex items-center gap-2 bg-primary px-4 py-2 font-mono-caps text-[11px] text-primary-foreground hover:opacity-80 disabled:opacity-50">
          {busy && <Loader2 className="h-3 w-3 animate-spin" />} {editing === "new" ? "Post update" : "Save changes"}
        </button>
        <button type="button" onClick={cancel} className="border border-border px-4 py-2 font-mono-caps text-[11px] text-muted-foreground hover:text-foreground">Cancel</button>
      </div>
    </form>
  );

  return (
    <section className="mt-16" data-profile-news>
      <div className="flex items-end justify-between gap-4 border-b border-border pb-4">
        <h2 className="font-heading text-3xl tracking-[-0.01em]">News</h2>
        {isOwner && !editing && (
          <button type="button" onClick={() => start(null)} className="flex items-center gap-2 bg-primary px-4 py-2 font-mono-caps text-[11px] text-primary-foreground hover:opacity-80" data-news-add>
            <Plus className="h-3 w-3" /> Post update
          </button>
        )}
      </div>

      {editing === "new" && formEl}
      {error && <p className="mt-4 text-sm text-destructive" data-news-error>{error}</p>}

      {posts.length === 0 && editing !== "new" ? (
        <p className="mt-8 font-mono-caps text-[11px] text-muted-foreground">No news yet. Share an update, like an opening, new hours or an artist talk.</p>
      ) : (
        <ul className="mt-6 divide-y divide-border">
          {shown.map((post) => (
            <li key={post.id} className="py-6" data-news-post={post.id}>
              {editing === post.id ? formEl : (
                <>
                  <p className="font-mono-caps text-[10px] text-muted-foreground">{newsDate(post.created_date)}</p>
                  <h3 className="mt-1 break-words font-heading text-xl tracking-[-0.01em]">{post.title}</h3>
                  {post.body && <p className="mt-2 max-w-2xl whitespace-pre-line break-words text-sm leading-relaxed text-muted-foreground">{post.body}</p>}
                  {post.link_url && (
                    <a href={post.link_url} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 font-mono-caps text-[11px] text-primary hover:underline">
                      <ExternalLink className="h-3 w-3" /> Read more
                    </a>
                  )}
                  {isOwner && (
                    <div className="mt-3 flex gap-2">
                      <button type="button" onClick={() => start(post)} className="flex items-center gap-1 border border-border px-2.5 py-1 font-mono-caps text-[10px] text-muted-foreground hover:border-primary hover:text-primary">
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                      <button type="button" onClick={() => remove(post)} disabled={busy} className={`flex items-center gap-1 border px-2.5 py-1 font-mono-caps text-[10px] disabled:opacity-50 ${confirmId === post.id ? "border-destructive text-destructive" : "border-border text-muted-foreground hover:border-destructive hover:text-destructive"}`}>
                        <Trash2 className="h-3 w-3" /> {confirmId === post.id ? "Confirm delete" : "Delete"}
                      </button>
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {posts.length > NEWS_SHOWN && (
        <button type="button" onClick={() => setShowAll((s) => !s)} className="mt-2 font-mono-caps text-[11px] text-primary hover:underline">
          {showAll ? "Show less" : `Show all ${posts.length} updates`}
        </button>
      )}
    </section>
  );
}
