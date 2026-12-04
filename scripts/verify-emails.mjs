/**
 * Verifies the email automations (Batch F): every email's wording and safety,
 * who gets what, unsubscribe, test mode, the one-a-day limit, reminders and
 * summaries, and who may call the endpoints. No network, no database.
 *
 * Run: npm run verify:emails
 */
import { readFileSync } from "node:fs";
import * as M from "../src/lib/emails.js";
import { blockedBy, daily, drain } from "../api/_lib/mailer.js";
import sendHandler from "../api/email-send.js";
import prefsHandler from "../api/email-preferences.js";

let pass = 0;
const fails = [];
const check = (n, c, d = "") => (c ? pass++ : fails.push(`${n}${d ? ` — ${d}` : ""}`));
const site = "https://www.artfutureclub.com";

/* ---- every email renders, safely */
for (const k of M.KINDS) {
  const m = M.render(k, M.SAMPLES[k] || {}, { site, name: "Julie Petris", prefsUrl: `${site}/email-settings?t=x`, unsubUrl: `${site}/email-settings?t=x&unsubscribe=1` });
  check(`${k}: subject, text and a button`, m.subject && m.text.length > 40 && /<a href="https:\/\/www\.artfutureclub\.com/.test(m.html) && /email-logo\.png/.test(m.html));
  check(`${k}: ${M.categoryOf(k) === "admin" ? "admin footer" : "unsubscribe and settings links"}`, M.categoryOf(k) === "admin" ? /Admin → Emails/.test(m.html) && !/Unsubscribe/.test(m.html) : /Unsubscribe/.test(m.html) && /Email settings/.test(m.html));
  check(`${k}: no leftover placeholders`, !/undefined|null|NaN|\[object/.test(m.html.replace(/<style[\s\S]*?<\/style>/g, "")) && !/undefined|NaN/.test(m.subject));
}
const evil = M.render("profile_changes", { name: '<img src=x onerror=alert(1)>', note: "<script>alert(1)</script> & co" }, { site });
check("member text cannot add HTML", !/<img src=x|<script>/.test(evil.html) && /&lt;script&gt;/.test(evil.html));
check("…and reads correctly as plain text", evil.text.includes("<script>alert(1)</script> & co"));
check("links stay on the site", !/javascript:/.test(M.render("event_picks", { events: [{ title: "A", path: "javascript:alert(1)" }] }, { site }).html));
check("greets by first name", /Hi Julie,/.test(M.render("welcome", {}, { site, name: "Julie Petris" }).html) && /Hello,/.test(M.render("welcome", {}, { site }).html));
check("message count in the subject", /2 new messages/.test(M.render("message", { from: "Mia", count: 2 }, { site }).subject));

/* ---- choices */
const P = (x = {}) => ({ unsub_all: false, off: [], opted_in: [], ...x });
check("unsubscribed: nothing", blockedBy(P({ unsub_all: true }), "message") === "unsubscribed");
check("category turned off: blocked", !!blockedBy(P({ off: ["reminders"] }), "finish_profile") && !blockedBy(P({ off: ["reminders"] }), "message"));
check("opt-in emails only when chosen", !!blockedBy(P(), "event_picks") && !blockedBy(P({ opted_in: ["discovery"] }), "event_picks"));
check("admin emails ignore member choices", !blockedBy(P({ unsub_all: true }), "admin_review"));

/* ---- a small in-memory database */
function memDb(rows = {}) {
  const T = { email_settings: [{ id: true, enabled: true, test_mode: false, test_recipients: ["owner@test.com"], admin_emails: ["julie@afc.com"], profile_reminders: false }], email_outbox: [], email_preference: [], profiles: [], message: [], artist_profile: [], collector_profile: [], ai_event_draft: [], follow: [], forum_reply: [], forum_post: [], comment: [], collected_work: [], event: [], open_call: [], newsletter_subscriber: [], ...rows };
  let n = 0;
  const match = (row, k, v) => {
    if (["select", "order", "limit", "offset", "on_conflict"].includes(k)) return true;
    let m;
    if ((m = /^eq\.(.*)$/.exec(v))) return String(row[k]) === decodeURIComponent(m[1]);
    if ((m = /^neq\.(.*)$/.exec(v))) return String(row[k]) !== m[1];
    if ((m = /^is\.(.*)$/.exec(v))) return m[1] === "null" ? row[k] == null : String(row[k]) === m[1];
    if ((m = /^not\.is\.null$/.exec(v))) return row[k] != null;
    if ((m = /^(lt|lte|gte)\.(.*)$/.exec(v))) { const a = String(row[k] ?? ""), b = decodeURIComponent(m[2]); return m[1] === "lt" ? a < b : m[1] === "lte" ? a <= b : a >= b; }
    if ((m = /^not\.in\.\((.*)\)$/.exec(v))) return !m[1].split(",").includes(row[k]);
    if ((m = /^cs\.\{(.*)\}$/.exec(v))) return (row[k] || []).includes(m[1]);
    if (k === "or") return true;
    return true;
  };
  const q = (s) => { const [t, qs = ""] = s.split("?"); const p = new URLSearchParams(qs); let r = T[t] || []; for (const [k, v] of p) r = r.filter((x) => match(x, k, v)); if (Number(p.get("offset")) > 0) r = []; if (p.get("order")?.startsWith("created_date.desc")) r = [...r].sort((a, b) => String(b.created_date).localeCompare(String(a.created_date))); return [t, r]; };
  return {
    T,
    get: async (s) => structuredClone(q(s)[1]),
    update: async (s, row) => { const [, r] = q(s); r.forEach((x) => Object.assign(x, row)); return structuredClone(r); },
    insert: async (t, row) => { const x = { id: `id${++n}`, ...row }; T[t].push(x); return structuredClone(x); },
    upsert: async (t, row, col, ignore) => {
      const have = T[t].find((x) => x[col] === row[col]);
      if (have) { if (ignore) return null; Object.assign(have, row); return [structuredClone(have)]; }
      const x = { id: `id${++n}`, created_date: new Date().toISOString(), attempts: 0, send_after: new Date(0).toISOString(), off: [], opted_in: [], unsub_all: false, token: `00000000-0000-0000-0000-${String(++n).padStart(12, "0")}`, ...row };
      T[t].push(x); return [structuredClone(x)];
    },
  };
}
const sent = [];
const mail = async (_u, o) => { sent.push(JSON.parse(o.body)); return new Response(JSON.stringify({ id: `p${sent.length}` })); };
const cfg = { provider: "resend", key: "k", from: "AFC <hello@afc.com>", siteUrl: site, mail };
const q = (x) => ({ id: `o${Math.random()}`, status: "queued", attempts: 0, send_after: new Date(0).toISOString(), created_date: new Date().toISOString(), data: {}, ...x });

let db = memDb({ profiles: [{ id: "u1", email: "Ann@x.com", full_name: "Ann Lee" }, { id: "u2", email: "bo@x.com", full_name: "Bo" }] });
db.T.email_outbox.push(q({ kind: "welcome", to_user: "u1" }), q({ kind: "admin_review", to_admins: true, data: { name: "Ann" } }), q({ kind: "newsletter_welcome", to_email: "n@x.com" }));
let r = await drain(db, cfg);
check("sends to the member, admins and subscriber", r.sent === 3 && sent.some((x) => x.to[0] === "ann@x.com" && /Welcome/.test(x.subject)) && sent.some((x) => x.to[0] === "julie@afc.com"));
check("unsubscribe button for mail apps on member emails", !!sent.find((x) => x.to[0] === "ann@x.com").headers?.["List-Unsubscribe"] && !sent.find((x) => x.to[0] === "julie@afc.com").headers);
check("each person gets a private settings link", /email-settings\?t=/.test(sent.find((x) => x.to[0] === "ann@x.com").html));
sent.length = 0;
db.T.email_outbox.push(q({ kind: "finish_profile", to_user: "u1", data: { name: "Ann" } }));
r = await drain(db, cfg);
check("second non-urgent email the same day waits a day", r.later === 1 && sent.length === 0 && db.T.email_outbox.at(-1).send_after > new Date().toISOString());
db.T.email_outbox.push(q({ kind: "inquiry", to_user: "u1", data: { buyer: "Sam", work: "Blue" } }));
await drain(db, cfg);
check("urgent emails are not held back", sent.length === 1 && /Blue/.test(sent[0].subject));
sent.length = 0;
db.T.email_preference.find((p) => p.email === "ann@x.com").unsub_all = true;
db.T.email_outbox.push(q({ kind: "message", to_user: "u1", data: { from: "Bo" } }));
db.T.message.push({ id: "m", recipient_id: "u1", read: false });
await drain(db, cfg);
check("unsubscribed: nothing sent, and why is recorded", sent.length === 0 && db.T.email_outbox.at(-1).reason === "unsubscribed");
db.T.email_outbox.push(q({ kind: "message", to_user: "u2", data: { from: "Ann" } }));
await drain(db, cfg);
check("message already read on the site: not emailed", sent.length === 0 && db.T.email_outbox.at(-1).reason === "already read on the site");
db.T.email_outbox.push(q({ kind: "welcome", to_user: "u2" }));
sent.length = 0;
await drain(db, { ...cfg, confirmed: async (id) => id !== "u2" });
check("account never confirmed (a bot using a stranger's address): not emailed", sent.length === 0 && db.T.email_outbox.at(-1).reason === "email address not confirmed");
db.T.email_outbox.push(q({ kind: "welcome", to_user: "u2", to_email: "bo@x.com" }));
await drain(db, { ...cfg, confirmed: async (id) => id !== "u2" });
check("…also when the email carries the address itself (the welcome)", sent.length === 0 && db.T.email_outbox.at(-1).reason === "email address not confirmed");
db.T.email_outbox.push(q({ kind: "welcome", to_user: "nobody" }));
await drain(db, cfg);
check("no address: skipped, not failed", db.T.email_outbox.at(-1).status === "skipped");

db = memDb({ profiles: [{ id: "u1", email: "ann@x.com" }] });
db.T.email_settings[0].test_mode = true;
db.T.email_outbox.push(q({ kind: "welcome", to_user: "u1" }));
sent.length = 0;
await drain(db, cfg);
check("test mode: goes only to the test address, short [TEST] subject, real recipient named inside", sent.length === 1 && sent[0].to[0] === "owner@test.com" && /^\[TEST\] Welcome/.test(sent[0].subject) && /In real use this goes to: ann@x\.com/.test(sent[0].html) && /In real use this goes to: ann@x\.com/.test(sent[0].text));
db.T.email_settings[0].test_recipients = [];
db.T.email_outbox.push(q({ kind: "inquiry", to_user: "u1" }));
await drain(db, cfg);
check("test mode with no test address: nothing sent", sent.length === 1 && db.T.email_outbox.at(-1).reason === "test mode, no test address");

db = memDb({ profiles: [{ id: "u1", email: "ann@x.com" }] });
db.T.email_settings[0].enabled = false;
db.T.email_outbox.push(q({ kind: "welcome", to_user: "u1", created_date: new Date(Date.now() - 5 * 864e5).toISOString() }), q({ kind: "inquiry", to_user: "u1" }));
sent.length = 0;
r = await drain(db, cfg);
check("sending off: nothing goes out", r.off && sent.length === 0);
check("…and old emails are dropped, not sent in a flood later", db.T.email_outbox[0].status === "skipped" && db.T.email_outbox[1].status === "queued");
db.T.email_settings[0].enabled = true;
check("email service not set up: says so", (await drain(db, { ...cfg, key: "" })).off === true);

db = memDb({ profiles: [{ id: "u1", email: "ann@x.com" }] });
db.T.email_outbox.push(q({ kind: "inquiry", to_user: "u1" }), q({ kind: "inquiry", to_user: "u1", id: "o2" }));
let calls = 0;
await drain(db, { ...cfg, mail: async () => (++calls === 1 ? new Response('{"message":"busy"}', { status: 503 }) : new Response('{"message":"invalid to"}', { status: 422 })) });
check("service busy: tried again later", db.T.email_outbox[0].status === "queued" && db.T.email_outbox[0].attempts === 1);
check("address refused: failed, not retried", db.T.email_outbox[1].status === "failed");
db = memDb({ profiles: [{ id: "u1", email: "ann@x.com" }] });
db.T.email_outbox.push(q({ kind: "inquiry", to_user: "u1" }));
const both = await Promise.all([drain(db, cfg), drain(db, cfg)]);
check("two senders at once: sent once", both[0].sent + both[1].sent === 1);

/* ---- daily reminders and summaries */
const now = Date.parse("2026-12-07T01:00:00Z"); // a Monday
const old = (d) => new Date(now - d * 864e5).toISOString();
db = memDb({
  profiles: [{ id: "a", email: "a@x.com", role: "user", created_date: old(30) }, { id: "b", email: "b@x.com", role: "user", created_date: old(30) }, { id: "c", email: "c@x.com", role: "user", created_date: old(1) }, { id: "ad", email: "ad@x.com", role: "admin", created_date: old(30) }],
  artist_profile: [{ id: "p1", user_id: "b", display_name: "Bo", status: "draft", updated_date: old(10) }],
  collector_profile: [{ id: "g1", user_id: "own", display_name: "G", status: "approved", updated_date: old(50) }],
  ai_event_draft: [{ id: "d1", title: "Show", listing_id: "g1", state: "awaiting_organiser", admin_at: old(8) }],
  follow: [{ follower_id: "x", following_id: "b", created_date: old(2) }, { follower_id: "y", following_id: "b", created_date: old(3) }],
});
let c = await daily(db, { now });
check("never-started reminders stay off until switched on", c.start_profile === 0);
check("unsubmitted draft: finish reminder", c.finish_profile === 1 && db.T.email_outbox.some((x) => x.kind === "finish_profile" && x.to_user === "b"));
check("gallery owner reminded, admins told after 7 days", c.ai_reminder === 1 && c.ai_no_reply === 1 && db.T.email_outbox.some((x) => x.kind === "ai_no_reply" && x.to_admins));
check("Monday: weekly activity summary", c.activity_digest === 1 && db.T.email_outbox.find((x) => x.kind === "activity_digest").data.followers === 2);
c = await daily(db, { now });
check("run twice the same day: nothing repeated", db.T.email_outbox.filter((x) => x.kind === "finish_profile").length === 1 && db.T.email_outbox.filter((x) => x.kind === "ai_no_reply").length === 1);
db.T.email_settings[0].profile_reminders = true;
c = await daily(db, { now });
check("switched on: only accounts with no profile, at least 2 days old, never admins", c.start_profile === 1 && db.T.email_outbox.some((x) => x.kind === "start_profile" && x.to_user === "a"));
db.T.email_outbox.forEach((x) => { x.created_date = old(16); });
c = await daily(db, { now });
check("again after 15 days", c.start_profile === 1);
db.T.email_outbox.forEach((x) => { x.created_date = old(16); });
await daily(db, { now }); db.T.email_outbox.forEach((x) => { x.created_date = old(16); });
c = await daily(db, { now });
check("never more than 3 times", c.start_profile === 0 && db.T.email_outbox.filter((x) => x.kind === "start_profile").length === 3);

/* ---- Brevo (the club's service) */
{
  const { mailConfig, parseFrom, sendMail } = await import("../api/_lib/sendmail.js");
  check("Brevo chosen when its key is set", mailConfig({ BREVO_API_KEY: "b", RESEND_API_KEY: "r", REPORT_FROM_EMAIL: "x" }).provider === "brevo" && mailConfig({ RESEND_API_KEY: "r" }).provider === "resend" && mailConfig({}).provider === null);
  check("sender name and address read", JSON.stringify(parseFrom("Art Future Club <hello@artfutureclub.com>")) === JSON.stringify({ name: "Art Future Club", email: "hello@artfutureclub.com" }) && parseFrom("hello@x.com").email === "hello@x.com");
  let got = null;
  const id = await sendMail({ provider: "brevo", key: "kb", from: "Art Future Club <hello@artfutureclub.com>", mail: async (u, o) => { got = { u, o, b: JSON.parse(o.body) }; return new Response('{"messageId":"<m1@brevo>"}', { status: 201 }); } }, { to: ["a@x.com"], subject: "S", html: "<p>H</p>", text: "H", headers: { "List-Unsubscribe": "<https://x>" }, key: "afc-1" });
  check("Brevo: right address, key header, HTML and plain text, reply-to", got.u === "https://api.brevo.com/v3/smtp/email" && got.o.headers["api-key"] === "kb" && got.b.sender.email === "hello@artfutureclub.com" && got.b.replyTo.email === "hello@artfutureclub.com" && got.b.to[0].email === "a@x.com" && got.b.htmlContent === "<p>H</p>" && got.b.textContent === "H" && got.b.headers["List-Unsubscribe"] === "<https://x>" && id === "<m1@brevo>");
  let e = null; try { await sendMail({ provider: "brevo", key: "kb", from: "a@b.c", mail: async () => new Response('{"code":"unauthorized","message":"Key not found"}', { status: 401 }) }, { to: "a@x.com", subject: "S", html: "h" }); } catch (x) { e = x; }
  check("Brevo refusal reported with its reason", e?.status === 401 && /Key not found/.test(e.message));
}

/* ---- endpoints */
const call = async (h, req) => { const res = { setHeader() {}, end(b) { this.body = JSON.parse(b); } }; await h({ headers: {}, url: "/api/x", query: {}, ...req }, res); return res; };
process.env.CRON_SECRET = "cron-s"; process.env.EMAIL_SECRET = "email-s"; process.env.VITE_SUPABASE_URL = "https://db.test"; process.env.VITE_SUPABASE_ANON_KEY = "a";
const real = globalThis.fetch;
globalThis.fetch = async () => new Response("false");
check("sender: no secret refused", (await call(sendHandler, { method: "POST" })).statusCode === 401);
check("sender: wrong secret refused", (await call(sendHandler, { method: "POST", headers: { authorization: "Bearer nope" } })).statusCode === 401);
check("sender: schedule secret only works for the schedule", (await call(sendHandler, { method: "POST", headers: { authorization: "Bearer cron-s" } })).statusCode === 401);
check("sender: signed-in member refused", (await call(sendHandler, { method: "POST", headers: { authorization: "Bearer member" } })).statusCode === 401);
delete process.env.EMAIL_SECRET;
check("sender: no secret configured is closed, not open", (await call(sendHandler, { method: "POST", headers: { authorization: "Bearer " } })).statusCode === 401);
process.env.SUPABASE_SERVICE_ROLE_KEY = "s";
check("settings link: a made-up link is refused without looking anything up", (await call(prefsHandler, { method: "GET", query: { t: "not-a-token" } })).statusCode === 404);
globalThis.fetch = real;

/* ---- wiring */
const s = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
check("daily schedule at 9am Hong Kong", JSON.parse(s("vercel.json")).crons.some((x) => x.path.startsWith("/api/email-send") && x.schedule === "0 1 * * *"));
check("037 starts with sending off and test mode on", /enabled\s+boolean not null default false/.test(s("supabase/migrations/037_email.sql")) && /test_mode\s+boolean not null default true/.test(s("supabase/migrations/037_email.sql")));
check("038 refuses to run on TEST", /WRONG PROJECT: 038 is for LIVE only/.test(s("supabase/migrations/038_email_schedule.sql")));
check("no secret in browser code", !/RESEND|EMAIL_SECRET|SERVICE_ROLE/.test(s("src/components/AdminEmailsPanel.jsx") + s("src/pages/EmailSettings.jsx") + s("src/lib/emails.js")));

// ---------- Supabase Auth templates (sign-up code, password reset), pasted into the dashboard
{
  const { TEMPLATES } = await import("./build-auth-emails.mjs");
  const file = (n) => { try { return readFileSync(new URL(`../supabase/email-templates/${n}.html`, import.meta.url), "utf8").split("\r\n").join("\n"); } catch { return ""; } };
  const count = (h, v) => h.split(v).length - 1;
  const su = file("confirm-signup"), rp = file("reset-password");
  check("auth templates: files match the builder (run node scripts/build-auth-emails.mjs)", su === TEMPLATES["confirm-signup"].html && rp === TEMPLATES["reset-password"].html);
  check("auth templates: sign-up shows the code once and has no link for it", count(su, "{{ .Token }}") === 1 && !su.includes("{{ .ConfirmationURL }}"));
  check("auth templates: reset has the link (button and copyable)", count(rp, "{{ .ConfirmationURL }}") === 3 && !rp.includes("{{ .Token }}"));
  const vars = (h) => h.match(/\{\{[^}]*\}\}/g) || [];
  check("auth templates: only Supabase's own variables", [su, rp].every((h) => vars(h).every((v) => ["{{ .Token }}", "{{ .ConfirmationURL }}", "{{ .Email }}"].includes(v))));
  check("auth templates: logo from the live site, same colours as club emails", [su, rp].every((h) => h.includes("https://www.artfutureclub.com/images/email-logo.png") && h.includes(M.BRAND.bg) && h.includes(M.BRAND.card)));
  check("auth templates: no unsubscribe link (these are account emails)", [su, rp].every((h) => !/unsubscribe/i.test(h)));
  check("auth templates: no banned or scary wording", [su, rp].every((h) => !/suspend|urgent|verify your account now|click here/i.test(h)));
}

console.log(`verify:emails — ${pass} passed, ${fails.length} failed`);
if (fails.length) { for (const f of fails) console.log("  ✗", f); process.exit(1); }
process.exit(0);
