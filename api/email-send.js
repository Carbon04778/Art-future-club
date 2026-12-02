/**
 * Sends the email outbox (Batch F).
 *
 *   GET  from Vercel's daily schedule (CRON_SECRET): reminders and summaries, then send.
 *   POST from the database every few minutes (EMAIL_SECRET, migration 038): send what is due.
 *   POST from Admin → Emails, signed in as admin: { test: "<kind>" } sends one test email,
 *        { send: true } sends what is due now.
 */
import { timingSafeEqual } from "node:crypto";
import { makeDb } from "./_lib/aiEventsJob.js";
import { daily, drain, sendTest } from "./_lib/mailer.js";
import { mailConfig } from "./_lib/sendmail.js";
import { KINDS, SAMPLES } from "../src/lib/emails.js";

export const config = { maxDuration: 120 };
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };

async function isAdmin(url, anon, token) {
  const r = await fetch(`${url}/rest/v1/rpc/is_admin`, { method: "POST", headers: { apikey: anon, Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(10000) });
  return r.ok && (await r.json()) === true;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const send = (code, body) => { res.statusCode = code; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(body)); };
  const env = process.env;
  const url = (env.VITE_SUPABASE_URL || env.SUPABASE_URL || "").replace(/\/+$/, "");
  const anon = env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || "";
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  try {
    let who = null;
    if (req.method === "GET" && env.CRON_SECRET && token && same(token, env.CRON_SECRET)) who = "schedule";
    else if (req.method === "POST" && env.EMAIL_SECRET && token && same(token, env.EMAIL_SECRET)) who = "database";
    else if (req.method === "POST" && token && url && anon && (await isAdmin(url, anon, token))) who = "admin";
    if (!who) return send(401, { error: "Not allowed." });
    if (!url || !env.SUPABASE_SERVICE_ROLE_KEY) return send(503, { error: "Not set up yet: SUPABASE_SERVICE_ROLE_KEY" });
    const db = makeDb(url, env.SUPABASE_SERVICE_ROLE_KEY);
    const cfg = mailConfig(env);
    // Is this account's email confirmed? Asked of Supabase Auth; unknown = no.
    cfg.confirmed = async (id) => {
      const r = await fetch(`${url}/auth/v1/admin/users/${id}`, { headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` }, signal: AbortSignal.timeout(10000) }).catch(() => null);
      if (!r?.ok) return false;
      const u = await r.json().catch(() => ({}));
      return !!(u.email_confirmed_at || u.confirmed_at);
    };
    let body = req.body;
    if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = {}; } }
    body = body || {};
    if (who === "admin" && body.test) {
      if (!KINDS.includes(body.test)) return send(400, { error: "Unknown email." });
      const id = await sendTest(db, cfg, body.test, SAMPLES[body.test] || {});
      return send(200, { sent: true, id });
    }
    const made = who === "schedule" ? await daily(db) : null;
    // Several rounds, so a busy day is not left waiting for the next call.
    const total = { sent: 0, skipped: 0, failed: 0, later: 0 };
    for (let i = 0; i < 4; i++) {
      const r = await drain(db, cfg);
      for (const k of Object.keys(total)) total[k] += r[k] || 0;
      if (r.off) return send(200, { made, ...total, off: true, reason: r.reason || "sending is off" });
      if (r.sent + r.skipped + r.failed + r.later < 40) break;
    }
    return send(200, { made, ...total });
  } catch (e) {
    console.error("email-send", e?.message);
    return send(500, { error: "Sending hit a problem. It will try again." });
  }
}
