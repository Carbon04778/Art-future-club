# Art Future Club — handover for the next AI / developer

Last updated: **2026-12-07**. Read this first, then `CLAUDE.md` (the owner's rules),
then the doc for whatever you are about to touch (list at the end).

This file holds **no secrets**. Keys live in `.env` (local), Vercel (site) and
Supabase (database vault). Never paste a key into chat, a doc or a commit.

---

## 1. What this is, and who is who

- **Art Future Club** — artfutureclub.com. An international network of artists,
  galleries, venues, collectors and curators, organised in city **chapters**
  (Hong Kong, London, New York, Los Angeles, Bangkok, Milano, Toronto, Zurich,
  Seattle, Taipei). Directory, profiles, events, open calls, editorial, map,
  messages, inquiries, newsletter.
- **Julie** — the client (founder). Sends change requests by WhatsApp; they are
  recorded word for word in `docs/CLIENT-REQUESTS.md`. Based in Hong Kong.
- **Michael** — Julie's partner; reads proposals and quotes.
- **The owner** — the developer you work for. Relays Julie's messages, runs the
  SQL in Supabase, holds the Brevo / Cloudflare / Vercel / Supabase logins, and
  decides when anything is pushed. Writes short messages, often in capitals;
  wants plain-language explanations and a readable test report after every change.

## 2. Standing rules (from the owner — always apply)

1. **Never push to GitHub without asking.** Approval is per push. Committing
   locally is fine. "push" from the owner = approval for that one push.
2. **After any change, prove it runs:** `npm run lint`, the area's
   `npm run verify:<area>`, then `npm run verify:all` (≈10 min: every verify
   script + `vite build`). For UI changes also look at the real page on the TEST
   site. Report what ran and what it printed; quote real output.
3. **Preview and confirm, never guess.** Read before editing. Check live state
   by querying, not by reading code. Dry-run before any bulk write
   (`scripts/import-galleries.mjs` without `--commit` is a dry run). Never invent
   an email, id or SQL function body.
4. **TEST project first**, then live. TEST = `jbcexmconizdqxnfyjba` (DB only, no
   storage). LIVE = `erfrbjkozzqptopjhmav`. Each DB has
   `private.afc_environment` with `name` = `test` / `live`; live-only migrations
   check it and refuse on the wrong project.
5. **No privilege writes on the owner's own account** (a probe once demoted its
   role and could not revert it). Read-only for anything that gates access.
6. Scripts that sign in must sign out with `scope: "local"` (the default is global
   and logs the owner out of their browser).
7. **Never keep data in `.tmp/`** — verify scripts wipe it (284 image backups were
   lost once). Use the session scratchpad for throwaway files, a durable folder
   for anything to keep.
8. Julie's requests: one at a time, logged verbatim in `docs/CLIENT-REQUESTS.md`
   with what was checked and done.
9. Don't put the Turnstile secret anywhere but Supabase; don't change Supabase
   SMTP except sender name/email; don't touch Brevo SMTP keys (they send the
   sign-up codes).

## 3. Code, repos and how a change reaches the live site

- **Work here:** `C:/Users/USER/Downloads/art-future-club-v12/art-future-club`
  (this repo, branch `main`, **no remote**).
- **Deploy copy:** `C:/Users/USER/Downloads/art-future-club-v11/art-future-club`.
  Its `origin` is GitHub `Carbon04778/Art-future-club`; Vercel deploys `main`.
  It has a remote `v12` pointing at this repo.
- **To ship (only after the owner says "push"):**
  ```
  cd ../../art-future-club-v11/art-future-club
  git status                       # must be clean and == origin/main
  git fetch origin
  git fetch v12 main:refs/remotes/v12/main     # named ref — see gotcha below
  git log --oneline <last-pushed-v12-hash>..v12/main
  git cherry-pick <last-pushed-v12-hash>..v12/main
  git diff --stat HEAD v12/main    # must be empty (identical to what was tested)
  npx eslint . --quiet && npm run build
  # scan dist/ for any server secret value from .env (none must appear)
  git push origin main
  ```
  Then wait for the new `assets/index-*.js` on the live home page and check the
  changed pages / endpoints.
- **Last pushed (2026-12-05):** v12 `ac6ec0e` = deploy copy `a9db694`. Next
  range starts at `ac6ec0e`. Always use **v12 hashes** for the range (deploy-copy
  hashes differ).
- **Gotcha:** a second `git fetch` overwrites `FETCH_HEAD`. Cherry-picking from
  `FETCH_HEAD` after fetching origin once tried to replay the whole history. Use
  the named ref `refs/remotes/v12/main`. If a cherry-pick conflicts at "first
  commit", abort — the range is wrong.
- Database changes are **not** deployed by the push: the owner pastes each
  `supabase/migrations/NNN_*.sql` into the Supabase SQL editor (TEST, then live)
  and pastes back the result of the file's final check query. Every migration
  has a `.revert.sql`.

## 4. Stack and where things are

- **Front end:** React + Vite (`src/`), Tailwind. Pages in `src/pages`, admin
  panels in `src/components/Admin*Panel.jsx`. Data access goes through
  `src/api/base44Client.js` → provider `src/api/providers/supabase.js`
  (a `mock.js` provider exists for tests). Entities are mapped to tables there.
- **Server:** Vercel functions in `api/`:
  - `ai-events.js` + `_lib/aiEventsJob.js` — AI events job (Mistral).
  - `email-send.js` + `_lib/mailer.js` + `_lib/sendmail.js` — email sender.
  - `email-preferences.js` — unsubscribe / email settings links.
  - `img.js` (small images), `og-image.js`, `prerender.js`, `sitemap.js`.
- **Database:** Supabase Postgres, RLS everywhere, `SECURITY DEFINER` RPCs,
  triggers, pg_cron + pg_net (email schedule), vault (email secret).
  Migrations `001`–`039` in `supabase/migrations/`.
- **Crons (vercel.json):** AI events Sundays 15:00–22:00 UTC in 8 steps
  (`/api/ai-events?step=start|more…|last`); email daily run 01:00 UTC
  (`/api/email-send?daily=1`). Plus pg_cron `afc-email-send` every 5 minutes on
  live (calls `/api/email-send` only when something is due and sending is on).
- **Services:** Supabase Pro (DB/auth/storage), Vercel Hobby, **Mistral** (AI —
  Claude/OpenAI/Gemini are not sold in Hong Kong), **Brevo** (all email: Supabase
  sign-up codes via SMTP, site emails via API; free plan 300/day), **Cloudflare
  Turnstile** (human check), Google Maps, Google Workspace (domain mailboxes).
- **Env var names** (values never in docs):
  - Local `.env`: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`,
    `SUPABASE_SERVICE_ROLE_KEY` (live), `COPY_SUPABASE_URL` /
    `COPY_SUPABASE_ANON_KEY` / `COPY_SUPABASE_SERVICE_ROLE_KEY` (TEST),
    `AFC_ADMIN_EMAIL` / `AFC_ADMIN_PASSWORD` (admin used by browser tests),
    `VITE_GOOGLE_MAPS_API_KEY`, `MISTRAL_API_KEY`, `BREVO_API_KEY`,
    `REPORT_FROM_EMAIL`. Local `.env` has **no** `EMAIL_SECRET` / `CRON_SECRET`.
  - Vercel (Production): `EMAIL_SECRET`, `REPORT_FROM_EMAIL`
    (`Art Future Club <hello@artfutureclub.com>`), `VITE_TURNSTILE_SITE_KEY`,
    `BREVO_API_KEY`, `CRON_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`,
    `MISTRAL_API_KEY`, `VITE_GOOGLE_MAPS_API_KEY`, plus the Supabase URL/anon key.
    Optional `REPLY_TO_EMAIL` (not set → replies go to the sender, hello@).
- **Local TEST site:** start Vite pointed at TEST, then confirm the served
  provider shows `jbcexmconizdqxnfyjba` before testing:
  `VITE_SUPABASE_URL=$COPY_SUPABASE_URL VITE_SUPABASE_ANON_KEY=$COPY_SUPABASE_ANON_KEY VITE_TURNSTILE_SITE_KEY= npx vite --port 5198 --strictPort`
  Browser tests use `puppeteer-core` with the installed Chrome
  (`C:/Program Files/Google/Chrome/Application/chrome.exe`).

## 5. What has been built (newest first)

Details, dates and Julie's exact words are in `docs/CLIENT-REQUESTS.md`.

### December 2026
- **Full world time zones** (Julie 03/12, "G3"). `src/lib/timeZones.js` +
  `src/components/ZoneOptions.jsx`, used by `EventWhenFields.jsx` (all event
  forms) and the AI draft editor. 429 zones, chapter cities first, "City (UTC+n)"
  labels, old names (Calcutta…) shown by today's names. **Live.**
- **AI events open to all galleries** (Julie 03/12 + 05/12, "G1"). 330 listings
  added on live 2026-12-05 → **485** on the AI list. Migration **039** (trigger
  `afc_ai_auto_source`): a gallery joins the list when published or when a
  published one gets a website; skips social-only links, duplicates by website,
  collectors/curators/advisors/art stores/framers/printers; switched-off ones stay
  off; never blocks saving. **Run on TEST and live.**
- **Supabase auth emails in the club design**: sign-up code (`{{ .Token }}`) and
  password reset (`{{ .ConfirmationURL }}`). Source:
  `supabase/email-templates/*.html`, generated by `scripts/build-auth-emails.mjs`
  (`--check` mode; also checked in `verify:emails`). **Pasted into TEST and live.**
- **Human check (Cloudflare Turnstile)** on sign-in, sign-up (+ OTP resend) and
  forgot-password (`src/components/HumanCheck.jsx`). Site key in Vercel; secret in
  Supabase Auth → Attack Protection (CAPTCHA **on** since 2026-12-04). Reason: bots
  used the forms to send code/reset emails to strangers → Brevo spam complaints.
  Consequence: automated browsers cannot sign in to **live** any more — run
  browser tests on TEST.
- **Email automations ("Batch F", paid).** Migrations **037** (tables
  `email_settings`, `email_outbox`, `email_preference`, `email_enqueue()` and
  triggers) and **038** (pg_cron every 5 min, secret in vault `afc_email_secret`;
  live only). Sender `api/_lib/mailer.js`: master switch, test mode (everything to
  the test addresses, `[TEST]` subject, real recipient named inside), preferences
  and one-click unsubscribe, max one non-urgent email per person per day,
  unconfirmed accounts skipped, "message already read" skipped, retries. Emails:
  welcome; start/finish-profile reminders (~15 days, max 3; *start* only if
  `profile_reminders` on); submitted / approved / needs changes; admin review
  alert; account-type switch; new message; inquiry; AI "awaiting your approval" +
  3-day reminder; owner replied / 7-day no reply; weekly AI report; Monday
  activity digest; opt-in event picks / open calls; newsletter welcome. Designs in
  `src/lib/emails.js`; Admin → **Emails** tab (`AdminEmailsPanel.jsx`); member
  page `/email-settings`. Sender address **hello@artfutureclub.com** via Brevo
  (domain authenticated: SPF, DKIM, DMARC p=none).
- **Admin → Edit Listings shows each claimed listing's account (sign-in) email**,
  searchable by profile name (admin only).
- **AI tuning**: exact copies of live events skipped, reworded titles and twin
  drafts flagged, ended drafts out of the queue, soonest first, 10 event pages
  per gallery.
- **Newsletter (E1/E2)**: visitors without an account can subscribe (was failing
  on RLS); form on every footer, home, About, Events, Open Calls; source recorded.
- **Images**: small event pictures with retry (D4), pictures in "For you" (D5),
  photo on AI drafts (D6, migration 036).
- **Event dates (C10)**: date ranges, Upcoming/Ongoing/Past status, time zones,
  "no specific time" option; shared websites/city matching in AI events.

### November 2026 and earlier (summary)
- **AI events (C8)**, migrations 034–036: weekly read of gallery websites with
  Mistral, drafts with evidence checks (`src/lib/aiEvents.js` drops anything the
  page text doesn't support), admin approval queue, organiser approval for claimed
  listings, weekly report, search and suggestions. Trial mode: while on, "Approve"
  only marks drafts as checked; turning trial off publishes approved events.
- Open Calls (026/031/032/033) — **opened to everyone 2026-11-22**; revert 031 to
  make it premium again (remind the owner).
- **Payments paused** 2026-11-23: every payment prompt hidden via
  `PAYMENTS_ENABLED` in `src/lib/featureLimits.js`; list in
  `docs/PAYMENTS-PAUSED.md`. Don't turn on unless the owner asks.
- Profile switch requests (027), directory (028), collectors (029), event map
  (030), disciplines (025), moderation (017), notifications (018), slugs (019),
  claim path (013/022, `docs/CLAIMING-LISTINGS.md`), gallery import of 350
  galleries (Sept, `docs/OUTSTANDING.md`), SEO (`docs/SEO.md`), About Us team
  (Heidi Mak added Nov/Dec).

## 6. Live state on 2026-12-07 (checked by query)

- **Email:** sending **on**, **test mode on** (all mail goes to the owner's test
  address), profile reminders off. Since 5 Dec: 44 sent, 0 failed, 1 skipped
  (unconfirmed address). Urgent emails left ~3 min after due (max 4) — the 5-minute
  schedule works. Daily run at 01:xx UTC works; Monday digest went out.
- **AI events:** 485 galleries, all active. Sunday 2026-12-06 scheduled run
  checked all 485 for **$0.39**; 84 new drafts waiting for Julie. Trial mode is
  **off** and the schedule is on (checked 2026-12-07): approving a draft
  publishes the event.
- **Auth:** CAPTCHA on; sign-up code and reset emails use the new designs.
- **Galleries/venues:** 502 published (493 with a website).

## 7. Pending — what is still to do

**Owner actions**
1. **Go live with emails:** after reviewing the `[TEST]` emails, Admin → Emails →
   test mode **off**. Before that: send a test of **Message** and **Inquiry**
   (never triggered during the test); add Julie (and others) to **Admin
   addresses**; make sure someone reads hello@artfutureclub.com (replies land there).
   Note: the first "finish your profile" round (33) went out in test mode on 5 Dec
   and counts as sent, so real members get the next one ~20 Dec unless reset.
   After the switch, watch the first real emails go out (outbox query below).
2. **Rotate the Turnstile secret** (it appeared in a screenshot): Cloudflare →
   rotate → Supabase Attack Protection → test login in incognito.
3. **Change the email secret** (the current value was typed in chat): new random
   40+ chars (letters/digits) in Vercel `EMAIL_SECRET` → redeploy → run 038 on live
   with the same value on its `>>>` line → put the placeholder back in the file.

**Waiting on Julie**
4. **Opening hours (G2)**: she wants event times filled from the gallery's opening
   hours. Hours are free text ("Wed–Fri 12–5 pm, Sat 12–3 pm", 434 of 502 have
   them); events have one start/end time. Proposed: an "Opening hours" line on
   exhibitions, prefilled from the gallery, editable (needs a migration). Not
   started — needs the owner/Julie's choice.
5. Who receives admin emails.
6. The 236 accounts created together 45–90 days ago (imported?); gallery
   claim-your-listing invitations (not built — only with Julie's OK).

**Later**
7. Clean up ~130 bot sign-ups (unconfirmed accounts since 18 Nov): dry-run list
   first, owner approval, then delete.
8. Possibly double opt-in for the newsletter.
9. Remind the owner Open Calls is still free (031 revert restores premium).
10. Migration **012** exists only in the live DB (contents unknown) — never write
    a guessed version; ask the owner to dump it.
11. 84 px sideways scroll on one article page — not investigated.

## 8. Useful checks (read-only, service key from `.env`)

```js
// email: settings, outbox by status, anything queued and overdue
GET /rest/v1/email_settings?select=*
GET /rest/v1/email_outbox?select=kind,status,reason,send_after,sent_at&order=created_date.desc&limit=50
// AI: last runs, list size
GET /rest/v1/ai_event_run?select=trigger,status,started_at,finished_at,results&order=started_at.desc&limit=5
GET /rest/v1/ai_event_source?select=active&limit=5000
```
SQL for the 5-minute schedule (owner runs in the live SQL editor):
`cron.job` (job `afc-email-send`), `cron.job_run_details`, `net._http_response`
(status 200 = working, 401 = `EMAIL_SECRET` mismatch), and
`length(decrypted_secret)` from `vault.decrypted_secrets` (never the value).

## 9. Lessons and gotchas

- Bash heredocs mangle backslashes in regexes — write patch scripts to a file
  with the Write tool and run them with node, or use the Edit tool.
- PL/pgSQL variable names must not match column names (`secret` clashed with
  `vault.secrets.secret` in 038 → renamed `email_key`).
- The Supabase SQL editor runs a file as one transaction: one error undoes all of
  it (038 "never ran" when the secret check failed).
- A placeholder check like `'X' = 'X'` is defeated by "replace all" — compare with
  a concatenated literal (`'PASTE_' || 'EMAIL_SECRET_HERE'`).
- Rehearse SQL in PGlite before TEST (`@electric-sql/pglite`; install it in a
  scratch folder). 039 was rehearsed 24/24, including reading all 493 live website
  addresses the same way as `siteKey()` in JS (non-ASCII paths differ, harmless).
- Node/Chrome time-zone lists use old names (Asia/Calcutta) — mapped in
  `timeZones.js`.
- Gmail puts the newsletter welcome in **Promotions** — expected. Account emails
  should reach Primary; if not, make those plainer.
- Brevo: API key needs "Transactional email = All"; it expires 2 Dec 2027 and after
  90 days unused. Free plan 300 emails/day.
- `admin_listings` view, `display_name` values can end in a space — trim before
  comparing.
- Cookie banner can cover buttons in browser tests: click "Reject" or use 1366 px.

## 10. Tests

- `npm run verify:all` — 46 verify scripts + build. Key ones: `verify:emails`
  (116), `verify:ai-events` (229), `verify:event-dates` (317, runs itself in 6
  visitor time zones).
- Browser tests: `scripts/ui-test-*.mjs` (TEST site on :5198), e.g.
  `ui-test-account-emails.mjs`, `ui-test-human-check.mjs` (needs local sites on
  5198 no key, 5199 passing test key `1x00000000000000000000AA`, 5197 failing
  `2x00000000000000000000AB`).
- `scripts/e2e-emails.mjs` — real emails through TEST (16/16 last run).
- Reports land in `reports/*.html` with screenshots.

## 11. Other docs

`CLAUDE.md` (rules) · `docs/CLIENT-REQUESTS.md` (every Julie request, verbatim,
with outcome) · `docs/OUTSTANDING.md` (gallery import, claim path) ·
`docs/CLAIMING-LISTINGS.md` · `docs/PAYMENTS-PAUSED.md` · `docs/SEO.md` ·
`docs/BACKUP-RESTORE.md` · `docs/PHASE-2-SUPABASE.md` · `docs/STRIPE-SETUP.md` ·
`docs/ARTFUTURE-FULL-TEST.md` · `docs/CLIENT-FIXES.md`.
