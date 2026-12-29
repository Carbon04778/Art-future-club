import React, { useState, useEffect, useMemo, useRef } from "react";
import { toLocalInput, fromLocalInput } from "@/lib/datetime";
import { base44 } from "@/api/base44Client";
import { X, Loader2, Trash2 } from "lucide-react";
import ArticlePreview from "@/components/ArticlePreview";
import ImageCropBox from "@/components/ImageCropBox";
import { HEADING_MARK, BOLD_MARK, plainArticleText } from "@/lib/articleText";
import { CHAPTER_NAMES } from "@/lib/chaptersData";

// Which gallery-placement layouts also use a full-width intro image (images[0]).
const INTRO_LAYOUTS = ["image_after_intro", "intro_middle"];

const SLOT_LABELS = {
  intro: "Intro Image — full-width after paragraph 1",
  gallery: "Gallery Images",
  closing: "Closing Image — full-width before the final paragraph",
};

// Searchable category tags (multi-select). Beyond the main `category` enum.
const CATEGORY_TAGS = [
  "Artist Feature", "Gallery Feature", "Collector Feature", "Curator Feature",
  "Art Fair", "Exhibition", "Festival", "Residency", "Studio Visit",
  "Auction", "Market", "Commission", "Scholarship",
  ...CHAPTER_NAMES.map((c) => `Chapter: ${c}`),
];
const CHAPS = CHAPTER_NAMES;

const slugify = (s) => (s || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

let entryId = 0;
// a stored image may be {url,alt,caption} or a legacy string url
const toEntry = (img) => {
  const o = typeof img === "string" ? { url: img } : (img || {});
  return {
    id: ++entryId,
    url: o.url || o.image_url || "",
    alt: o.alt || "",
    caption: o.caption || "",
    // Read back when editing. This was missing, so opening an existing
    // article dropped the flag: the tick appeared cleared, and saving then
    // wrote full:false over a setting that had been made. That is the
    // "expanding a photograph does not save" report — it saved, and was
    // erased the next time the article was opened.
    full: !!o.full,
    file: null,
    preview: o.url || o.image_url || "",
  };
};
const entryForFile = (file) => ({ id: ++entryId, file, preview: URL.createObjectURL(file), url: "", alt: "", caption: "", full: false });

const Section = ({ title, children }) => (
  <div className="border-t border-border pt-5">
    <p className="font-mono-caps text-[11px] text-primary mb-3">{title}</p>
    {children}
  </div>
);

export default function ArticleForm({ user, article, onClose, onCreated, onSaved }) {
  // URL of the image being viewed full size, or null. Editing side only —
  // the reader view is unchanged.
  const [expanded, setExpanded] = useState(null);
  /*
   * Drafts (B6 — Julie: "We need a save function in Editorials so we can go
   * back to them and complete later").
   *
   * savedId is the article's id once it exists. A NEW article saved as a
   * draft gets one on its first save, and every save after that updates the
   * same article. Before, the form only knew `article` from when it opened,
   * so each save created another copy — very likely how the two "The Color
   * of an Imagined World" articles (one a draft) came about.
   */
  const [savedId, setSavedId] = useState(article?.id || null);
  const isEdit = !!savedId;
  // Whether the article is live right now (as last saved).
  const [livePublished, setLivePublished] = useState(!!article?.published);
  const [savedAt, setSavedAt] = useState(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    title: article?.title || "",
    subtitle: article?.subtitle || "",
    body: article?.body || "",
    category: article?.category || "Feature",
    author_name: article?.author_name || user?.full_name || "",
    cover_image_url: article?.cover_image_url || "",
    cover_image_alt: article?.cover_image_alt || "",
    cover_image_caption: article?.cover_image_caption || "",
    layout: ["cover_top", "image_after_intro", "gallery_middle", "intro_middle"].includes(article?.layout) ? article.layout
      // M1 (Julie, 28/12): a NEW article starts with "Gallery in Middle" on —
      // a gallery at the end surprised her. Existing articles keep their own.
      : article ? "cover_top" : "gallery_middle",
    publish_date: toLocalInput(article?.publish_date),
    published: article?.published ?? true,
    featured: article?.featured ?? false,
    // SEO
    slug: article?.slug || "",
    seo_title: article?.seo_title || "",
    seo_description: article?.seo_description || "",
    seo_keywords: article?.seo_keywords || "",
    canonical_url: article?.canonical_url || "",
    og_image_url: article?.og_image_url || "",
    // GEO
    geo_placename: article?.geo_placename || "",
    geo_region: article?.geo_region || "",
    geo_lat: article?.geo_lat ?? "",
    geo_lng: article?.geo_lng ?? "",
    // taxonomy
    categories: article?.categories || [],
    tags: article?.tags || [],
  });

  const splitImages = (layout, imgs) => {
    const all = imgs.map(toEntry);
    if (INTRO_LAYOUTS.includes(layout)) return { intro: all.slice(0, 1), gallery: all.slice(1) };
    return { intro: [], gallery: all };
  };
  const initialSplit = splitImages(form.layout, article?.images || []);

  // coverRaw is the file the editor picked; ImageCropBox turns it into the
  // 16:9 coverFile that is actually uploaded.
  const [coverRaw, setCoverRaw] = useState(null);
  const [coverFile, setCoverFile] = useState(null);
  const [coverPreview, setCoverPreview] = useState(form.cover_image_url || "");
  const [intro, setIntro] = useState(initialSplit.intro);
  const [gallery, setGallery] = useState(initialSplit.gallery);
  const [closing, setClosing] = useState(
    article?.closing_image_url
      ? [{ id: ++entryId, url: article.closing_image_url, alt: article.closing_image_alt || "", caption: article.closing_image_caption || "", file: null, preview: article.closing_image_url }]
      : []
  );
  const [hasClosing, setHasClosing] = useState(!!article?.closing_image_url);
  const [tagInput, setTagInput] = useState("");
  const [geoAddress, setGeoAddress] = useState(article?.geo_placename || "");
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState("");
  const [saving, setSaving] = useState(false);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  /*
   * B4: start a heading where the cursor is. It becomes its own paragraph
   * ("## " after a blank line) so it can never merge into the text around it,
   * and the cursor is left after "## " ready to type the heading.
   */
  const bodyRef = useRef(null);
  const addHeading = () => {
    const el = bodyRef.current;
    const body = form.body || "";
    const pos = el ? el.selectionStart : body.length;
    const before = body.slice(0, pos);
    const after = body.slice(pos);
    const lead = before === "" || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
    const insert = `${lead}${HEADING_MARK}`;
    const gap = after === "" || after.startsWith("\n") ? "" : "\n\n";
    set("body", before + insert + gap + after);
    const caret = before.length + insert.length;
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(caret, caret); });
  };

  /*
   * M3 (Julie, 28/12): bold. Wraps the selected words in ** … ** (shown bold
   * on the page); with nothing selected it inserts the pair and puts the
   * cursor between them. Spaces at the edges of a selection stay outside, or
   * "** word**" would not count as bold.
   */
  const addBold = () => {
    const el = bodyRef.current;
    const body = form.body || "";
    const start = el ? el.selectionStart : body.length;
    const end = el ? el.selectionEnd : body.length;
    const picked = body.slice(start, end);
    const lead = picked.match(/^\s*/)[0];
    const trail = picked.slice(lead.length).match(/\s*$/)[0];
    const core = picked.slice(lead.length, picked.length - trail.length);
    const wrapped = `${lead}${BOLD_MARK}${core}${BOLD_MARK}${trail}`;
    set("body", body.slice(0, start) + wrapped + body.slice(end));
    const caretStart = start + lead.length + BOLD_MARK.length;
    const caretEnd = caretStart + core.length;
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(caretStart, caretEnd); });
  };

  // A publish date in the future hides the article from everyone. Declared
  // here, AFTER `form` exists — reading it above the useState that creates it
  // threw "Cannot access 'form' before initialization" and blanked the page.
  const scheduledAt = form.publish_date ? new Date(form.publish_date) : null;
  const isScheduled = !!scheduledAt && !isNaN(scheduledAt) && scheduledAt > new Date();
  const scheduledLabel = isScheduled
    ? scheduledAt.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
    : "";
  const input = "w-full border border-border bg-transparent px-4 py-3 text-base outline-none focus:border-foreground";

  useEffect(() => {
    if (!coverFile) { setCoverPreview(form.cover_image_url || ""); return; }
    // Rebuild the object URL only when the file's CONTENT changes, not on
    // every new File object. The crop tool produces a fresh File as you drag,
    // and revoking + recreating the URL each time made the preview flash.
    const url = URL.createObjectURL(coverFile);
    setCoverPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [coverFile?.size, coverFile?.lastModified, coverFile, form.cover_image_url]);

  /*
   * Re-split the images when the layout changes.
   *
   * Calling setGallery from inside a setIntro updater is unsafe: React may run
   * an updater more than once, which would then push the same images into the
   * gallery repeatedly. Both lists are now derived first and set separately.
   *
   * It also skips the first run. The images were already split correctly when
   * the form was created, so re-splitting on mount achieved nothing and was
   * one more chance to lose them.
   */
  const layoutSettled = useRef(false);
  useEffect(() => {
    if (!layoutSettled.current) {
      layoutSettled.current = true;
      return;
    }
    const all = [...intro, ...gallery];
    if (INTRO_LAYOUTS.includes(form.layout)) {
      setIntro(all.slice(0, 1));
      setGallery(all.slice(1));
    } else {
      setIntro([]);
      setGallery(all);
    }
     
  }, [form.layout]);

  useEffect(() => {
    return () => {
      [intro, gallery, closing].flat().forEach((e) => e?.file && URL.revokeObjectURL(e.preview));
    };
     
  }, []);

  const introOn = form.layout === "image_after_intro" || form.layout === "intro_middle";
  const middleOn = form.layout === "gallery_middle" || form.layout === "intro_middle";
  const setPlacement = (nextIntro, nextMiddle) => {
    const layout = nextIntro && nextMiddle ? "intro_middle" : nextIntro ? "image_after_intro" : nextMiddle ? "gallery_middle" : "cover_top";
    set("layout", layout);
  };

  const orderedImages = useMemo(
    () => (INTRO_LAYOUTS.includes(form.layout) ? [...intro, ...gallery] : gallery),
    [form.layout, intro, gallery]
  );
  const previewImages = useMemo(
    () => orderedImages.map((e) => ({ url: e.preview || e.url, alt: e.alt, caption: e.caption, full: !!e.full })).filter((o) => o.url),
    [orderedImages]
  );
  const closingPreview = hasClosing && closing[0]
    ? { url: closing[0].preview || closing[0].url, alt: closing[0].alt, caption: closing[0].caption }
    : "";

  const slotState = {
    intro: [intro, setIntro],
    gallery: [gallery, setGallery],
    closing: [closing, setClosing],
  };
  const galleryLabel = middleOn
    ? "Middle Gallery Images — placed in the middle of the article"
    : "Gallery Images — placed at the end of the article";

  const addFiles = (key, files, multi) => {
    const [list, setList] = slotState[key];
    const entries = Array.from(files).map(entryForFile);
    if (multi) {
      setList([...list, ...entries]);
    } else {
      list.forEach((e) => e?.file && URL.revokeObjectURL(e.preview));
      setList(entries.slice(0, 1));
    }
  };

  const updateMeta = (key, id, field, value) => {
    const [list, setList] = slotState[key];
    setList(list.map((e) => (e.id === id ? { ...e, [field]: value } : e)));
  };

  const removeEntry = (key, id) => {
    const [list, setList] = slotState[key];
    const found = list.find((e) => e.id === id);
    if (found?.file) URL.revokeObjectURL(found.preview);
    setList(list.filter((e) => e.id !== id));
  };

  const toggleClosing = (on) => {
    setHasClosing(on);
    if (!on) {
      closing.forEach((e) => e?.file && URL.revokeObjectURL(e.preview));
      setClosing([]);
    }
  };

  const toggleCat = (c) =>
    set("categories", form.categories.includes(c) ? form.categories.filter((x) => x !== c) : [...form.categories, c]);

  const addTag = (t) => {
    t = (t || "").trim();
    if (!t) return;
    set("tags", Array.from(new Set([...form.tags, t])));
  };
  const removeTag = (t) => set("tags", form.tags.filter((x) => x !== t));

  const locate = async () => {
    if (!geoAddress.trim()) return;
    setLocating(true);
    setGeoError("");
    try {
      const res = await base44.functions.invoke("geocodeAddress", { address: geoAddress });
      // The provider returns the function's payload DIRECTLY, so the result is
      // res.lat / res.lng. Reading res.data gave an empty object every time,
      // which set every geo field to undefined — the location appeared to be
      // found and then saved as nothing. GeoAddressField already handled both
      // shapes, which is why the same button worked on gallery profiles.
      const d = res?.data || res || {};
      if (d.error) { setGeoError(d.error); return; }
      if (d.lat == null || d.lng == null) {
        setGeoError("No location found for that address.");
        return;
      }
      set("geo_lat", d.lat);
      set("geo_lng", d.lng);
      if (d.region) set("geo_region", d.region);
      set("geo_placename", d.placename || geoAddress);
    } catch (e) {
      setGeoError(e?.message || "Failed to geocode address");
    } finally {
      setLocating(false);
    }
  };

  const renderSlot = (key, multi) => {
    const [list] = slotState[key];
    const label = key === "gallery" ? galleryLabel : SLOT_LABELS[key];
    return (
      <div className="border border-border p-4">
        <label className="font-mono-caps text-[11px] text-muted-foreground">{label}</label>
        <input
          type="file"
          accept="image/*"
          multiple={multi}
          className={`${input} mt-2 file:mr-4 file:border-0 file:bg-muted file:px-3 file:py-1 file:font-mono-caps file:text-[11px]`}
          onChange={(e) => addFiles(key, e.target.files || [], multi)}
        />
        {list.length > 0 && (
          <div className="mt-3 space-y-3">
            {list.map((e) => (
              <div key={e.id} className="border border-border p-3">
                <div className="relative group">
                  {/* Editing-side only: the thumbnail is cropped to a tidy
                      16:9, so click to see the whole image full size and check
                      what was actually inserted. */}
                  <button
                    type="button"
                    onClick={() => setExpanded(e.preview || e.url)}
                    className="block w-full cursor-zoom-in"
                    title="Click to expand"
                  >
                    <img src={e.preview || e.url} alt="" className="aspect-video w-full object-cover" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeEntry(key, e.id)}
                    className="absolute top-1 right-1 bg-background/80 p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Trash2 className="h-3 w-3 text-destructive" />
                  </button>
                </div>
                <input className={`${input} mt-2`} placeholder="Alt text (accessibility & SEO)" value={e.alt} onChange={(ev) => updateMeta(key, e.id, "alt", ev.target.value)} />
                <input className={`${input} mt-2`} placeholder="Caption (shown beneath the image)" value={e.caption} onChange={(ev) => updateMeta(key, e.id, "caption", ev.target.value)} />
                {/* Gallery images sit two to a row by default. Ticking this
                    gives one image the full width of the article instead. */}
                {key === "gallery" && (
                  <label className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={!!e.full}
                      onChange={(ev) => updateMeta(key, e.id, "full", ev.target.checked)}
                    />
                    Show this image full width
                  </label>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  /*
   * mode: "draft"   — hidden; needs only a title, so a piece just started can
   *                   be kept. The form stays open.
   *       "publish" — needs the title and the text.
   *       "keep"    — an article already live stays live (Save Changes).
   */
  const save = async (mode) => {
    setError("");
    if (!form.title.trim()) {
      setError("Give the article a title first — that is all a draft needs.");
      return;
    }
    if (mode === "publish" && !form.body.trim()) {
      setError("Add the article text before publishing — or save it as a draft.");
      return;
    }
    setSaving(true);
    try {
    // What this save uploaded, by entry, so the next save does not upload
    // the same pictures again.
    const uploaded = new Map();
    let cover_image_url = form.cover_image_url;
    if (coverFile) {
      const r = await base44.integrations.Core.UploadFile({ file: coverFile });
      cover_image_url = r.file_url;
    }
    const images = [];
    for (const entry of orderedImages) {
      if (!entry.file && !entry.url) continue;
      let url = entry.url;
      if (entry.file) {
        const r = await base44.integrations.Core.UploadFile({ file: entry.file });
        url = r.file_url;
        uploaded.set(entry.id, url);
      }
      images.push({ url, alt: entry.alt || "", caption: entry.caption || "", full: !!entry.full });
    }
    let closing_image_url = "", closing_image_alt = "", closing_image_caption = "";
    if (hasClosing && closing[0]) {
      const e = closing[0];
      if (e.file) { const r = await base44.integrations.Core.UploadFile({ file: e.file }); closing_image_url = r.file_url; uploaded.set(e.id, closing_image_url); }
      else closing_image_url = e.url;
      closing_image_alt = e.alt || "";
      closing_image_caption = e.caption || "";
    }
    // "## " heading markers are not words (B4).
    const wordCount = plainArticleText(form.body).trim().split(/\s+/).filter(Boolean).length;
    const reading_time_mins = Math.max(1, Math.round(wordCount / 200));
    const payload = {
      ...form,
      // A typed slug is cleaned like a generated one. It used to be saved as
      // typed: "osaze/akil/stigler" became a link that could only ever 404,
      // because /editorial/:slug matches a single path segment.
      slug: slugify(form.slug) || slugify(form.title),
      cover_image_url,
      images,
      closing_image_url,
      closing_image_alt,
      closing_image_caption,
      author_id: user.id,
      reading_time_mins,
      // null, not undefined. `undefined` is dropped when the payload is
      // serialised to JSON, so the column is never sent and the previous
      // value survives — clearing a location or a publish date could not be
      // saved, and an edit appeared to do nothing. null explicitly clears it.
      geo_lat: form.geo_lat === "" || form.geo_lat == null ? null : Number(form.geo_lat),
      geo_lng: form.geo_lng === "" || form.geo_lng == null ? null : Number(form.geo_lng),
      publish_date: fromLocalInput(form.publish_date),
      published: mode === "draft" ? false : mode === "publish" ? true : livePublished,
    };
    const write = (p) => (savedId ? base44.entities.Article.update(savedId, p) : base44.entities.Article.create(p));
    let row;
    try {
      row = await write(payload);
    } catch (err) {
      // Two articles may share a title, but not a web address. A new one
      // whose address is taken gets a short suffix instead of failing.
      if (!savedId && /duplicate|unique/i.test(String(err?.message)) && /slug/i.test(String(err?.message))) {
        payload.slug = `${payload.slug}-${Date.now().toString(36).slice(-4)}`;
        row = await write(payload);
      } else {
        throw err;
      }
    }

    // Keep what was uploaded as uploaded.
    if (coverFile) { setCoverFile(null); setCoverRaw(null); }
    const settle = (list) => list.map((e) => (uploaded.has(e.id) ? { ...e, url: uploaded.get(e.id), file: null } : e));
    setIntro(settle); setGallery(settle); setClosing(settle);
    setForm((f) => ({ ...f, slug: payload.slug, cover_image_url }));
    if (!savedId && row?.id) setSavedId(row.id);
    setLivePublished(payload.published);

    if (mode === "draft") {
      setSavedAt(new Date());
      onSaved?.();
    } else {
      onCreated();
    }
    } catch (err) {
      // There was no catch: a refused save left the button spinning.
      setError(String(err?.message || err) || "Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    save(livePublished ? "keep" : "publish");
  };
  const saveDraft = () => {
    // Taking a live article off the site is a big step: ask first.
    if (livePublished && !window.confirm("Move this article to drafts? It will be hidden from the site until you publish it again.")) return;
    save("draft");
  };

  return (
    <>
    <div className="fixed inset-0 z-50 bg-background/90 backdrop-blur-sm flex items-center justify-center p-6" onClick={onClose}>
      <div className="bg-card border border-border w-full max-w-6xl max-h-[92vh] overflow-hidden flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-5 border-b border-border shrink-0">
          <p className="font-mono-caps text-[11px]">{isEdit ? "Edit Article" : "New Article"} <span className="hidden text-muted-foreground lg:inline">— live preview on the right</span></p>
          <button onClick={onClose}><X className="h-4 w-4 text-muted-foreground" /></button>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 flex-1 min-h-0">
          <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto">
            <div><label className="font-mono-caps text-[11px] text-muted-foreground">Title *</label><input className={`${input} mt-2`} value={form.title} onChange={(e) => set("title", e.target.value)} required /></div>
            <div><label className="font-mono-caps text-[11px] text-muted-foreground">Subtitle</label><input className={`${input} mt-2`} value={form.subtitle} onChange={(e) => set("subtitle", e.target.value)} /></div>
            <div className="grid grid-cols-2 gap-4">
              <div><label className="font-mono-caps text-[11px] text-muted-foreground">Category</label>
                <select className="w-full border border-border bg-background px-4 py-3 text-base outline-none mt-2" value={form.category} onChange={(e) => set("category", e.target.value)}>
                  {["Interview", "Essay", "Review", "Open Call", "News", "Feature"].map((c) => <option key={c}>{c}</option>)}
                </select>
              </div>
              <div><label className="font-mono-caps text-[11px] text-muted-foreground">Author</label><input className={`${input} mt-2`} value={form.author_name} onChange={(e) => set("author_name", e.target.value)} /></div>
            </div>
            <div>
              <label className="font-mono-caps text-[11px] text-muted-foreground">Body *</label>
              {/* B4 + M3: a toolbar right on top of the text, so it is found.
                  Heading = larger, bold text between sections; Bold = the
                  selected words in bold. onMouseDown keeps the selection. */}
              <div className="mt-2 flex flex-wrap items-center gap-2 border border-b-0 border-border bg-muted/40 px-2 py-1.5" data-body-toolbar>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={addHeading}
                  className="border border-border bg-background px-3 py-1 font-heading text-sm font-semibold hover:border-primary hover:text-primary" title="Start a heading">
                  + Add heading
                </button>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={addBold}
                  className="border border-border bg-background px-3 py-1 text-sm font-bold hover:border-primary hover:text-primary" title="Make the selected words bold" data-bold-button>
                  B
                </button>
                <span className="text-xs text-muted-foreground">Select words, then press B to make them bold.</span>
              </div>
              <textarea ref={bodyRef} data-article-body className={`${input} resize-none`} rows={14} value={form.body} onChange={(e) => set("body", e.target.value)} required placeholder={"Return = new line.\nEmpty line = new paragraph."} />
              <p className="mt-1 text-xs text-muted-foreground">
                <b>Return</b> starts a new line (good for exhibition details). An <b>empty line</b> starts a new paragraph — the middle gallery and the closing image are placed between paragraphs.
                A line that starts with <code className="font-mono">## </code> shows as a heading, and <code className="font-mono">**words**</code> show in bold — on the page they are styled (the Live Preview on the right shows how, on a wide screen).
              </p>
            </div>

            <Section title="Cover Image">
              {/* Cropped at 16:9 — the ratio the cover actually renders at.
                  A centre crop often cuts the subject out of a wide banner, so
                  drag to choose what stays in frame. */}
              <input type="file" accept="image/*" className={`${input} file:mr-4 file:border-0 file:bg-muted file:px-3 file:py-1 file:font-mono-caps file:text-[11px]`} onChange={(e) => setCoverRaw(e.target.files?.[0] || null)} />
              {coverRaw && (
                <div className="mt-3">
                  <ImageCropBox
                    file={coverRaw}
                    aspect={16 / 9}
                    alt={form.title || "Cover image"}
                    onChange={(cropped) => setCoverFile(cropped)}
                  />
                  <p className="mt-2 text-xs text-muted-foreground">
                    Drag to reposition, use the controls to zoom.
                  </p>
                </div>
              )}
              <input className={`${input} mt-2`} placeholder="Cover alt text (accessibility & SEO)" value={form.cover_image_alt} onChange={(e) => set("cover_image_alt", e.target.value)} />
              <input className={`${input} mt-2`} placeholder="Cover caption (shown beneath the cover)" value={form.cover_image_caption} onChange={(e) => set("cover_image_caption", e.target.value)} />
            </Section>

            <Section title="Image Placements — toggle any combination">
              <div className="space-y-2">
                <label className="flex items-start gap-3 border border-border px-3 py-2.5 cursor-pointer hover:border-foreground">
                  <input type="checkbox" checked={introOn} onChange={(e) => setPlacement(e.target.checked, middleOn)} className="mt-0.5 h-4 w-4 accent-primary" />
                  <span><span className="font-mono-caps text-[11px]">Intro Image</span><span className="mt-1 block text-xs text-muted-foreground">Full-width image after paragraph 1.</span></span>
                </label>
                <label className="flex items-start gap-3 border border-border px-3 py-2.5 cursor-pointer hover:border-foreground">
                  <input type="checkbox" checked={middleOn} onChange={(e) => setPlacement(introOn, e.target.checked)} className="mt-0.5 h-4 w-4 accent-primary" />
                  <span><span className="font-mono-caps text-[11px]">Gallery in Middle</span><span className="mt-1 block text-xs text-muted-foreground">Gallery grid placed in the middle of the article. Off = gallery sits at the end.</span></span>
                </label>
              </div>
              <div className="mt-3 space-y-3">
                {INTRO_LAYOUTS.includes(form.layout) && <div>{renderSlot("intro", false)}</div>}
                <div>{renderSlot("gallery", true)}</div>
              </div>
              <label className="mt-4 flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={hasClosing} onChange={(e) => toggleClosing(e.target.checked)} className="h-4 w-4 accent-primary" />
                <span className="font-mono-caps text-[11px] text-muted-foreground">Add a closing image before the final paragraph</span>
              </label>
              {hasClosing && <div className="mt-3">{renderSlot("closing", false)}</div>}
            </Section>

            <Section title="Taxonomy — Categories & Tags">
              <p className="text-xs text-muted-foreground mb-2">Categories — searchable (pick any):</p>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORY_TAGS.map((c) => (
                  <button type="button" key={c} onClick={() => toggleCat(c)}
                    className={`font-mono-caps text-[10px] px-2 py-1 border transition-colors ${form.categories.includes(c) ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-foreground"}`}>
                    {c}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground mt-4 mb-2">Tags — free-form keywords (press Enter):</p>
              <input className={input} placeholder="Add a tag and press Enter" value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(tagInput); setTagInput(""); } }} />
              {form.tags.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {form.tags.map((t) => (
                    <span key={t} className="inline-flex items-center gap-1 font-mono-caps text-[10px] border border-border px-2 py-1">
                      {t}
                      <button type="button" onClick={() => removeTag(t)} className="text-muted-foreground hover:text-destructive"><X className="h-3 w-3" /></button>
                    </span>
                  ))}
                </div>
              )}
            </Section>

            <Section title="SEO Settings">
              <div><label className="font-mono-caps text-[11px] text-muted-foreground">URL Slug</label><input className={`${input} mt-2`} value={form.slug} onChange={(e) => set("slug", e.target.value)} placeholder="auto-generated from title if blank" /></div>
              <p className="mt-1 text-xs text-muted-foreground">Article page: /editorial/{slugify(form.slug) || slugify(form.title) || "your-slug"}</p>
              <div className="mt-3"><label className="font-mono-caps text-[11px] text-muted-foreground">SEO Title</label><input className={`${input} mt-2`} value={form.seo_title} onChange={(e) => set("seo_title", e.target.value)} placeholder="defaults to article title" /></div>
              <div className="mt-3"><label className="font-mono-caps text-[11px] text-muted-foreground">Meta Description</label><textarea className={`${input} mt-2 resize-none`} rows={2} value={form.seo_description} onChange={(e) => set("seo_description", e.target.value)} placeholder="defaults to subtitle" /></div>
              <div className="mt-3"><label className="font-mono-caps text-[11px] text-muted-foreground">SEO Keywords (comma-separated)</label><input className={`${input} mt-2`} value={form.seo_keywords} onChange={(e) => set("seo_keywords", e.target.value)} /></div>
              <div className="grid grid-cols-2 gap-4 mt-3">
                <div><label className="font-mono-caps text-[11px] text-muted-foreground">Canonical URL</label><input className={`${input} mt-2`} value={form.canonical_url} onChange={(e) => set("canonical_url", e.target.value)} placeholder="optional" /></div>
                <div><label className="font-mono-caps text-[11px] text-muted-foreground">OG Image URL</label><input className={`${input} mt-2`} value={form.og_image_url} onChange={(e) => set("og_image_url", e.target.value)} placeholder="defaults to cover" /></div>
              </div>
            </Section>

            <Section title="GEO Settings — just type the address">
              <label className="font-mono-caps text-[11px] text-muted-foreground">Address</label>
              <div className="mt-2 flex gap-2">
                <input
                  className={input}
                  value={geoAddress}
                  onChange={(e) => setGeoAddress(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); locate(); } }}
                  placeholder="e.g. 1 Hollywood Road, Hong Kong"
                />
                <button type="button" onClick={locate} disabled={locating} className="flex items-center gap-2 shrink-0 border border-foreground px-4 font-mono-caps text-[11px] hover:bg-foreground hover:text-background disabled:opacity-50">
                  {locating && <Loader2 className="h-3 w-3 animate-spin" />} Locate
                </button>
              </div>
              {geoError && <p className="mt-2 text-xs text-destructive">{geoError}</p>}
              {(form.geo_lat !== "" || form.geo_lng !== "") && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {form.geo_placename && <span className="font-mono-caps text-[10px] border border-border px-2 py-1 text-muted-foreground">{form.geo_placename}</span>}
                  <span className="font-mono-caps text-[10px] border border-border px-2 py-1 text-muted-foreground">{form.geo_region && `${form.geo_region} · `}{form.geo_lat}, {form.geo_lng}</span>
                </div>
              )}
            </Section>

            <Section title="Publishing">
              <div><label className="font-mono-caps text-[11px] text-muted-foreground">Publish Date — to backdate or schedule</label>
                <input type="datetime-local" className={`${input} mt-2`} value={form.publish_date} onChange={(e) => set("publish_date", e.target.value)} />
                {/*
                  An active warning, not a static hint. A future publish_date
                  hides the article completely, and three articles were saved
                  with the wrong YEAR before anyone noticed — the piece simply
                  vanished with no explanation. The date picker makes that easy
                  to do by accident, so say plainly what will happen.
                */}
                {isScheduled ? (
                  <div className="mt-2 border border-yellow-600/50 bg-yellow-500/10 px-3 py-2">
                    <p className="text-xs text-yellow-600">
                      This article will be hidden until{" "}
                      <strong>{scheduledLabel}</strong>. Clear the date to publish it now.
                    </p>
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Leave blank to use the creation time. A future date hides the article until then.
                  </p>
                )}
              </div>
              {/* "Publish immediately" was a tickbox here, ticked by default and
                  easy to miss — the one button then published. Draft or
                  publish is now the choice of button below (B6). */}
              <div className="flex flex-wrap items-center gap-6 mt-3">
                <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={form.featured} onChange={(e) => set("featured", e.target.checked)} className="h-4 w-4 accent-primary" /><span className="font-mono-caps text-[11px] text-muted-foreground">Featured</span></label>
              </div>
            </Section>

            <div className="space-y-3 pt-2 pb-6" data-testid="article-actions">
              <p className="font-mono-caps text-[10px] text-muted-foreground" data-testid="article-status">
                {livePublished ? (isScheduled ? "Scheduled" : "Published — live on the site") : isEdit ? "Draft — hidden from the site" : "New article — not saved yet"}
              </p>
              {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
              {savedAt && !error && (
                <p className="text-sm text-primary" role="status" data-testid="draft-saved">
                  Draft saved at {savedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}. Find it under Drafts on the Editorial page to carry on later.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-4">
                <button type="submit" disabled={saving} className="flex items-center gap-2 bg-primary px-8 py-4 font-mono-caps text-[11px] text-primary-foreground hover:opacity-80 disabled:opacity-50">
                  {saving && <Loader2 className="h-3 w-3 animate-spin" />}{" "}
                  {/* Say what the button will actually do. "Publish Article" is
                      misleading when a future date means it will not appear. */}
                  {livePublished
                    ? (isScheduled ? "Save as Scheduled" : "Save Changes")
                    : (isScheduled ? "Schedule Article" : "Publish Article")}
                </button>
                <button type="button" onClick={saveDraft} disabled={saving}
                  className="border border-border px-6 py-4 font-mono-caps text-[11px] hover:border-foreground disabled:opacity-50">
                  {livePublished ? "Move to Drafts" : "Save Draft"}
                </button>
                <button type="button" onClick={onClose} className="font-mono-caps text-[11px] text-muted-foreground">{savedAt ? "Close" : "Cancel"}</button>
              </div>
            </div>
          </form>
          <div className="hidden lg:block border-l border-border overflow-y-auto bg-background">
            <div className="p-6">
              <p className="font-mono-caps text-[10px] text-muted-foreground mb-4">Live Preview</p>
              <ArticlePreview data={{ ...form, cover_image_url: coverPreview, images: previewImages, closing_image_url: hasClosing && closing[0] ? (closing[0].preview || closing[0].url) : "" }} />
            </div>
          </div>
        </div>
      </div>
    </div>

      {expanded && (
        <div
          className="fixed inset-0 z-[10000] flex items-center justify-center bg-background/95 p-6"
          onClick={() => setExpanded(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Expanded image"
        >
          <img
            src={expanded}
            alt=""
            className="max-h-full max-w-full object-contain"
            onClick={(ev) => ev.stopPropagation()}
          />
          <button
            type="button"
            onClick={() => setExpanded(null)}
            className="absolute top-6 right-6 border border-border bg-background px-4 py-2 font-mono-caps text-[11px] text-foreground hover:border-primary hover:text-primary"
          >
            Close
          </button>
        </div>
      )}
    </>
  );
}