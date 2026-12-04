/**
 * Hands one email to the email service. Brevo when BREVO_API_KEY is set (the
 * club already uses Brevo for Supabase's sign-up emails); Resend otherwise.
 *
 *   mailConfig(env) → { provider, key, from, siteUrl } or null when not set up
 *   sendMail(cfg, { to, subject, html, text, headers, key }) → provider's id
 */
export function mailConfig(env) {
  const siteUrl = (env.VITE_SITE_URL || "https://www.artfutureclub.com").replace(/\/+$/, "");
  const from = env.REPORT_FROM_EMAIL || "";
  // Where replies go (optional): e.g. the club's shared inbox.
  const replyTo = env.REPLY_TO_EMAIL || "";
  if (env.BREVO_API_KEY) return { provider: "brevo", key: env.BREVO_API_KEY, from, replyTo, siteUrl };
  if (env.RESEND_API_KEY) return { provider: "resend", key: env.RESEND_API_KEY, from, replyTo, siteUrl };
  return { provider: null, key: "", from, replyTo, siteUrl };
}
export const mailReady = (cfg) => !!(cfg?.key && cfg?.from && cfg?.provider);

/** "Art Future Club <hello@x.com>" → { name, email } */
export function parseFrom(from) {
  const m = /^\s*(?:"?([^"<]*?)"?\s*)?<([^>]+)>\s*$/.exec(from || "");
  return m ? { name: (m[1] || "").trim() || undefined, email: m[2].trim() } : { email: String(from || "").trim() };
}

export async function sendMail(cfg, { to, subject, html, text, headers, key }) {
  const f = cfg.mail || fetch;
  const list = (Array.isArray(to) ? to : [to]).filter(Boolean);
  let r;
  if (cfg.provider === "brevo") {
    r = await f("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": cfg.key, "Content-Type": "application/json", Accept: "application/json" },
      // HTML and a plain-text copy: spam filters expect both.
      body: JSON.stringify({ sender: parseFrom(cfg.from), replyTo: parseFrom(cfg.replyTo || cfg.from), to: list.map((email) => ({ email })), subject, htmlContent: html, ...(text ? { textContent: text } : {}), headers: { ...(headers || {}), ...(key ? { "X-AFC-Key": key } : {}) } }),
      signal: AbortSignal.timeout(20000),
    });
  } else {
    r = await f("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json", ...(key ? { "Idempotency-Key": key } : {}) },
      body: JSON.stringify({ from: cfg.from, reply_to: cfg.replyTo || undefined, to: list, subject, html, text, headers }),
      signal: AbortSignal.timeout(20000),
    });
  }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`Email service ${r.status}: ${body?.message || body?.code || ""}`.slice(0, 200)), { status: r.status });
  return body.messageId || body.id || null;
}
