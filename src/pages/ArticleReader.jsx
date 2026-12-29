import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { ArrowLeft, Loader2, MessageCircle } from "lucide-react";
import LikeButton from "@/components/LikeButton";
import ShareButtons from "@/components/ShareButtons";
import CommentsSection from "@/components/CommentsSection";
import { absoluteUrl } from "@/lib/seo";
import { articlePath } from "@/lib/slugs";
import { format } from "date-fns";
import ArticleImage from "@/components/ArticleImage";
import ArticleBody from "@/components/ArticleBody";
import NewsletterSubscribe from "@/components/NewsletterSubscribe";
import { useSeoMeta } from "@/hooks/useSeoMeta";
import SlimFooter from "@/components/SlimFooter";
import { artistForWriter, bylineHref, writerPath } from "@/lib/writers";

/**
 * Dedicated, crawl-friendly article page (serves proper <head> meta for SEO
 * + GEO, shareable URL by slug or id). Replaces the in-page modal reader.
 */
export default function ArticleReader() {
  const { slug } = useParams();
  const [article, setArticle] = useState(null);
  // The writer's artist profile, if their name matches one (B3).
  const [writerArtist, setWriterArtist] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  // Signed-in reader, for Like and Comment (M2). Signed out: both say "Log in".
  const [user, setUser] = useState(null);

  useEffect(() => {
    let alive = true;
    base44.auth.me().then((u) => { if (alive) setUser(u); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      /*
       * Readable address FIRST — every article link uses one. The id lookup
       * used to go first, and on the live database an id lookup with a slug
       * is a 400 error ("invalid input syntax for type uuid") on every article
       * page (23/23 in the 2026-12-19 check) before the slug lookup worked.
       * Old links by id still work: the id lookup is the fallback. It is not
       * skipped for non-UUIDs because the test data's ids are not UUIDs.
       */
      try {
        const list = await base44.entities.Article.filter({ slug, published: true }, "-created_date", 1);
        if (list[0]) {
          if (alive) { setArticle(list[0]); setLoading(false); }
          return;
        }
      } catch { /* fall through to the id lookup */ }
      try {
        const a = await base44.entities.Article.get(slug);
        if (alive) { setArticle(a); setLoading(false); }
      } catch {
        if (alive) { setNotFound(true); setLoading(false); }
      }
    })();
    return () => { alive = false; };
  }, [slug]);

  /*
   * Does the writer have an artist page? Matched by name (see lib/writers.js:
   * author_id is whoever POSTED the article, not who wrote it).
   */
  const authorName = article?.author_name;
  useEffect(() => {
    setWriterArtist(null);
    if (!authorName?.trim()) return undefined;
    let alive = true;
    base44.entities.ArtistProfile.filter({ status: "approved" }, "display_name", 1000, "id,display_name,slug")
      .then((list) => { if (alive) setWriterArtist(artistForWriter(list || [], authorName)); })
      .catch(() => {});
    return () => { alive = false; };
  }, [authorName]);

  useSeoMeta(article);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-40">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (notFound || !article) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-32 text-center">
        <p className="font-mono-caps text-[11px] text-muted-foreground">Article not found.</p>
        <Link to="/editorial" className="mt-4 inline-block font-mono-caps text-[11px] text-primary">← Back to Editorial</Link>
      </div>
    );
  }

  const chips = [...(article.categories || []), ...(article.tags || [])];
  const pageUrl = absoluteUrl(articlePath(article));
  const shareTitle = `${article.title} — Art Future Club`;

  return (
    <>
      <div className="max-w-3xl mx-auto px-6 py-16 md:px-10">
        <Link to="/editorial" className="inline-flex items-center gap-2 font-mono-caps text-[11px] text-muted-foreground hover:text-foreground mb-12">
          <ArrowLeft className="h-3 w-3" /> Back to Editorial
        </Link>
        {article.cover_image_url && (
          <ArticleImage src={article.cover_image_url} alt={article.cover_image_alt || article.title} caption={article.cover_image_caption} className="aspect-[16/7] w-full mb-8" />
        )}
        <span className="font-mono-caps text-[10px] border border-primary px-2 py-0.5 text-primary">{article.category}</span>
        <h1 className="mt-4 font-heading text-5xl font-medium tracking-[-0.02em]">{article.title}</h1>
        {article.subtitle && <p className="mt-3 text-xl text-muted-foreground">{article.subtitle}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1">
          {/* B3: the byline links to the writer — their artist page if they
              have one, otherwise their writer page of every article. */}
          {article.author_name?.trim() ? (
            <p className="font-mono-caps text-[11px] text-muted-foreground">
              By{" "}
              <Link to={bylineHref(article.author_name, writerArtist)} className="text-foreground underline-offset-4 hover:text-primary hover:underline">
                {article.author_name.trim()}
              </Link>
              {writerArtist && (
                <>
                  {" · "}
                  <Link to={writerPath(article.author_name)} className="underline-offset-4 hover:text-primary hover:underline">All articles</Link>
                </>
              )}
            </p>
          ) : (
            <p className="font-mono-caps text-[11px] text-muted-foreground">By —</p>
          )}
          {article.reading_time_mins && <p className="font-mono-caps text-[11px] text-muted-foreground">· {article.reading_time_mins} min read</p>}
          {(article.publish_date || article.created_date) && <p className="font-mono-caps text-[11px] text-muted-foreground">· {format(new Date(article.publish_date || article.created_date), "d MMM yyyy")}</p>}
        </div>
        {chips.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {chips.map((t) => (
              <span key={t} className="font-mono-caps text-[9px] border border-border px-1.5 py-0.5 text-muted-foreground">{t}</span>
            ))}
          </div>
        )}
        {/* M2 (Julie, 28/12): Like, Share and Comments where they are seen —
            right under the byline, and again (share + comments) at the end.
            One Like button only: two would each keep their own count. */}
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 border-y border-border py-3" data-article-actions>
          <LikeButton targetId={article.id} targetType="article" userId={user?.id} />
          <a href="#comments" className="flex items-center gap-1.5 font-mono-caps text-[11px] text-muted-foreground hover:text-foreground" data-jump-comments>
            <MessageCircle className="h-4 w-4" /> Comments
          </a>
          <ShareButtons url={pageUrl} title={shareTitle} compact />
        </div>
        <ArticleBody article={article} />
        <section id="comments" className="mt-16 scroll-mt-24 border-t border-border pt-8" data-article-comments>
          <div className="mb-6"><ShareButtons url={pageUrl} title={shareTitle} /></div>
          <h2 className="font-heading text-2xl tracking-[-0.01em]">Comments</h2>
          <CommentsSection targetId={article.id} targetType="article" userId={user?.id} userName={user?.full_name || "Member"} defaultOpen />
        </section>
        <div className="mt-16">
          <NewsletterSubscribe source="article" />
        </div>
      </div>
      <SlimFooter />
    </>
  );
}