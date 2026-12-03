/**
 * Email automations end to end on the TEST project (Batch F): real site
 * actions → outbox → real emails through Brevo, in TEST MODE only (every
 * email goes to the test addresses, marked [TEST]). Then everything removed.
 *   node scripts/e2e-emails.mjs a@x.com,b@x.com      Report: reports/F-emails-e2e.html
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createReport } from "./lib/report.mjs";

const E = Object.fromEntries(readFileSync(".env", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const U = E.COPY_SUPABASE_URL, K = E.COPY_SUPABASE_SERVICE_ROLE_KEY;
if (!/jbcexmconizdqxnfyjba/.test(U)) throw Error("NOT TEST — stopped");
const TO = String(process.argv[2] || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
if (!TO.length) throw Error("give the test addresses");
const secret = randomBytes(24).toString("hex");
Object.assign(process.env, { VITE_SUPABASE_URL: U, VITE_SUPABASE_ANON_KEY: E.COPY_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: K, BREVO_API_KEY: E.BREVO_API_KEY, REPORT_FROM_EMAIL: E.REPORT_FROM_EMAIL, EMAIL_SECRET: secret, VITE_SITE_URL: "https://www.artfutureclub.com" });
delete process.env.RESEND_API_KEY;
const sendHandler = (await import("../api/email-send.js")).default;
const prefsHandler = (await import("../api/email-preferences.js")).default;

const R = createReport("F-emails-e2e", "Email automations — real emails on TEST", `TEST project, test mode: every email went only to ${TO.join(", ")}. Everything created was removed.`);
const H = { apikey: K, Authorization: `Bearer ${K}`, "Content-Type": "application/json", Prefer: "return=representation" };
const rest = async (p, init = {}) => { const r = await fetch(`${U}/rest/v1/${p}`, { ...init, headers: { ...H, ...(init.headers || {}) } }); const t = await r.text(); if (!r.ok) throw Error(`${p}: ${r.status} ${t.slice(0, 200)}`); return t ? JSON.parse(t) : null; };
const admin = (p, init = {}) => fetch(`${U}/auth/v1/admin/${p}`, { ...init, headers: { apikey: K, Authorization: `Bearer ${K}`, "Content-Type": "application/json" } }).then((r) => r.json());
const call = async (h, req) => { const res = { setHeader() {}, end(b) { this.body = JSON.parse(b); } }; await h({ headers: {}, url: "/api/x", query: {}, ...req }, res); return { status: res.statusCode, body: res.body }; };
const sendNow = () => call(sendHandler, { method: "POST", headers: { authorization: `Bearer ${secret}` }, body: {} });
const outbox = () => rest("email_outbox?select=*&order=created_date");
const due = () => rest("email_outbox?status=eq.queued", { method: "PATCH", body: JSON.stringify({ send_after: new Date(Date.now() - 1000).toISOString() }) });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const stamp = Date.now();
const [set0] = await rest("email_settings?select=*");
if ((await rest("email_outbox?select=id")).length) throw Error("TEST outbox not empty — stopped");
const made = { users: [], emails: [] };
try {
  await rest("email_settings?id=eq.true", { method: "PATCH", body: JSON.stringify({ enabled: true, test_mode: true, test_recipients: TO, admin_emails: [TO[0]] }) });
  // ---- accounts: one confirmed member, one sender, one bot-style (never confirmed)
  const mk = async (tag, confirm) => { const email = `afc-email-test-${stamp}-${tag}@example.com`; const u = await admin("users", { method: "POST", body: JSON.stringify({ email, password: randomBytes(10).toString("hex") + "Aa1!", email_confirm: confirm, user_metadata: { full_name: tag === "ann" ? "Ann Test" : "Bo Test" } }) }); if (!u.id) throw Error("user: " + JSON.stringify(u)); made.users.push(u.id); made.emails.push(email); return { id: u.id, email }; };
  const ann = await mk("ann", true), bo = await mk("bo", true), bot = await mk("bot", false);
  await sleep(1500);
  let o = await outbox();
  R.ok("Sign-up", "each new account gets a welcome waiting in the outbox", ["welcome"].every((k) => o.filter((x) => x.kind === k).length === 3), o.map((x) => x.kind).join(","));
  // ---- site actions
  await rest("message", { method: "POST", body: JSON.stringify({ sender_id: bo.id, sender_name: "Bo Test", recipient_id: ann.id, body: "Hello from the test" }) });
  await rest("message", { method: "POST", body: JSON.stringify({ sender_id: bo.id, sender_name: "Bo Test", recipient_id: ann.id, body: "Second message" }) });
  await rest("inquiry", { method: "POST", body: JSON.stringify({ artist_id: "x", artist_user_id: ann.id, artist_name: "Ann Test", work_title: "Blue Harbour (test)", price: "1,200", currency: "USD", buyer_name: "Sam Test", buyer_email: "sam@example.com", message: "Is it available?" }) });
  const [ap] = await rest("artist_profile", { method: "POST", body: JSON.stringify({ user_id: ann.id, display_name: "Ann Test", discipline: "Painting", status: "draft" }) });
  await rest(`artist_profile?id=eq.${ap.id}`, { method: "PATCH", body: JSON.stringify({ status: "pending" }) });
  await sleep(1100);
  await rest(`artist_profile?id=eq.${ap.id}`, { method: "PATCH", body: JSON.stringify({ status: "rejected", review_note: "Please add three works and a short bio (test)." }) });
  await sleep(1100);
  await rest(`artist_profile?id=eq.${ap.id}`, { method: "PATCH", body: JSON.stringify({ status: "approved" }) });
  const nl = `afc-email-test-${stamp}-nl@example.com`; made.emails.push(nl);
  await rest("newsletter_subscriber", { method: "POST", body: JSON.stringify({ email: nl, consent: true, source: "test" }) });
  const [g] = await rest("collector_profile", { method: "POST", body: JSON.stringify({ user_id: bo.id, display_name: `Test Gallery ${stamp}`, type: "Gallery", status: "approved" }) });
  const [d] = await rest("ai_event_draft", { method: "POST", body: JSON.stringify({ listing_id: g.id, title: `Quiet Light (test ${stamp})`, source_url: "https://example.com", match_key: `test ${stamp}`, start_date: "2027-03-01", end_date: "2027-04-01", venue: "Test Gallery" }) });
  await rest(`ai_event_draft?id=eq.${d.id}`, { method: "PATCH", body: JSON.stringify({ state: "awaiting_organiser", admin_at: new Date().toISOString() }) });
  o = await outbox();
  const kinds = o.map((x) => x.kind);
  R.ok("Outbox", "every action queued its email", ["message", "inquiry", "profile_submitted", "admin_review", "profile_changes", "profile_approved", "newsletter_welcome", "ai_awaiting"].every((k) => kinds.includes(k)), kinds.join(", "));
  R.ok("Outbox", "two messages in the same hour: one email, counted", o.filter((x) => x.kind === "message").length === 1 && o.find((x) => x.kind === "message").data.count === 2);
  // ---- send (as the database's 5-minute call would)
  await due();
  const r1 = await sendNow();
  o = await outbox();
  const st = (k, uid) => o.filter((x) => x.kind === k && (!uid || x.to_user === uid));
  R.ok("Sending", "the send call is accepted with the database's secret", r1.status === 200, JSON.stringify(r1.body));
  R.ok("Sending", "bot-style account (never confirmed): no email", st("welcome", bot.id)[0]?.status === "skipped" && st("welcome", bot.id)[0]?.reason === "email address not confirmed");
  const sentNow = o.filter((x) => x.status === "sent");
  R.ok("Sending", "real emails accepted by Brevo, each with Brevo's message id", sentNow.length >= 8 && sentNow.every((x) => x.provider_id), `${sentNow.length} sent: ${sentNow.map((x) => x.kind).join(", ")}`);
  R.ok("Sending", "test mode: each one went only to the test addresses", sentNow.every((x) => (x.reason || "").startsWith(`test: sent to ${TO.join(", ")}`)));
  R.ok("Sending", "one non-urgent email a day: the second waits until tomorrow", o.filter((x) => x.to_user === ann.id && ["welcome", "profile_submitted"].includes(x.kind)).filter((x) => x.status === "queued").length === 1);
  R.ok("Sending", "admin email to the admin list", st("admin_review")[0]?.status === "sent");
  R.ok("Sending", "nothing failed", !o.some((x) => x.status === "failed"), o.filter((x) => x.status === "failed").map((x) => `${x.kind}: ${x.reason}`).join(" | "));
  // ---- unsubscribe by the link in the email
  const [pref] = await rest(`email_preference?email=eq.${encodeURIComponent(ann.email)}&select=*`);
  let p = await call(prefsHandler, { method: "GET", query: { t: pref.token } });
  R.ok("Settings link", "opens this person's settings, address partly hidden", p.status === 200 && /^af…@example\.com$/.test(p.body.email), p.body.email);
  p = await call(prefsHandler, { method: "POST", query: { t: pref.token, "one-click": "1" } });
  R.ok("Settings link", "one-click unsubscribe (the mail app's button) works", p.status === 200 && p.body.unsub_all === true);
  await rest("inquiry", { method: "POST", body: JSON.stringify({ artist_id: "x", artist_user_id: ann.id, buyer_name: "Sam Test", buyer_email: "sam@example.com", work_title: "After unsubscribe", message: "?" }) });
  await due(); await sendNow();
  o = await outbox();
  R.ok("Settings link", "after unsubscribing: nothing more is sent", o.filter((x) => x.kind === "inquiry").at(-1)?.reason === "unsubscribed");
  // ---- switch off
  await rest("email_settings?id=eq.true", { method: "PATCH", body: JSON.stringify({ enabled: false }) });
  await rest("inquiry", { method: "POST", body: JSON.stringify({ artist_id: "x", artist_user_id: bo.id, buyer_name: "Sam Test", buyer_email: "sam@example.com", work_title: "While off", message: "?" }) });
  await due();
  const r3 = await sendNow();
  o = await outbox();
  R.ok("Switch", "sending off: nothing goes out", r3.body.off === true && o.filter((x) => x.kind === "inquiry").at(-1)?.status === "queued");
  // ---- Brevo's own record
  const ev = await fetch(`https://api.brevo.com/v3/smtp/statistics/events?limit=50&days=1&email=${encodeURIComponent(TO[0])}`, { headers: { "api-key": E.BREVO_API_KEY, accept: "application/json" } }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
  const tests = (ev.body.events || []).filter((x) => /\[TEST to /.test(x.subject || ""));
  R.ok("Brevo", "Brevo's own log shows the test emails (information)", true, ev.status === 200 ? `${tests.length} test events for ${TO[0]} so far: ${[...new Set(tests.map((x) => x.event))].join(", ")}` : `log not readable with this key (${ev.status})`);
} catch (e) { R.ok("Whole run", "ran to the end", false, String(e.message).slice(0, 200)); console.error(e); } finally {
  // ---- clean up: only what this test made
  try {
    await rest(`ai_event_draft?title=like.*test%20${stamp}*`, { method: "DELETE" }).catch(() => {});
    await rest(`newsletter_subscriber?email=like.afc-email-test-${stamp}-*`, { method: "DELETE" });
    for (const id of made.users) await fetch(`${U}/auth/v1/admin/users/${id}`, { method: "DELETE", headers: { apikey: K, Authorization: `Bearer ${K}` } });
    await rest("email_outbox?id=not.is.null", { method: "DELETE" });
    await rest(`email_preference?email=like.afc-email-test-${stamp}-*`, { method: "DELETE" });
    for (const t of TO) await rest(`email_preference?email=eq.${encodeURIComponent(t)}`, { method: "DELETE" });
    await rest("email_settings?id=eq.true", { method: "PATCH", body: JSON.stringify({ enabled: set0.enabled, test_mode: set0.test_mode, test_recipients: set0.test_recipients, admin_emails: set0.admin_emails }) });
    const left = { outbox: (await rest("email_outbox?select=id")).length, artists: (await rest(`artist_profile?display_name=eq.Ann%20Test&select=id`)).length, galleries: (await rest(`collector_profile?display_name=eq.Test%20Gallery%20${stamp}&select=id`)).length };
    const [s] = await rest("email_settings?select=enabled,test_mode");
    R.ok("Clean-up", "TEST as before; sending off, test mode on", left.outbox === 0 && left.artists === 0 && left.galleries === 0 && s.enabled === false && s.test_mode === true, JSON.stringify(left));
  } catch (e) { R.ok("Clean-up", "TEST as before", false, String(e.message).slice(0, 200)); }
}
const { passed, total } = R.write({ heading: "TEST project" });
for (const r of R.results) console.log(r.pass ? "PASS" : "FAIL", "|", r.area, "|", r.check, "|", r.detail);
console.log(`${passed}/${total} passed — report: reports/F-emails-e2e.html`);
process.exit(passed === total ? 0 : 1);
