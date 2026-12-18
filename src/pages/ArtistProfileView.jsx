import React, { useState, useEffect } from "react";
import ExpandableText from "@/components/ExpandableText";
import MyCollection from "@/components/MyCollection";
import ArtistWriting from "@/components/ArtistWriting";
import { useParams, Link, useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Image } from "@/components/ui/image";
import { ExternalLink, Instagram, ShoppingBag, Mail, Linkedin, LogOut, Images } from "lucide-react";

const TwitterXIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3 w-3 fill-current">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.746l7.73-8.835L1.254 2.25H8.08l4.253 5.622zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
  </svg>
);
const TikTokIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3 w-3 fill-current">
    <path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.27 6.27 0 00-.79-.05 6.34 6.34 0 00-6.34 6.34 6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.33-6.34V8.69a8.18 8.18 0 004.78 1.52V6.78a4.85 4.85 0 01-1.01-.09z"/>
  </svg>
);
import { motion, AnimatePresence } from "framer-motion";
import SlimFooter from "@/components/SlimFooter";
import LikeButton from "@/components/LikeButton";
import CollectButton from "@/components/CollectButton";
import FollowButton from "@/components/FollowButton";
import CommentsSection from "@/components/CommentsSection";
import ShareButtons from "@/components/ShareButtons";
import InquiryModal from "@/components/InquiryModal";
import PortfolioPDFExport from "@/components/PortfolioPDFExport";
import PortfolioLightbox from "@/components/portfolio/PortfolioLightbox";
import { STATUS, effectiveStatus } from "@/lib/profileReadiness";
import { findBySlugOrId, shouldRedirectToSlug, artistPath } from "@/lib/slugs";
import { absoluteUrl } from "@/lib/seo";
import { isSold, isForSale, SOLD_LABEL } from "@/lib/workSale";
import { useArtistSeo } from "@/hooks/useEntitySeo";
import { websiteUrl, socialUrl, socialLabel } from "@/lib/links";
import { disciplineLabel } from "@/lib/disciplines";

export default function ArtistProfileView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  // Roles live on `profiles`, not on artist_profile, so the badge needs a
  // separate lookup keyed on the profile owner.
  const [ownerRole, setOwnerRole] = useState(null);
  const [currentUser, setCurrentUser] = useState(null);
  const [currentUserName, setCurrentUserName] = useState("");
  const [inquiryWork, setInquiryWork] = useState(null); // work object or null for commission
  const [showInquiry, setShowInquiry] = useState(false);
  const [inquiryType, setInquiryType] = useState("purchase");
  const [lightbox, setLightbox] = useState(null); // { workIndex, start }
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    setNotFound(false);
    /*
     * `id` is the route param, but it may be either a readable slug
     * ("/artists/naishi-jogani") or the UUID the old links used. Resolved by
     * slug first and then by id, so every link shared before slugs existed
     * still opens the right profile.
     *
     * findBySlugOrId never rejects — it resolves null for a missing row, which
     * covers the normal case of a profile awaiting review being hidden by the
     * read policy. Before this page had any catch at all, that state left the
     * spinner running forever with nothing said.
     */
    findBySlugOrId(base44.entities.ArtistProfile, id).then((p) => {
      if (!p) { setNotFound(true); return; }
      setProfile(p);
      // Tidy an old UUID url into the readable one. `replace`, so the back
      // button still goes where the visitor came from rather than bouncing.
      if (shouldRedirectToSlug(p, id)) navigate(artistPath(p), { replace: true });
      // Unclaimed profiles have no user_id, so there is no role to look up.
      if (!p.user_id) return;
      /*
       * PublicProfile, not Profile. This is a public page, and the `profiles`
       * table also holds every member's email address — its read policy used to
       * be `using (true)`, which, because RLS filters rows and not columns, let
       * the anon key in this bundle read all of them. Migration 020 closed the
       * table and added this view, which exposes only id, full_name and role.
       */
      base44.entities.PublicProfile.filter({ id: p.user_id }, undefined, 1, "id,role")
        .then((rows) => setOwnerRole(rows[0]?.role || null))
        .catch(() => setOwnerRole(null));
    })
      .catch(() => setNotFound(true));
    base44.auth.me().then((u) => {
      setCurrentUser(u);
      // get their display name from profile
      base44.entities.ArtistProfile.filter({ user_id: u.id }).then((res) => {
        setCurrentUserName(res[0]?.display_name || u.full_name || "Member");
      });
    }).catch(() => {});
  }, [id, navigate]);

  // Title, description, share image and Person structured data — this page
  // previously had none of it.
  useArtistSeo(profile);

  if (notFound) {
    return (
      <>
        <div className="mx-auto max-w-3xl px-6 py-32 text-center">
          <p className="font-mono-caps text-[11px] text-muted-foreground">
            This profile is not available.
          </p>
          <p className="mt-3 text-sm text-muted-foreground">
            It may have been removed, or it may not be published yet.
          </p>
          <Link to="/artists" className="mt-6 inline-block font-mono-caps text-[11px] text-primary hover:underline">
            ← Back to all artists
          </Link>
        </div>
        <SlimFooter />
      </>
    );
  }

  if (!profile) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="w-6 h-6 border-2 border-border border-t-foreground rounded-full animate-spin" />
      </div>
    );
  }

  const isOwner = currentUser && profile.user_id === currentUser.id;
  /*
   * The canonical slug url, not window.location.href. A visitor who arrives on
   * an old UUID link and shares immediately would otherwise spread the UUID
   * form again — and href also carries any ?query the page was opened with.
   */
  const profileUrl = absoluteUrl(artistPath(profile));

  const ownStatus = effectiveStatus(profile);
  const awaitingReview = ownStatus === STATUS.PENDING || ownStatus === STATUS.FLAGGED;

  return (
    <>
      {/*
        Onboarding and the header's "My Profile" link both send a member to
        this PUBLIC view, not to the editor. Without this notice a new member
        saw their own unpublished profile looking entirely normal, with no
        indication it was invisible to everyone else and no obvious way to
        finish it — which is exactly how it was reported.

        Only the owner sees this; nobody else can load the page at all.
      */}
      {isOwner && ownStatus !== STATUS.APPROVED && (
        <div className="mx-auto max-w-5xl px-6 pt-6 md:px-10">
          <div className={`border p-5 ${awaitingReview ? "border-primary" : "border-yellow-600"}`}>
            <p className={`font-mono-caps text-[11px] ${awaitingReview ? "text-primary" : "text-yellow-600"}`}>
              {awaitingReview ? "With the AFC team for review" : "Not published yet"}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              {awaitingReview
                ? "Only you can see this page. We will publish it once the team has looked at it."
                : "Only you can see this page. Finish your profile and submit it, and the AFC team will publish it."}
            </p>
            {profile.review_note && ownStatus === STATUS.REJECTED && (
              <p className="mt-3 border-l-2 border-yellow-600 pl-3 text-sm text-foreground">
                {profile.review_note}
              </p>
            )}
            {!awaitingReview && (
              <Link
                to="/profile/edit"
                className="mt-4 inline-block bg-primary px-5 py-2.5 font-mono-caps text-[11px] text-primary-foreground hover:opacity-80"
              >
                Finish and submit →
              </Link>
            )}
          </div>
        </div>
      )}

      <div className="mx-auto max-w-5xl px-6 pt-6 md:px-10 flex items-center justify-end gap-3">
        {/* Admin-created profiles are "unclaimed" and have no user_id, so there
            is nobody to deliver a message to. Offering the button would take
            the sender to a compose box whose send silently fails. */}
        {currentUser && !isOwner && profile.user_id && (
          <Link
            to={`/messages?to=${profile.user_id}&name=${encodeURIComponent(profile.display_name)}`}
            className="flex items-center gap-1.5 font-mono-caps text-[11px] text-muted-foreground hover:text-primary border border-border px-3 py-1.5 hover:border-primary transition-colors"
          >
            <Mail className="h-3 w-3" /> Message
          </Link>
        )}
        {isOwner && (
          <>
            <PortfolioPDFExport profile={profile} />
            <Link to="/profile/edit" className="font-mono-caps text-[11px] text-primary">Edit Profile →</Link>
            <button
              type="button"
              onClick={() => base44.auth.logout(window.location.origin)}
              className="flex items-center gap-1.5 font-mono-caps text-[11px] text-muted-foreground hover:text-accent border border-border px-3 py-1.5 hover:border-accent transition-colors"
            >
              <LogOut className="h-3 w-3" /> Log Out
            </button>
          </>
        )}
      </div>

      <div className="mx-auto max-w-5xl px-6 py-16 md:px-10">
        {/* hero */}
        <div className="grid grid-cols-1 gap-10 md:grid-cols-[auto_1fr] md:items-start">
          <div className="h-28 w-28 overflow-hidden rounded-full bg-muted flex items-center justify-center shrink-0">
            {profile.avatar_url
              ? <Image src={profile.avatar_url} alt={profile.display_name} fittingType="fill" className="h-full w-full object-cover" />
              : <span className="font-heading text-4xl text-muted-foreground">{profile.display_name?.[0]}</span>
            }
          </div>
          <div>
            <p className="font-mono-caps text-[11px] text-muted-foreground">Artist Profile</p>
            <h1 className="mt-2 font-heading text-5xl font-medium tracking-[-0.02em] md:text-7xl">
              {profile.display_name}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-4">
              {/* Main discipline first, then the rest (A3). */}
              <span className="font-mono-caps text-[13px] text-primary" data-testid="artist-disciplines">{disciplineLabel(profile)}</span>
              {profile.based_in && <span className="font-mono-caps text-[11px] text-muted-foreground">{profile.based_in}</span>}
              {profile.chapter && <span className="font-mono-caps text-[11px] text-muted-foreground">AFC {profile.chapter}</span>}
              {(ownerRole === "editor" || ownerRole === "admin") && (
                <span className="font-mono-caps text-[10px] border border-accent px-2 py-0.5 text-accent">
                  {ownerRole === "admin" ? "AFC Team" : "AFC Editor"}
                </span>
              )}
              {profile.is_premium && <span className="font-mono-caps text-[10px] border border-primary px-2 py-0.5 text-primary">Premium</span>}
              {profile.is_featured && <span className="font-mono-caps text-[10px] border border-yellow-500 px-2 py-0.5 text-yellow-600">Featured</span>}
            </div>

            {/* social links */}
            <div className="mt-4 flex flex-wrap items-center gap-5">
              {/* Read through lib/links (B13): handles, "@handle", full URLs
                  and "www." all work; a value that cannot be a link shows none. */}
              {websiteUrl(profile.website) && (
                <a href={websiteUrl(profile.website)} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 font-mono-caps text-[11px] text-muted-foreground hover:text-primary">
                  <ExternalLink className="h-3 w-3" /> Website
                </a>
              )}
              {socialUrl("instagram", profile.instagram) && (
                <a href={socialUrl("instagram", profile.instagram)} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 font-mono-caps text-[11px] text-muted-foreground hover:text-primary">
                  <Instagram className="h-3 w-3" /> {socialLabel("instagram", profile.instagram)}
                </a>
              )}
              {socialUrl("twitter", profile.twitter) && (
                <a href={socialUrl("twitter", profile.twitter)} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 font-mono-caps text-[11px] text-muted-foreground hover:text-primary">
                  <TwitterXIcon /> {socialLabel("twitter", profile.twitter)}
                </a>
              )}
              {socialUrl("tiktok", profile.tiktok) && (
                <a href={socialUrl("tiktok", profile.tiktok)} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 font-mono-caps text-[11px] text-muted-foreground hover:text-primary">
                  <TikTokIcon /> {socialLabel("tiktok", profile.tiktok)}
                </a>
              )}
              {socialUrl("linkedin", profile.linkedin) && (
                <a href={socialUrl("linkedin", profile.linkedin)} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 font-mono-caps text-[11px] text-muted-foreground hover:text-primary">
                  <Linkedin className="h-3 w-3" /> LinkedIn
                </a>
              )}
            </div>

            {/* follow + like + share */}
            <div className="mt-6 flex flex-wrap items-center gap-4">
              {!isOwner && (
                <FollowButton artistProfile={profile} currentUserId={currentUser?.id} />
              )}
              <LikeButton targetId={id} targetType="artist_profile" userId={currentUser?.id} />
              <ShareButtons url={profileUrl} title={`${profile.display_name} — AFC Artist Profile`} compact />
            </div>
          </div>
        </div>

        {/* bio */}
        {profile.bio && (
          <div className="mt-16 border-t border-border pt-12 grid grid-cols-1 gap-6 md:grid-cols-[160px_1fr]">
            <p className="font-mono-caps text-[11px] text-muted-foreground">Practice</p>
            {/* Collapsed to three lines, matching the 50-word limit now set
                on new bios. Longer statements written before that limit are
                shown behind "Read more" rather than being cut. */}
            <ExpandableText
              text={profile.bio}
              lines={3}
              className="text-lg leading-relaxed"
            />
          </div>
        )}

        {/* seeking */}
        {profile.seeking?.length > 0 && (
          <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-[160px_1fr]">
            <p className="font-mono-caps text-[11px] text-muted-foreground">Seeking</p>
            <div className="flex flex-wrap gap-2">
              {profile.seeking.map((s) => (
                <span key={s} className="font-mono-caps text-[11px] border border-border px-3 py-1.5 text-muted-foreground">{s}</span>
              ))}
              {profile.open_to_commissions && (
                <span className="font-mono-caps text-[11px] border border-primary px-3 py-1.5 text-primary">Open to Commissions</span>
              )}
            </div>
          </div>
        )}

        {/* commission CTA */}
        {!isOwner && profile.open_to_commissions && (
          <div className="mt-10 border border-primary p-6 flex items-center justify-between">
            <div>
              <p className="font-mono-caps text-[11px] text-primary mb-1">Open to Commissions</p>
              <p className="text-sm text-muted-foreground">{profile.display_name} is currently accepting commission enquiries.</p>
            </div>
            <button
              onClick={() => { setInquiryWork(null); setInquiryType("commission"); setShowInquiry(true); }}
              className="shrink-0 flex items-center gap-2 bg-primary px-5 py-3 font-mono-caps text-[11px] text-primary-foreground hover:opacity-80"
            >
              <ShoppingBag className="h-3 w-3" /> Commission Request
            </button>
          </div>
        )}

        {/* CV */}
        {(profile.cv?.statement || profile.cv?.exhibitions?.length > 0 || profile.cv?.education?.length > 0 || profile.cv?.awards?.length > 0) && (
          <div className="mt-16 border-t border-border pt-12 space-y-10">
            <p className="font-mono-caps text-[11px] text-muted-foreground">CV</p>
            {profile.cv.statement && (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-[160px_1fr]">
                <p className="font-mono-caps text-[11px] text-muted-foreground">Statement</p>
                <p className="text-lg leading-relaxed italic">{profile.cv.statement}</p>
              </div>
            )}
            {[["Exhibitions", profile.cv.exhibitions], ["Education", profile.cv.education], ["Awards & Residencies", profile.cv.awards]].map(([label, items]) =>
              items?.length > 0 ? (
                <div key={label} className="grid grid-cols-1 gap-6 md:grid-cols-[160px_1fr]">
                  <p className="font-mono-caps text-[11px] text-muted-foreground">{label}</p>
                  <ul className="space-y-3">
                    {items.map((item, i) => (
                      <li key={i} className="flex gap-6">
                        <span className="font-mono-caps text-[11px] text-muted-foreground w-10 shrink-0">{item.year}</span>
                        <span className="text-sm">{item.title}{item.venue ? <span className="text-muted-foreground"> — {item.venue}</span> : ""}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null
            )}
          </div>
        )}

        {/* portfolio */}
        {profile.portfolio_works?.length > 0 && (
          <div className="mt-16 border-t border-border pt-12">
            <p className="font-mono-caps text-[11px] text-muted-foreground mb-10">Portfolio</p>
            <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-4">
              {/*
                Newest first. The index is NOT reversed with it: `i` is the
                identity used for likes, comments and collected works
                (`<id>-work-<i>`), so reordering it would silently reattach
                every comment to a different artwork.

                The original index is captured first, then the list is
                reversed for display only.
              */}
              {profile.portfolio_works
                .map((work, i) => ({ work, i }))
                .reverse()
                .map(({ work, i }) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-60px" }}
                  transition={{ duration: 0.6 }}
                  data-artwork
                >
                  {work.image_url && (
                    <button
                      type="button"
                      onClick={() => setLightbox({ workIndex: i, start: 0 })}
                      className="relative block w-full mb-5 group cursor-zoom-in"
                      data-artwork
                    >
                      <Image src={work.image_url} alt={work.title} fittingType="fill" className="aspect-[4/5] w-full" />
                      {work.additional_images?.length > 0 && (
                        <span className="absolute top-2 right-2 flex items-center gap-1 bg-background/80 px-1.5 py-1 font-mono-caps text-[9px]">
                          <Images className="h-3 w-3" /> {1 + work.additional_images.length}
                        </span>
                      )}
                    </button>
                  )}
                  {/*
                    Price and Enquire sit on their own line UNDER the title, not
                    in a column beside it. The price is free text ("300 USD per
                    panel"), and a side column that could not shrink grew wider
                    than the card in the four-column grid: it covered the title
                    and ran into the next card. min-w-0 + break-words keep every
                    line inside the card however long it is.
                  */}
                  <div className="min-w-0" data-work-info>
                    <h3 className="break-words font-heading text-2xl tracking-[-0.01em]">{work.title}</h3>
                    <p className="mt-1 break-words font-mono-caps text-[11px] text-muted-foreground">
                      {[work.medium, work.dimensions, work.year].filter(Boolean).join(" · ")}
                    </p>
                    {/* B2: sold stays visible, with no price and no Enquire. */}
                    {isSold(work) && (
                      <span className="mt-3 inline-block border border-muted-foreground px-2 py-1 font-mono-caps text-[10px] text-muted-foreground">
                        {SOLD_LABEL}
                      </span>
                    )}
                    {isForSale(work) && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2" data-work-price>
                        <p className="min-w-0 break-words font-mono-caps text-[11px] text-primary">
                          {work.currency || "USD"} {work.price}
                        </p>
                        <button
                          onClick={() => { setInquiryWork(work); setInquiryType("purchase"); setShowInquiry(true); }}
                          className="inline-flex shrink-0 items-center gap-1 font-mono-caps text-[10px] border border-primary px-2 py-1 text-primary hover:bg-primary hover:text-primary-foreground transition-colors"
                        >
                          <ShoppingBag className="h-3 w-3" /> Enquire
                        </button>
                      </div>
                    )}
                  </div>
                  {/* The description is deliberately NOT shown in the grid.
                      A paragraph under every thumbnail pushed the works apart
                      and made the portfolio hard to scan; it appears beside
                      the picture when the work is opened instead. */}
                  {/* Two rows, not one. In the two-column portfolio grid a
                      single row cannot fit like + collect + comment + four
                      share icons, and without wrapping they overlapped the
                      labels and ran past the card edge. */}
                  {/*
                    Three rows, in order of prominence: the actions that relate
                    to the work itself, then sharing, then comments last.

                    Comments used to sit inline with Like and Collect, which
                    pulled attention away from the artwork — the main focus of
                    the page. Moving the discussion below the actions keeps the
                    work first and the conversation available underneath.
                  */}
                  <div className="mt-4 border-t border-border pt-4">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                      <LikeButton targetId={`${id}-work-${i}`} targetType="portfolio_work" userId={currentUser?.id} />
                      {!isOwner && (
                        <CollectButton userId={currentUser?.id} artistId={id} artistName={profile.display_name} work={work} workRef={`${id}-work-${i}`} />
                      )}
                    </div>
                    {/* Share keeps its own row. Four icons alongside Like and
                        Collect is what overflowed the narrow grid column
                        originally, and that has not changed. */}
                    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3">
                      <ShareButtons url={`${profileUrl}#work-${i}`} title={`${work.title} by ${profile.display_name}`} compact />
                    </div>
                    <div className="mt-3 border-t border-border/50 pt-3">
                      <CommentsSection
                        targetId={`${id}-work-${i}`}
                        targetType="portfolio_work"
                        userId={currentUser?.id}
                        userName={currentUserName}
                        ownerId={profile.user_id}
                        ownerLabel={work.title ? `"${work.title}"` : "your work"}
                      />
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        )}

        {/*
          Comments sit AFTER the portfolio. Above it, the discussion was the
          first thing a visitor met and pushed the artwork — the point of the
          page — below the fold.
        */}
        <div className="mt-16 border-t border-border pt-8">
          <CommentsSection
            targetId={id}
            targetType="artist_profile"
            userId={currentUser?.id}
            userName={currentUserName}
          />
        </div>
      </div>

      {/* B3: articles this artist wrote for AFC Editorial. Nothing renders
          for an artist who has written nothing. */}
      <ArtistWriting name={profile.display_name} />

      {/* Works this member collected from others. Visitors can see it;
          only the owner can remove anything. */}
      <MyCollection userId={profile.user_id} isOwner={isOwner} />

      <SlimFooter />

      {showInquiry && (
        <InquiryModal
          work={inquiryWork}
          artistProfile={profile}
          type={inquiryType}
          onClose={() => setShowInquiry(false)}
        />
      )}

      <AnimatePresence>
        {lightbox && (
          <PortfolioLightbox
            images={[
              profile.portfolio_works[lightbox.workIndex].image_url,
              ...(profile.portfolio_works[lightbox.workIndex].additional_images || []),
            ].filter(Boolean)}
            startIndex={lightbox.start}
            work={profile.portfolio_works[lightbox.workIndex]}
            actions={
              <>
                <LikeButton
                  targetId={`${id}-work-${lightbox.workIndex}`}
                  targetType="portfolio_work"
                  userId={currentUser?.id}
                />
                {/* Hidden on your own work, as everywhere else — you cannot
                    collect a piece you made. */}
                {!isOwner && (
                  <CollectButton
                    userId={currentUser?.id}
                    artistId={id}
                    artistName={profile.display_name}
                    work={profile.portfolio_works[lightbox.workIndex]}
                    workRef={`${id}-work-${lightbox.workIndex}`}
                  />
                )}
                {/* Sharing sits to the right of Like and Collect, so the row
                    reads: what you can do with the work, then where you can
                    send it. */}
                <span className="ml-auto">
                  <ShareButtons
                    url={`${profileUrl}#work-${lightbox.workIndex}`}
                    title={`${profile.portfolio_works[lightbox.workIndex]?.title || "Artwork"} by ${profile.display_name}`}
                    compact
                  />
                </span>
              </>
            }
            comments={
              <CommentsSection
                targetId={`${id}-work-${lightbox.workIndex}`}
                targetType="portfolio_work"
                userId={currentUser?.id}
                userName={currentUserName}
                ownerId={profile.user_id}
                ownerLabel={
                  profile.portfolio_works[lightbox.workIndex]?.title
                    ? `"${profile.portfolio_works[lightbox.workIndex].title}"`
                    : "your work"
                }
              />
            }
            onClose={() => setLightbox(null)}
          />
        )}
      </AnimatePresence>
    </>
  );
}