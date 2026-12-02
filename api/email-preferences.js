/**
 * Email settings and unsubscribe, by the private link in every email (Batch F).
 *
 *   GET  ?t=<token>                  → what this person receives
 *   POST ?t=<token>&one-click=1      → unsubscribe from everything (mail apps' button)
 *   POST { t, unsub_all, off, opted_in } → save their choices
 *
 * Anyone with the link can change that one person's choices, and nothing else.
 * The address is shown partly hidden.
 */
import { makeDb } from "./_lib/aiEventsJob.js";
import { CATEGORIES } from "../src/lib/emails.js";

const TOKEN = /^[0-9a-f-]{36}$/i;
const hide = (e) => String(e).replace(/^(.{2})[^@]*(@.*)$/, (_, a, b) => `${a}…${b}`);
const keep = (list) => [...new Set((Array.isArray(list) ? list : []).filter((c) => c in CATEGORIES))];

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const send = (code, body) => { res.statusCode = code; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(body)); };
  const env = process.env;
  const url = (env.VITE_SUPABASE_URL || env.SUPABASE_URL || "").replace(/\/+$/, "");
  if (!url || !env.SUPABASE_SERVICE_ROLE_KEY) return send(503, { error: "Not set up yet." });
  const db = makeDb(url, env.SUPABASE_SERVICE_ROLE_KEY);
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body || {};
  const q = req.query || Object.fromEntries(new URL(req.url, "http://x").searchParams);
  const t = String(q.t || body.t || "");
  if (!TOKEN.test(t)) return send(404, { error: "This link is not valid." });
  try {
    const [p] = await db.get(`email_preference?token=eq.${t}&select=*`);
    if (!p) return send(404, { error: "This link is not valid." });
    const view = (x) => ({ email: hide(x.email), unsub_all: x.unsub_all, off: x.off, opted_in: x.opted_in, categories: CATEGORIES });
    if (req.method === "GET") return send(200, view(p));
    if (req.method !== "POST") return send(405, { error: "Not allowed." });
    const oneClick = "one-click" in q;
    const next = oneClick ? { unsub_all: true } : { unsub_all: !!body.unsub_all, off: keep(body.off), opted_in: keep(body.opted_in).filter((c) => CATEGORIES[c].optIn) };
    const [saved] = await db.update(`email_preference?token=eq.${t}`, { ...next, updated_date: new Date().toISOString() });
    // Unsubscribing from the newsletter takes them off the list Julie downloads too.
    if (saved.unsub_all || (saved.off || []).includes("newsletter")) {
      await db.update(`newsletter_subscriber?email=eq.${encodeURIComponent(saved.email)}`, { consent: false });
    }
    return send(200, view(saved));
  } catch (e) {
    console.error("email-preferences", e?.message);
    return send(500, { error: "Could not save. Please try again." });
  }
}
