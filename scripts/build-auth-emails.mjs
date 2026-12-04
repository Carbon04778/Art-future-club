/**
 * Builds the Supabase Auth email templates (sign-up code, password reset) in
 * the same design as the club's own emails (src/lib/emails.js).
 *
 * Supabase sends these itself, so they are pasted into the dashboard:
 *   Authentication → Emails → Templates → "Confirm signup" / "Reset password".
 * The {{ .Token }}, {{ .ConfirmationURL }} and {{ .Email }} parts are filled in
 * by Supabase when it sends — leave them exactly as they are.
 *
 *   node scripts/build-auth-emails.mjs          writes supabase/email-templates/
 *   node scripts/build-auth-emails.mjs --check  fails if the files are out of date
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BRAND } from "../src/lib/emails.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(ROOT, "supabase", "email-templates");
const SITE = "https://www.artfutureclub.com";
const SANS = "Inter,Arial,Helvetica,sans-serif";
const SERIF = "Georgia,'Times New Roman',serif";
const MONO = "'Courier New',monospace";

function page({ title, pre, body }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><title>${title}</title></head>
<body style="margin:0;padding:0;background:${BRAND.bg}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${pre}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.bg}"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 4px 22px"><a href="${SITE}"><img src="${SITE}/images/email-logo.png" width="37" height="72" alt="Art Future Club" style="display:block;border:0"></a></td></tr>
<tr><td style="background:${BRAND.card};border:1px solid ${BRAND.border};padding:30px 26px;color:${BRAND.fg};font-family:${SANS};font-size:16px;line-height:1.6">
<h1 style="margin:0 0 18px;font-family:${SERIF};font-weight:500;font-size:26px;line-height:1.2;color:${BRAND.fg}">${title}</h1>
${body}
</td></tr>
<tr><td style="padding:18px 4px;color:${BRAND.muted};font-family:${SANS};font-size:12px;line-height:1.6">Art Future Club · Radical connectivity<br>This email was sent to {{ .Email }} because it was entered on <a href="${SITE}" style="color:${BRAND.muted}">artfutureclub.com</a>.</td></tr>
</table></td></tr></table></body></html>
`;
}

const p = (t) => `<p style="margin:0 0 14px">${t}</p>`;
const small = (t) => `<p style="margin:18px 0 0;color:${BRAND.muted};font-size:13px;line-height:1.6">${t}</p>`;

export const TEMPLATES = {
  "confirm-signup": {
    where: 'Authentication → Emails → Templates → "Confirm signup"',
    subject: "Your Art Future Club code",
    html: page({
      title: "Your sign-up code",
      pre: "Enter this code on the website to finish joining Art Future Club.",
      body: [
        p("Welcome to Art Future Club."),
        p("Enter this code on the website to confirm your email and finish joining:"),
        `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:20px 0 22px"><tr><td style="background:${BRAND.bg};border:1px solid ${BRAND.primary};padding:16px 26px;font-family:${MONO};font-size:32px;font-weight:bold;letter-spacing:8px;color:${BRAND.fg}">{{ .Token }}</td></tr></table>`,
        p("Go back to the sign-up page and type it in. The code only works for a short time, so use it soon."),
        small("Didn't try to join? You can ignore this email. Nothing happens unless the code is used."),
      ].join("\n"),
    }),
  },
  "reset-password": {
    where: 'Authentication → Emails → Templates → "Reset password"',
    subject: "Reset your Art Future Club password",
    html: page({
      title: "Reset your password",
      pre: "Choose a new password for your Art Future Club account.",
      body: [
        p("We received a request to reset the password for your Art Future Club account."),
        p("Click the button below to choose a new one:"),
        `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 4px"><tr><td style="background:${BRAND.primary}"><a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:13px 24px;color:${BRAND.bg};font-family:${MONO};font-size:13px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;text-decoration:none">Choose a new password</a></td></tr></table>`,
        small(`If the button doesn't work, copy this link into your browser:<br><a href="{{ .ConfirmationURL }}" style="color:${BRAND.muted};word-break:break-all">{{ .ConfirmationURL }}</a>`),
        small("Didn't ask for this? You can ignore this email. Your password stays the same."),
      ].join("\n"),
    }),
  },
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const check = process.argv.includes("--check");
  mkdirSync(OUT, { recursive: true });
  let stale = 0;
  for (const [name, t] of Object.entries(TEMPLATES)) {
    const file = join(OUT, `${name}.html`);
    const subjectFile = join(OUT, `${name}.subject.txt`);
    const subject = `${t.subject}\n`;
    if (check) {
      const ok = existsSync(file) && readFileSync(file, "utf8").replace(/\r\n/g, "\n") === t.html && existsSync(subjectFile) && readFileSync(subjectFile, "utf8").replace(/\r\n/g, "\n") === subject;
      if (!ok) { stale++; console.log(`out of date: ${name} (run node scripts/build-auth-emails.mjs)`); }
    } else {
      writeFileSync(file, t.html);
      writeFileSync(subjectFile, subject);
      console.log(`wrote ${name}.html  →  paste into ${t.where}`);
    }
  }
  if (check) { console.log(stale ? `${stale} out of date` : "auth email templates up to date"); process.exit(stale ? 1 : 0); }
}
