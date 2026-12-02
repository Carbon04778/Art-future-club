/**
 * Every email the site sends (Batch F): wording, layout, and which kind of
 * email it is. Pure functions — no network — so they can be previewed in
 * Admin and tested.
 *
 * render(kind, data, ctx) → { subject, preheader, html, text, category }
 * ctx: { site, name, prefsUrl, unsubUrl }
 *
 * Every value that comes from a member or a website is escaped.
 */

export const BRAND = {
  bg: "#08080c", card: "#0f0f15", fg: "#f4f3f0", muted: "#9494a8", border: "#2d2d39",
  primary: "#06bcf9", accent: "#eb3373", highlight: "#fcec83",
};

/** Kinds of email, as a person sees them on their email settings page. */
export const CATEGORIES = {
  updates: { label: "Your account and profile", note: "Welcome, profile reviewed, events waiting for your approval.", optIn: false },
  messages: { label: "Messages and inquiries", note: "When someone writes to you or asks about your work.", optIn: false },
  reminders: { label: "Reminders", note: "Finishing your profile, and events waiting for your reply.", optIn: false },
  activity: { label: "Activity summary", note: "New followers, comments and replies, once a week.", optIn: false },
  discovery: { label: "Events and open calls for you", note: "A weekly pick of events, new open calls and deadlines.", optIn: true },
  newsletter: { label: "Newsletter", note: "News from Art Future Club.", optIn: false },
};

const KIND = {
  welcome: "updates", profile_submitted: "updates", profile_approved: "updates", profile_changes: "updates",
  switch_decided: "updates", ai_awaiting: "updates",
  message: "messages", inquiry: "messages",
  start_profile: "reminders", finish_profile: "reminders", ai_reminder: "reminders",
  activity_digest: "activity",
  event_picks: "discovery", open_calls: "discovery",
  newsletter_welcome: "newsletter",
  admin_review: "admin", ai_report: "admin", ai_owner_replied: "admin", ai_no_reply: "admin", ai_failed: "admin",
};
export const categoryOf = (kind) => KIND[kind] || "updates";
/** Sent whenever they happen; everything else at most one a day per person. */
export const URGENT = new Set(["message", "inquiry", "ai_awaiting", "admin_review", "ai_owner_replied", "ai_no_reply", "ai_failed", "ai_report", "profile_approved", "profile_changes", "newsletter_welcome"]);
export const KINDS = Object.keys(KIND);

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = (u, site) => { try { const x = new URL(u, site); return /^https?:$/.test(x.protocol) ? x.href : site; } catch { return site; } };
const day = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "");
const range = (a, b) => (a && b && a !== b ? `${day(a)} – ${day(b)}` : day(a));
const first = (name) => String(name || "").trim().split(/\s+/)[0] || "";
const hi = (name) => (first(name) ? `Hi ${first(name)},` : "Hello,");

/** The content of each email. `p`: paragraphs (plain text, escaped later), `cta`: [label, path]. */
function content(kind, d, ctx) {
  const n = esc(d.name || ""), who = esc(d.from || "A member");
  switch (kind) {
    case "welcome": return { subject: "Welcome to Art Future Club", pre: "Your next step: your profile.", p: [hi(ctx.name), "Welcome to Art Future Club, a global network for artists, galleries, collectors and the people who love art.", "Set up your profile so others can find you. Once you submit it, our team reviews it and it goes live."], cta: ["Set up my profile", "/onboarding"] };
    case "start_profile": return { subject: "Your Art Future Club profile is waiting", pre: "It only takes a few minutes.", p: [hi(ctx.name), "You joined Art Future Club, but you haven't set up your profile yet. A profile lets galleries, collectors and other members find you and your work.", "It only takes a few minutes."], cta: ["Set up my profile", "/onboarding"] };
    case "finish_profile": return { subject: "Finish your profile and go live", pre: "You're nearly there.", p: [hi(ctx.name), `You started your profile${n ? ` “${n}”` : ""} but haven't submitted it yet. Once you submit it, our team reviews it and it goes live on Art Future Club.`], cta: ["Finish my profile", d.kind === "space" ? "/collector-profile" : "/profile/edit"] };
    case "profile_submitted": return { subject: "We've received your profile", pre: "Our team will review it shortly.", p: [hi(ctx.name), `Thank you for submitting${n ? ` “${n}”` : " your profile"}. Our team will review it and let you know when it's live, usually within a few days.`], cta: ["View my profile", d.kind === "space" ? "/collector-profile" : "/profile/edit"] };
    case "profile_approved": return { subject: "Your profile is live on Art Future Club", pre: "Share it with your network.", p: [hi(ctx.name), `Good news:${n ? ` “${n}”` : " your profile"} has been approved and is now live.`, "Share it with your network, and keep it up to date with new work and events."], cta: ["See my profile", d.slug ? `/${d.kind === "space" ? "gallery" : "artists"}/${encodeURIComponent(d.slug)}` : "/"] };
    case "profile_changes": return { subject: "A few changes needed to your profile", pre: "Our team left you a note.", p: [hi(ctx.name), `Thank you for submitting${n ? ` “${n}”` : " your profile"}. Before it goes live, our team asked for a few changes:`, d.note ? `“${d.note}”` : "Please check your profile for what is missing.", "Make the changes and submit it again."], cta: ["Edit my profile", d.kind === "space" ? "/collector-profile" : "/profile/edit"] };
    case "switch_decided": return d.approved
      ? { subject: "Your account type has been changed", pre: `You're now set up as ${d.to || "requested"}.`, p: [hi(ctx.name), `Your request has been approved. Your account is now set up as ${esc(d.to || "requested")}.`], cta: ["Go to my profile", "/profile/edit"] }
      : { subject: "About your account type request", pre: "Our team left you a note.", p: [hi(ctx.name), "Our team reviewed your request to change your account type and couldn't approve it this time.", d.note ? `Their note: “${d.note}”` : ""], cta: ["Contact us", "/about"] };
    case "message": { const c = Number(d.count) || 1; return { subject: c > 1 ? `You have ${c} new messages on Art Future Club` : `New message from ${d.from || "a member"}`, pre: "Reply on Art Future Club.", p: [hi(ctx.name), c > 1 ? `You have ${c} new messages, including one from ${who}.` : `${who} sent you a message on Art Future Club.`, "For your privacy, messages are only shown on the website."], cta: ["Read and reply", "/messages"] }; }
    case "inquiry": return { subject: d.kind === "commission" ? "New commission inquiry" : `New inquiry about “${d.work || "your work"}”`, pre: "Someone is interested in your work.", p: [hi(ctx.name), d.kind === "commission" ? `${esc(d.buyer || "Someone")} would like to discuss a commission with you.` : `${esc(d.buyer || "Someone")} asked about “${esc(d.work || "your work")}”${d.price ? ` (${esc(d.currency || "")} ${esc(d.price)})` : ""}.`, "Reply soon: a quick answer makes a sale more likely."], cta: ["See the inquiry", "/notifications"] };
    case "ai_awaiting": return { subject: "An event is waiting for your approval", pre: "Approve it and it goes live.", p: [hi(ctx.name), `The Art Future Club team prepared “${esc(d.title)}”${d.start ? `, ${range(d.start, d.end)}` : ""}, from your website, for the Events page.`, "Please check it. Once you approve it, it goes live. You can also ask for a change or decline it."], cta: ["Review the event", "/notifications"] };
    case "ai_reminder": return { subject: "Reminder: an event is waiting for your approval", pre: "It won't go live until you approve it.", p: [hi(ctx.name), `“${esc(d.title)}” is still waiting for your approval. It won't appear on the Events page until you approve it.`], cta: ["Review the event", "/notifications"] };
    case "activity_digest": { const l = []; if (d.followers) l.push(`${d.followers} new follower${d.followers > 1 ? "s" : ""}`); if (d.comments) l.push(`${d.comments} new comment${d.comments > 1 ? "s" : ""} on your work`); if (d.replies) l.push(`${d.replies} new repl${d.replies > 1 ? "ies" : "y"} to your posts`); if (d.collected) l.push(`your work was added to ${d.collected} collection${d.collected > 1 ? "s" : ""}`); return { subject: "Your week on Art Future Club", pre: l.join(", "), p: [hi(ctx.name), "Here's what happened this week:", ...l.map((x) => `• ${x[0].toUpperCase()}${x.slice(1)}`)], cta: ["See everything", "/notifications"] }; }
    case "event_picks": return { subject: "Events picked for you this week", pre: (d.events || []).map((e) => e.title).slice(0, 2).join(", "), p: [hi(ctx.name), "Based on who you follow, your interests and your city:"], list: (d.events || []).slice(0, 6).map((e) => [e.title, [range(e.start, e.end), e.venue, e.why].filter(Boolean).join(" · "), e.path]), cta: ["See all events", "/events"] };
    case "open_calls": return { subject: d.closing ? "Open call deadlines this week" : "New open calls on Art Future Club", pre: (d.calls || []).map((c) => c.title).slice(0, 2).join(", "), p: [hi(ctx.name), d.closing ? "These open calls close soon:" : "New opportunities for artists:"], list: (d.calls || []).slice(0, 6).map((c) => [c.title, c.deadline ? `Deadline: ${day(c.deadline)}` : "", c.path]), cta: ["See all open calls", "/open-calls"] };
    case "newsletter_welcome": return { subject: "You're on the Art Future Club list", pre: "Exhibitions, open calls and stories from every chapter.", p: ["Hello,", "Thank you for subscribing to the Art Future Club newsletter. You'll hear about exhibitions, open calls and stories from our chapters around the world.", "If you didn't sign up, you can unsubscribe below."], cta: ["Explore what's on", "/events"] };
    case "admin_review": return { subject: `To review: ${d.name || "a new profile"}`, pre: "Waiting in Approvals.", p: ["Hello,", `“${n || "A profile"}” (${esc(d.type || d.kind || "profile")}) was submitted and is waiting for review.`], cta: ["Open Approvals", "/admin?tab=Approvals"] };
    case "ai_owner_replied": return { subject: `Gallery ${d.answer === "published" ? "approved" : d.answer === "declined" ? "declined" : "asked for a change to"}: ${d.title}`, pre: d.note || "", p: ["Hello,", d.answer === "published" ? `The gallery approved “${esc(d.title)}”. It is now live.` : d.answer === "declined" ? `The gallery declined “${esc(d.title)}”. It won't be published.` : `The gallery asked for a change to “${esc(d.title)}”:`, d.answer === "changes" && d.note ? `“${d.note}”` : ""], cta: ["Open AI Events", "/admin?tab=AI%20Events"] };
    case "ai_no_reply": return { subject: `No reply from the gallery: ${d.title}`, pre: "Waiting 7 days.", p: ["Hello,", `“${esc(d.title)}” has waited ${esc(d.days || 7)} days for the gallery to approve it. You may want to contact them.`], cta: ["Open AI Events", "/admin?tab=AI%20Events"] };
    case "ai_failed": return { subject: "The weekly event check did not finish", pre: "What it found so far is in Admin.", p: ["Hello,", "This week's AI event check stopped before it finished. Drafts it already made are in Admin. You can press Run now to continue."], cta: ["Open AI Events", "/admin?tab=AI%20Events"] };
    default: return { subject: "Art Future Club", pre: "", p: ["Hello,"], cta: ["Visit Art Future Club", "/"] };
  }
}

/** The finished email. */
export function render(kind, data = {}, ctx = {}) {
  const site = (ctx.site || "https://www.artfutureclub.com").replace(/\/+$/, "");
  const c = content(kind, data || {}, ctx);
  const category = categoryOf(kind);
  const ctaUrl = safeUrl(c.cta[1], site);
  // Paragraphs: content() escaped its own member values; the rest is ours.
  const paras = c.p.filter(Boolean).map((t) => esc(t).replace(/&amp;(amp|lt|gt|quot|#39);/g, "&$1;"));
  const list = (c.list || []).map(([t, s, path]) => `<tr><td style="padding:12px 0;border-top:1px solid ${BRAND.border}"><a href="${esc(safeUrl(path, site))}" style="color:${BRAND.fg};font-family:Georgia,'Times New Roman',serif;font-size:18px;text-decoration:none">${esc(t)}</a>${s ? `<div style="color:${BRAND.muted};font-size:13px;margin-top:4px">${esc(s)}</div>` : ""}</td></tr>`).join("");
  const foot = category === "admin"
    ? `You receive this as an Art Future Club admin. Change who gets these in Admin → Emails.`
    : `${ctx.prefsUrl ? `<a href="${esc(ctx.prefsUrl)}" style="color:${BRAND.muted}">Email settings</a> · ` : ""}${ctx.unsubUrl ? `<a href="${esc(ctx.unsubUrl)}" style="color:${BRAND.muted}">Unsubscribe</a>` : ""}`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><title>${esc(c.subject)}</title></head>
<body style="margin:0;padding:0;background:${BRAND.bg}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(c.pre || "")}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.bg}"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 4px 22px"><a href="${esc(site)}"><img src="${esc(site)}/images/email-logo.png" width="37" height="72" alt="Art Future Club" style="display:block;border:0"></a></td></tr>
<tr><td style="background:${BRAND.card};border:1px solid ${BRAND.border};padding:30px 26px;color:${BRAND.fg};font-family:Inter,Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6">
<h1 style="margin:0 0 18px;font-family:Georgia,'Times New Roman',serif;font-weight:500;font-size:26px;line-height:1.2;color:${BRAND.fg}">${esc(c.subject)}</h1>
${paras.map((t) => `<p style="margin:0 0 14px">${t}</p>`).join("\n")}
${list ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 10px">${list}</table>` : ""}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 4px"><tr><td style="background:${BRAND.primary}"><a href="${esc(ctaUrl)}" style="display:inline-block;padding:13px 24px;color:${BRAND.bg};font-family:'Courier New',monospace;font-size:13px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;text-decoration:none">${esc(c.cta[0])}</a></td></tr></table>
</td></tr>
<tr><td style="padding:18px 4px;color:${BRAND.muted};font-family:Inter,Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6">Art Future Club · Radical connectivity<br>${foot}</td></tr>
</table></td></tr></table></body></html>`;
  const un = (t) => String(t).replace(/&(amp|lt|gt|quot|#39);/g, (m, x) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" }[x]));
  const text = [c.subject, "", ...c.p.filter(Boolean).map(un), ...(c.list || []).map(([t, s, path]) => `- ${t}${s ? ` (${s})` : ""}: ${safeUrl(path, site)}`), "", `${c.cta[0]}: ${ctaUrl}`, "", category === "admin" ? "" : `Email settings: ${ctx.prefsUrl || site}`].join("\n");
  return { subject: c.subject, preheader: c.pre || "", html, text, category };
}

/** Example data for previews in Admin → Emails. */
export const SAMPLES = {
  welcome: {}, start_profile: {}, finish_profile: { name: "Ann Lee", kind: "artist" },
  profile_submitted: { name: "Ann Lee", kind: "artist" }, profile_approved: { name: "Ann Lee", kind: "artist", slug: "ann-lee" },
  profile_changes: { name: "Ann Lee", kind: "artist", note: "Please add at least three works and a short bio." },
  switch_decided: { approved: true, to: "Gallery" }, message: { from: "Mia Chen", count: 2 },
  inquiry: { buyer: "Sam Wong", work: "Blue Harbour", price: "1,200", currency: "USD" },
  ai_awaiting: { title: "Quiet Light", start: "2026-12-08", end: "2027-01-15" }, ai_reminder: { title: "Quiet Light" },
  activity_digest: { followers: 3, comments: 1, replies: 2 },
  event_picks: { events: [{ title: "Quiet Light", start: "2026-12-08", end: "2027-01-15", venue: "Example Gallery", why: "You follow Example Gallery", path: "/events" }] },
  open_calls: { calls: [{ title: "Residency 2027", deadline: "2026-12-20", path: "/open-calls" }] },
  newsletter_welcome: {}, admin_review: { name: "Ann Lee", kind: "artist" },
  ai_owner_replied: { title: "Quiet Light", answer: "changes", note: "The end date is 20 January." },
  ai_no_reply: { title: "Quiet Light", days: 7 }, ai_failed: {},
};
