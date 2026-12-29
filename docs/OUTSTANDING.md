# Outstanding

Running list of open items for the v12 gallery import and the claim path.
Tick things off here as they land. Last updated 2026-12-21.

Julie's change requests (batches A and B) are tracked separately, word for
word, in [CLIENT-REQUESTS.md](CLIENT-REQUESTS.md).

## To do — from the full read-only check of 2026-12-19

Found by a read-only check of the live site (nothing was changed): lint and
verify:all passed (48 groups, 2697 checks, 0 failed); all 1857 sitemap pages
load; real Chrome on 208 live pages, phone and desktop; live data checks; 400
random pictures all load. Full write-up in [CLIENT-REQUESTS.md](CLIENT-REQUESTS.md)
under "Full read-only check, 2026-12-19".

Rules for each item: test on TEST first, dry run before any live data change,
owner's OK before changing live data or pushing.

### First (before Julie looks)
- [x] **1. Bare "USD" on the artwork page.** Fixed 2026-12-28 (v12, not pushed) — priceLabel used. A work marked for sale with no
      price shows "USD" and nothing else (36 works on live). Use `priceLabel`
      from `src/lib/workSale.js` in `src/pages/ArtworkDetail.jsx` (lines ~55 and ~241).
- [x] **7. Failing request on every article page.** Fixed 2026-12-28 (v12, not pushed) for articles:
      slug lookup first. NOT done the way first planned (isUuid) — the mock/test ids are not UUIDs,
      so that would have broken test mode and verify-seo's "old id link" check. The same 400 on UNKNOWN artist/event addresses (findBySlugOrId) remains. `src/pages/ArticleReader.jsx`
      calls `Article.get(slug)` with the readable address first, a 400 error
      ("invalid input syntax for type uuid") on 23/23 article pages before the
      slug lookup works. Only look up by id when `isUuid(slug)` (`src/lib/slugs.js`).
      Same 400 on unknown artist and event addresses (`findBySlugOrId`).
- [ ] **4. "Art, Writing, and Friendship" ends before it starts.** One live
      event (`/events/art-writing-and-friendship`). Show the dates to the owner, then correct.

### Next (live data, dry run + owner's OK each)
- [ ] **5. 189 upcoming events are not on the map.** Many have a good address
      that was never looked up. Place them with the J1 rule (`src/lib/eventPlace.js`),
      same dry-run/plan/commit pattern as `scripts/fix-event-pins.mjs`.
- [ ] **2. Duplicate events.** 12 HK WALLS pairs (2015/2026, all past) and ~5
      others with a "-2" copy: The Ideal: Art Education..., Beyond the
      Ordinary – Contemporary Book Art, Mr. Mena 2015, V3RBO 2026, Active
      Imagination with Dez'Mon Omega Fair. Decide which copy to keep (likes,
      saves and links may point at either).
- [ ] **3. An event titled as a web link:**
      `https://carpenters.art/exhibitions/legenda-molenschot-paris-2026` (Carpenters Workshop Gallery).
- [ ] **6. Pasted website menu as an address:** MKG127 "Shades of
      Transparency" ("ARTISTS EXHIBITIONS ART FAIRS NEWS CONTACT STORE MKG127 1445 Dundas St...").

### Later (polish)
- [ ] **8. SEO titles and headings.** Artists, Galleries, Venues, Events,
      Editorial, Open Calls, Map, About, Terms, Privacy, Cookies... all share
      "Art Future Club — Global Artist Community", in the browser and in the
      server version Google reads. Home, Membership policy and Upgrade have no H1.
- [ ] **9. Hong Kong Cultural Centre** listing carries the Xiqu Centre's SEO
      title ("Xiqu Centre Hong Kong | Cantonese Opera in West Kowloon").
- [ ] **10. Small data gaps.** No map pin: Caviar20, Sarah Bouchard Gallery.
      No photo: christie melville. No works: JoyNess, Mia Nel, Bharat Khemlani.
      Work without a picture: Viktoriya Burgess, "The Draft#1".

### Other open items (carried over)
- [ ] C11 contact exports: only newsletter subscribers can be exported; the
      other exports Julie asked for are not built (only if the owner wants them).
- [ ] C8 AI events: first real live run, the 10-20 gallery trial, the report email sender.
- [ ] D4 slow event images and D5 image in "For you": status not verified.
- [ ] Zoom lightbox has no dialog semantics (screen readers).
- [ ] Rotate the Turnstile secret and EMAIL_SECRET.
- [ ] Open Calls are free since 2026-11-22: remind the owner to run the 031 revert when premium returns.
- [ ] Migration 012 exists only in the live database, not in the repo.
- [ ] J1 follow-up: the 19 events whose address could not be found kept their old pin;
      2 past "online" shows (June–Aug 2026) still have a pin (never on the map).

## Gallery import — `gallery-import-2026-09`

363 rows in the manifest. Import one city at a time:
`node scripts/import-galleries.mjs --commit --city <city>`

| City | Rows | Status |
| --- | --- | --- |
| Bangkok | 25 | **Done** 2026-09-18 — 25 imported, 0 failed |
| Boston | 50 | **Done** 2026-09-18 — 50 imported (12 needed a retry, see below) |
| Los Angeles | 113 | **Done** 2026-09-19 — took four passes, 27 lost to dropped uploads before the retry fix |
| Maine | 50 | **Done** 2026-09-19 — 50 imported, 0 failed, first pass |
| Toronto | 64 | **Done** 2026-09-19 — 64 imported, 0 failed |
| Zurich | 57 | **Done** 2026-09-20 — 48 imported, 0 failed; 9 were added by hand first and correctly skipped |

**The import is complete: 350 of 363 manifest rows are live.** Verified
2026-09-20 across all six cities — every one approved, with a logo that
actually serves (350/350 HEAD-checked), a real slug, and coordinates on all
but one. `collector_profile` went from 168 rows to 503.

Thirteen manifest rows will never import, and that is correct:

- **NEST** — no verified image, so the importer skips it by design.
- **Hauser & Wirth**, **David Zwirner**, **Gagosian** — already on the site as
  unclaimed galleries. Skipped as duplicates rather than creating a second copy.
- **Nine Zurich galleries** added by hand through Add Listing on 2026-09-19,
  before the Zurich run: Galerie Andrea Caratsch, Annemarie Verna Galerie,
  Galerie Bruno Bischofberger, Galerie Eva Presenhuber, Galerie Urs Meile,
  Hauser & Wirth Zürich, Karma International, Mai 36 Galerie, Galerie Mark
  Müller. The name check caught all nine. Note they have disciplines set (the
  panel asks) while the 48 imported Zurich rows do not, and they are not in
  the revert file.
- **Caviar20** (Toronto) imported but has **no coordinates** — the manifest's
  geo field was empty. It will not appear on the map until an address is set.

### Careful with the revert file

`supabase/imports/gallery-import-2026-09.revert.sql` is regenerated on every
run and always lists **all 363 ids, every city** — not just the city that ran.
Pasting it into the SQL editor would remove every imported city.

To undo a single city use the script instead:
`node scripts/import-galleries.mjs --revert --city <city>`

### Fixed: the upload had no retry (2026-09-19)

`uploadImage()` retried nothing while `downloadDrive()` retried four times, so
one dropped TLS connection lost a row. That cost 12 of Boston's 50 and 27 of Los
Angeles's 113, and meant repeated full passes over a city.

Both are now wrapped in a shared `withRetry()` — five attempts for the upload,
six for Drive, linear backoff, and failures labelled so a bare "fetch failed" no
longer hides which step dropped. Maine and Toronto then imported 114 rows across
two cities with **zero** failures, on the same connection.

### Running the script signed the owner out of the live site (2026-09-19)

`supabase-js` declares `signOut(options = { scope: 'global' })`, and the script
called `signOut()` bare. Global scope revokes every refresh token the account
holds **on every device**, so each import run logged the owner out of
artfutureclub.com. Not at once — the access token keeps working until it
expires, so it surfaced up to an hour later, three times in one morning.

Now `signOut({ scope: "local" })`. If it ever recurs, check whether "single
session per user" is enabled in Supabase auth settings; the proper fix then is a
separate service account for scripts rather than the owner's own login.

### Still worth knowing: read the last line, not the counter

Bostons first run ended `Imported 38. Failed 12.` Every failure was
`upload: fetch failed` — a dropped TLS connection to Supabase storage, not a
data problem. Re-running the same command imported all 12 with no failures.

`downloadDrive()` retries four times with a backoff, but `uploadImage()` has
**no retry at all**, so one blip loses the row. Worth adding a retry around the
storage upload. Until then treat a re-run as a normal part of importing a city.

Read the final `Imported N. Failed M.` line, not the progress counter — the
counter only advances on success, so failures stay invisible until the end.

A failed upload leaves no bad row: `uploadImage()` runs before the insert, so
the row is simply never created and the retry picks it up.

Verified after the retry: 50/50 Boston rows present and approved, and all 50
logo URLs actually serving (Bangkoks 25 too).

## Row caps that still truncate silently

`AdminEditListingsPanel` was fixed in migration 021 — it pages server-side with
an exact count, so nothing can hide. Two surfaces with the same shape were left
alone deliberately, to keep that change to one page:

| Where | Cap | Risk today |
| --- | --- | --- |
| `AdminApprovalsPanel.jsx:41-42` | 500 per table | **Now crossed** — 503 collector rows, 3 fall outside. Checked 2026-09-20: the 3 dropped are all approved and both held rows are inside the window, so nothing is hidden *today*. An old draft would be. |
| `Venues.jsx:31` | 400 venue rows | None yet — every imported row is `type: "Gallery"`, which has its own page |

- [ ] **The approvals queue is the one to fix next.** It is the moderation
      review list, it caps at 500 rows per table, and like the old edit panel it
      filters client-side, so past the cap a held profile would be invisible to
      the person meant to review it. `AdminListing.page()` and the
      admin_listings view already exist — it needs the same treatment, filtered
      to `status is distinct from 'approved'`.
- [ ] **Venues** caps at 400 and filters by chapter in the browser. Galleries
      are not affected (they render from `GalleryShowcase`, which has no explicit
      limit), but venue types will cross 400 eventually.

Raising a cap only moves the cliff. The fix in both cases is a count on screen,
so a truncated list cannot look like a complete one.

## Claim path

See `docs/CLAIMING-LISTINGS.md` for how claiming works end to end.

- [ ] **Nineteen imported galleries have no claim address** and so cannot be
      claimed by registering. The manifest had no email for them. Do not guess
      one — `claim_email` decides who can take over the page. Add via the Edit
      Listings panel once known. Final count 2026-09-20, all six cities:

      | City | Missing | Galleries |
      | --- | --- | --- |
      | Bangkok | 6 | VS Gallery, Play Art House, Ming Art Space, Cartel Artspace, Adult Material, 10 10 Art Space |
      | Boston | 6 | Arden Gallery, Christopher Peter Art, Concord Art, Panopticon Gallery, Jules Place, Galatea Fine Art |
      | Maine | 4 | Notch8 Gallery, Sidle House, The Wright Gallery, Triangle Gallery |
      | Toronto | 3 | Galerie de Bellefeuille Toronto, Izzy Gallery, Caviar20 |
      | Los Angeles | 0 | — |
      | Zurich | 0 | — |

      The other 331 carry one, and no address is shared between two unclaimed
      listings, so the `limit 1` in `claim_my_profile()` cannot bite.

- [ ] **A listing cannot be self-claimed if the owner already has a profile.**
      The `not exists` guards in `claim_my_profile()` skip the claim for anyone
      who already owns an artist/collector profile. Those need an admin to
      merge by hand. No tooling for this yet.

## Admin panel audit (2026-09-21)

Every edit form checked for two things: does it open on the listing's real
data, and is its save or delete blocked by RLS on the live database.

| Panel | Opens on real data | Live permission | Note |
| --- | --- | --- | --- |
| Edit Listings | **Was broken** — fixed in `81c1ea8`, not yet deployed | update works | test now demands a work title, which only the full row has |
| Events | Yes (`select *`) | update/delete include admin | capped at 500 |
| Articles | Yes (`select *`) | admin/editor `for all` | capped at 200 |
| Approvals | n/a (actions) | status change allowed for admin by 017's trigger | capped at 500, now crossed |
| Members | n/a (role dropdown) | **works live** — see below | repo says it should not |
| Subscribers | n/a (delete) | **works — 012 is live** | fake row inserted and deleted to prove it |

- [ ] **Deploy the Edit Listings fix.** The blank-template bug is live on the
      site since the 19 September push. Port `81c1ea8` to v11 and push —
      with approval.
- [x] ~~Role protection in the repo is not what the database does~~ —
      recovered verbatim on 2026-09-22 as `023_admin_role_management.sql`:
      the live trigger adds `and not public.is_admin()`, the live
      `profiles_update_own` adds `or public.is_admin()`. Nothing else differed.
- [x] ~~022 type and nullability were inference~~ — verified the same day
      against information_schema: `text`, nullable, no default, both tables.
- [x] ~~Migration 012 may not be applied~~ — it is. Verified live by deleting a
      throwaway subscriber as admin.

Incident during this audit: a probe changed the owner's own role to test the
trigger and could not change it back, locking the account out of admin until
the owner ran the fix in the SQL editor. Lesson recorded: never write to a
column that gates access on a real account as part of a check.

## Repo / database drift

- [x] **Migration 013** recovered from the live database and committed as
      `supabase/migrations/013_claim_profile.sql` (2026-09-18).
- [ ] **Two reconstructed migrations — verify both against the database.**
      Neither could be dumped the way 013 was, because nothing recovers a
      plain ALTER TABLE or a dropped policy after the fact. Both are written to
      be safe to re-run, and both separate evidence from inference in their
      headers. If the database disagrees with either file, trust the database.

      - `012_admin_delete_subscribers.sql` — the real 012. A DELETE policy on
        newsletter_subscriber so an admin can honour an unsubscribe.
        `AdminSubscribersPanel.jsx` names the file and its error message tells
        the admin to run it, so the intent is certain; only the SQL was lost.
        Check with: `select policyname, cmd from pg_policies where tablename =
        'newsletter_subscriber';` — if a DELETE policy is already there under
        another name, this adds a second one (harmless, policies are ORed).

      - `022_claim_email.sql` — the `claim_email` column on both profile
        tables. Provably missing: nothing in the committed migrations creates
        it, while 013 matches on it and both admin panels write it. It was
        never a numbered migration, so it sits at the end rather than claiming
        a number. **A replay from an empty database must run it before 013.**
        The type (`text`) was verified on 2026-09-22; only the index is an
        addition rather than a recovery.

`.env` holds only `VITE_SUPABASE_URL`, the anon key and the admin login — no
service-role key or database password — so dumps have to come from the
dashboard, not from this machine.
