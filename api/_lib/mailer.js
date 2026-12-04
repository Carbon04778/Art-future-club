/**
 * Delivers the email outbox (migration 037) and adds the daily reminders and
 * summaries. Everything goes through deliver(), which applies the master
 * switch, test mode, each person's choices and the one-a-day limit.
 * (_lib: Vercel does not expose this file.)
 */
import { categoryOf, render, URGENT, CATEGORIES } from "../../src/lib/emails.js";
import { recommendEvents } from "../../src/lib/eventSearch.js";
import { chapterFor } from "../../src/lib/aiEvents.js";
import { mailReady, sendMail } from "./sendmail.js";

const DAY = 86_400_000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const iso = (t) => new Date(t).toISOString();

export async function all(db, q) {
  const out = [];
  for (let o = 0; ; o += 1000) {
    const rows = await db.get(`${q}${q.includes("?") ? "&" : "?"}limit=1000&offset=${o}`);
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

/** A person's email choices, made on first use (and its private link token). */
export async function prefsFor(db, email) {
  const e = String(email || "").trim().toLowerCase();
  let [p] = await db.get(`email_preference?email=eq.${encodeURIComponent(e)}&select=*`);
  if (!p) [p] = await db.upsert("email_preference", { email: e }, "email");
  return p;
}

export const prefsLinks = (site, token) => ({ prefsUrl: `${site}/email-settings?t=${token}`, unsubUrl: `${site}/email-settings?t=${token}&unsubscribe=1`, oneClick: `${site}/api/email-preferences?t=${token}&one-click=1` });

/** May this email go to this person? Returns a reason when not. */
export function blockedBy(pref, kind) {
  const cat = categoryOf(kind);
  if (cat === "admin") return null;
  if (pref.unsub_all) return "unsubscribed";
  if ((pref.off || []).includes(cat)) return `turned off ${cat}`;
  if (CATEGORIES[cat]?.optIn && !(pref.opted_in || []).includes(cat)) return `${cat} not chosen`;
  return null;
}

const post = (cfg, m) => sendMail(cfg, m);

/**
 * Sends what is due. Returns counts. Safe to run twice at once: each email is
 * claimed (queued → sending) before it is sent.
 */
export async function drain(db, cfg, limit = 40) {
  const done = { sent: 0, skipped: 0, failed: 0, later: 0 };
  const [s] = await db.get("email_settings?select=*");
  const now = Date.now();
  // While sending is off, old emails are dropped rather than sent in a flood later.
  if (!s?.enabled) {
    await db.update(`email_outbox?status=eq.queued&created_date=lt.${iso(now - 2 * DAY)}`, { status: "skipped", reason: "sending was off" });
    return { ...done, off: true };
  }
  if (!mailReady(cfg)) return { ...done, off: true, reason: "email service not set up" };
  const due = await db.get(`email_outbox?status=eq.queued&send_after=lte.${iso(now)}&select=*&order=send_after&limit=${limit}`);
  const admins = (s.admin_emails || []).filter((e) => EMAIL.test(e));
  for (const row of due) {
    const [mine] = await db.update(`email_outbox?id=eq.${row.id}&status=eq.queued`, { status: "sending", attempts: row.attempts + 1, updated_date: iso(Date.now()) });
    if (!mine) continue;
    const finish = (x) => db.update(`email_outbox?id=eq.${row.id}`, { ...x, updated_date: iso(Date.now()) });
    try {
      let to = [], name = "";
      // Any email tied to an account (even one carrying the address, like the
      // welcome) goes only to accounts whose owner confirmed the address. Bots
      // sign up with strangers' addresses (live, Nov 2026: 130 of 178 never
      // confirmed); emailing those people is what earns spam complaints.
      if (row.to_user && cfg.confirmed && !(await cfg.confirmed(row.to_user))) { await finish({ status: "skipped", reason: "email address not confirmed" }); done.skipped++; continue; }
      if (row.to_admins) to = admins;
      else if (row.to_email) to = [row.to_email];
      else if (row.to_user) {
        const [p] = await db.get(`profiles?id=eq.${row.to_user}&select=email,full_name`);
        if (p?.email) { to = [p.email.toLowerCase()]; name = p.full_name || ""; }
      }
      if (row.to_user && !name) {
        const [p] = await db.get(`profiles?id=eq.${row.to_user}&select=full_name`);
        name = p?.full_name || "";
      }
      to = to.filter((e) => EMAIL.test(e));
      if (!to.length) { await finish({ status: "skipped", reason: row.to_admins ? "no admin email saved" : "no email address" }); done.skipped++; continue; }
      // Messages read on the site before the email went: no need to send.
      if (row.kind === "message" && row.to_user) {
        const unread = await db.get(`message?recipient_id=eq.${row.to_user}&read=eq.false&select=id&limit=1`);
        if (!unread.length) { await finish({ status: "skipped", reason: "already read on the site" }); done.skipped++; continue; }
      }
      let pref = null;
      if (!row.to_admins) {
        pref = await prefsFor(db, to[0]);
        const why = blockedBy(pref, row.kind);
        if (why) { await finish({ status: "skipped", reason: why }); done.skipped++; continue; }
        // At most one non-urgent email a day per person: wait a day, up to three times.
        if (!URGENT.has(row.kind)) {
          const recent = await db.get(`email_outbox?status=eq.sent&sent_to=eq.${encodeURIComponent(to[0])}&sent_at=gte.${iso(now - 20 * 3600_000)}&kind=not.in.(${[...URGENT].join(",")})&select=id&limit=1`);
          if (recent.length) {
            if (row.attempts >= 3) { await finish({ status: "skipped", reason: "too many emails this week" }); done.skipped++; }
            else { await finish({ status: "queued", send_after: iso(now + DAY) }); done.later++; }
            continue;
          }
        }
      }
      const links = pref ? prefsLinks(cfg.siteUrl, pref.token) : {};
      const m = render(row.kind, row.data, { site: cfg.siteUrl, name, ...links });
      let send = to, subject = m.subject;
      if (s.test_mode) {
        send = (s.test_recipients || []).filter((e) => EMAIL.test(e));
        if (!send.length) { await finish({ status: "skipped", reason: "test mode, no test address" }); done.skipped++; continue; }
        subject = `[TEST] ${m.subject}`;
        // Who it was for, inside the email instead of a long subject.
        m.html = m.html.replace("<body style=\"", `<body data-test-for="${to.join(", ").replace(/["<>&]/g, "")}" style="`).replace(/(<td style="background:#0f0f15[^>]*>)/, `$1<p style="margin:0 0 16px;padding:8px 10px;border:1px dashed #9494a8;font-size:13px;color:#9494a8">Test email. In real use this goes to: ${to.join(", ").replace(/["<>&]/g, "")}</p>`);
        m.text = `Test email. In real use this goes to: ${to.join(", ")}\n\n${m.text}`;
      }
      const headers = links.oneClick ? { "List-Unsubscribe": `<${links.oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : undefined;
      const id = await post(cfg, { to: send, subject, html: m.html, text: m.text, headers, key: `afc-${row.id}` });
      await finish({ status: "sent", sent_at: iso(Date.now()), sent_to: to[0], provider_id: id, reason: s.test_mode ? `test: sent to ${send.join(", ")}` : null });
      done.sent++;
    } catch (e) {
      // Not accepted by the service (bad address and the like): do not retry.
      const final = e.status && e.status < 500 && e.status !== 429;
      await finish(final || row.attempts + 1 >= 3
        ? { status: "failed", reason: String(e.message).slice(0, 200) }
        : { status: "queued", send_after: iso(Date.now() + 15 * 60_000 * (row.attempts + 1)), reason: String(e.message).slice(0, 200) });
      done.failed++;
    }
  }
  return done;
}

/** Puts an email in the outbox; a repeated key is ignored. */
export const enqueue = (db, row) => db.upsert("email_outbox", { status: "queued", data: {}, ...row }, "dedupe_key", true);

/** Reminders and summaries, once a day. `today`: the day being run. */
export async function daily(db, { now = Date.now() } = {}) {
  const [s] = await db.get("email_settings?select=*");
  const counts = { start_profile: 0, finish_profile: 0, ai_reminder: 0, ai_no_reply: 0, activity_digest: 0, event_picks: 0, open_calls: 0 };
  const sentBefore = async (kind, user) => db.get(`email_outbox?kind=eq.${kind}&to_user=eq.${user}&select=created_date&order=created_date.desc`);
  // Every 15 days, at most 3 times.
  const due = (rows) => rows.length < 3 && (!rows.length || now - Date.parse(rows[0].created_date) >= 15 * DAY);

  // ---- profiles never started (only once Julie has agreed) and never submitted
  const [users, artists, spaces] = await Promise.all([
    all(db, "profiles?select=id,email,role,created_date&role=neq.admin"),
    all(db, "artist_profile?select=id,user_id,display_name,status,updated_date&user_id=not.is.null"),
    all(db, "collector_profile?select=id,user_id,display_name,type,status,updated_date&user_id=not.is.null"),
  ]);
  const owners = new Set([...artists, ...spaces].map((p) => p.user_id));
  if (s?.profile_reminders) {
    for (const u of users) {
      if (owners.has(u.id) || now - Date.parse(u.created_date) < 2 * DAY) continue;
      const before = await sentBefore("start_profile", u.id);
      if (!due(before)) continue;
      await enqueue(db, { kind: "start_profile", to_user: u.id, dedupe_key: `start:${u.id}:${before.length + 1}` });
      counts.start_profile++;
    }
  }
  for (const p of [...artists.map((a) => ({ ...a, kind: "artist" })), ...spaces.map((c) => ({ ...c, kind: "space" }))]) {
    if (p.status !== "draft" || now - Date.parse(p.updated_date) < 3 * DAY) continue;
    const before = await sentBefore("finish_profile", p.user_id);
    if (!due(before)) continue;
    await enqueue(db, { kind: "finish_profile", to_user: p.user_id, data: { name: p.display_name, kind: p.kind }, dedupe_key: `finish:${p.user_id}:${before.length + 1}` });
    counts.finish_profile++;
  }

  // ---- AI events waiting for a gallery owner
  const waiting = await all(db, "ai_event_draft?state=eq.awaiting_organiser&select=id,title,listing_id,admin_at");
  for (const d of waiting) {
    const days = Math.floor((now - Date.parse(d.admin_at)) / DAY);
    const [l] = await db.get(`collector_profile?id=eq.${d.listing_id}&select=user_id`);
    const stamp = String(d.admin_at).slice(0, 19);
    if (days >= 3 && l?.user_id) { await enqueue(db, { kind: "ai_reminder", to_user: l.user_id, data: { title: d.title }, dedupe_key: `ai_rem:${d.id}:${stamp}` }); counts.ai_reminder++; }
    if (days >= 7) { await enqueue(db, { kind: "ai_no_reply", to_admins: true, data: { title: d.title, days }, dedupe_key: `ai_noreply:${d.id}:${stamp}` }); counts.ai_no_reply++; }
  }

  // ---- weekly, on Mondays: activity summary, event picks, open calls
  if (new Date(now).getUTCDay() === 1) {
    const week = iso(now - 7 * DAY), wk = iso(now).slice(0, 10);
    const [follows, replies, posts, comments, collected] = await Promise.all([
      all(db, `follow?created_date=gte.${week}&select=following_id,follower_id`),
      all(db, `forum_reply?created_date=gte.${week}&select=post_id,author_id`),
      all(db, "forum_post?select=id,author_id"),
      all(db, `comment?created_date=gte.${week}&select=target_id,user_id`),
      all(db, `collected_work?created_date=gte.${week}&select=artist_id,user_id`),
    ]);
    const profIds = new Map();
    for (const p of [...artists, ...spaces]) profIds.set(p.user_id, [...(profIds.get(p.user_id) || []), p.id]);
    const postOwner = new Map(posts.map((p) => [p.id, p.author_id]));
    const tally = new Map();
    const add = (u, k) => { if (!u) return; const t = tally.get(u) || {}; t[k] = (t[k] || 0) + 1; tally.set(u, t); };
    for (const f of follows) if (f.follower_id !== f.following_id) add(f.following_id, "followers");
    for (const r of replies) { const o = postOwner.get(r.post_id); if (o && o !== r.author_id) add(o, "replies"); }
    for (const [u, ids] of profIds) {
      for (const c of comments) if (c.user_id !== u && ids.some((id) => String(c.target_id) === id || String(c.target_id).startsWith(`${id}-`))) add(u, "comments");
      for (const c of collected) if (c.user_id !== u && ids.includes(c.artist_id)) add(u, "collected");
    }
    for (const [u, t] of tally) {
      // Only real accounts (a follow can point at a listing that has none).
      if (!users.some((x) => x.id === u)) continue;
      await enqueue(db, { kind: "activity_digest", to_user: u, data: t, dedupe_key: `digest:${u}:${wk}` });
      counts.activity_digest++;
    }
    // Opted-in only. Few at first, so this stays small.
    const optedIn = await db.get("email_preference?opted_in=cs.{discovery}&unsub_all=is.false&select=email");
    if (optedIn.length) {
      const events = await all(db, `event?select=id,title,slug,venue,chapter,start_date,end_date,organizer_id,organizer_name,description,date_only,event_type&or=(end_date.gte.${iso(now - DAY)},and(end_date.is.null,start_date.gte.${iso(now - DAY)}))`);
      const calls = await all(db, "open_call?select=id,title,slug,deadline,created_date&order=deadline");
      const fresh = calls.filter((c) => c.created_date >= week).map((c) => ({ title: c.title, deadline: c.deadline, path: `/open-calls/${c.slug || c.id}` }));
      const closing = calls.filter((c) => c.deadline && c.deadline >= iso(now).slice(0, 10) && c.deadline <= iso(now + 7 * DAY).slice(0, 10)).map((c) => ({ title: c.title, deadline: c.deadline, path: `/open-calls/${c.slug || c.id}` }));
      for (const { email } of optedIn) {
        const [p] = await db.get(`profiles?email=eq.${encodeURIComponent(email)}&select=id`);
        const fol = p ? await db.get(`follow?follower_id=eq.${p.id}&select=following_id,following_name`) : [];
        const mine = p ? [...artists, ...spaces].filter((x) => x.user_id === p.id) : [];
        const picks = recommendEvents(events, { followedIds: fol.map((f) => f.following_id), followedNames: fol.map((f) => f.following_name), chapter: mine.map((x) => chapterFor(x.based_in)).find(Boolean) || null, interests: [] }, new Date(now), 6);
        if (picks.length) { await enqueue(db, { kind: "event_picks", to_email: email, data: { events: picks.map(({ event: e, why }) => ({ title: e.title, start: e.start_date, end: e.end_date, venue: e.venue, why: why.join(" · "), path: `/events/${e.slug || e.id}` })) }, dedupe_key: `picks:${email}:${wk}` }); counts.event_picks++; }
        if (fresh.length || closing.length) { await enqueue(db, { kind: "open_calls", to_email: email, data: closing.length && !fresh.length ? { closing: true, calls: closing } : { calls: [...fresh, ...closing] }, dedupe_key: `calls:${email}:${wk}` }); counts.open_calls++; }
      }
    }
  }
  return counts;
}

/** A test email of one kind to the test addresses (Admin → Emails). */
export async function sendTest(db, cfg, kind, data) {
  const [s] = await db.get("email_settings?select=*");
  const to = (s?.test_recipients || []).filter((e) => EMAIL.test(e));
  if (!to.length) throw new Error("Save a test email address first.");
  if (!mailReady(cfg)) throw new Error("The email service is not set up yet (BREVO_API_KEY and REPORT_FROM_EMAIL in Vercel).");
  const m = render(kind, data, { site: cfg.siteUrl, name: "Julie", prefsUrl: `${cfg.siteUrl}/email-settings`, unsubUrl: `${cfg.siteUrl}/email-settings` });
  return post(cfg, { to, subject: `[TEST] ${m.subject}`, html: m.html, text: m.text, key: `afc-test-${kind}-${Date.now()}` });
}
