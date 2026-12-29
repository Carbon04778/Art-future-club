# Client requests

Julie's change requests, kept word for word so nothing is lost or reworded.
Worked through **one at a time**: each gets a check of what it touches, a plan,
frontend + backend tests, TEST first, then live with the owner's approval.

Status: **open** · **on hold** (waiting on an answer) · **in progress** · **done**

## Reminders for the owner

- **Payments are PAUSED** (owner, 2026-11-23: "remove every places that ask
  for payemnt for now save all in files till futher notice"). Hidden by one
  switch, `PAYMENTS_ENABLED` in `src/lib/featureLimits.js`; everything hidden
  and how to bring it back is in `docs/PAYMENTS-PAUSED.md`.
- **Open Calls is FREE to view for now** (owner, 2026-11-22: "open that to
  free now", remind later). Made premium-only again by running
  `supabase/migrations/031_open_calls_free.revert.sql` (TEST, then LIVE) —
  no website change needed. Who counts as premium then: admins, active
  subscriptions (20 on 2026-11-22, all set by hand — payments not switched
  on), and Paid Member / Partner galleries/venues (2). Posting stayed
  restricted the whole time. 031 run by the owner on TEST and LIVE
  2026-11-22; live check 12/12 (reports/B9-open-calls-free-live.html):
  logged out sees all 4 open calls on phone and desktop, no Post button;
  admin still sees and can post.

---

## Batch A — received 2026-10-17

### A1. Collector can switch to artist — **done, live 2026-10-29** (v12 2838489 · v11/GitHub dad2849; migration 027 on TEST and LIVE)

> If people sign up as a collector by mistake can we allow them to change their
> profile to be an artist instead. Its happened already a couple times with
> people i asked to test.

### A2. Add chapters from the admin page — **left out for now** (owner, 2026-10-27: to be done and billed separately; Julie's text saved below)

> If I want to add a new chapter how do I do this? Is this something we can add
> to the admin page? I know you mentioned i have to ask you but this seems
> complicated and costly as well. I need to add 3 Chapters now, one is for
> Seattle, one for Cairnes and one for Taiwan. Im concerned every time i have
> to ask

Open: spelling "Cairns"? "Taiwan" or a city (Taipei)? Photo, tagline, about
text and credit for each.

### A3. Multiple disciplines for artists — **done, live 2026-10-27** (v12 4c92dbf · v11/GitHub 9cbbda6; migration 025 on TEST and LIVE)

> When creating a new artist account Under "discipline" can we add multiple
> options here? Similar to how you add what opportunities they are looking for

### A4. Newest article larger on the Editorial page — **done, live 2026-10-27** (v12 532ab9f · v11/GitHub a6c326a; live browser check 13/13)

> On the editorial page, can we show the most recent article preview larger
> than other articles? So full length across an maybe first paragraph then
> (continue reading button)

Questions sent for A1, A3, A4 on 2026-10-17 (featured vs newest, filters,
subtitle vs first paragraph; who can switch, approval, gallery/venue too;
max disciplines, main discipline, same list).

---

## Batch B — received 2026-10-18

### B1. One map with a filter — **done, live 2026-10-19** (v12 b6ea4fd · v11/GitHub 2db58ec)

Built 2026-10-18: one map, filters All / Artists / Galleries / Venues; artists
as one pin per chapter city (every published artist, paged — no 200 cap);
`/gallery-map` redirects to `/map?show=galleries`. Tested in real Chrome on
live data (read-only) 20/20; verify:map 34/34; verify:all passes. After deploy,
checked on the live site with the Google map: counts match the database,
Hong Kong lists 55 artists, and picking a pin then changing filter recovers
(Galleries 479, Venues 19, All 501).

Found while testing, not caused by B1 and not fixed here: on the **Leaflet
fallback** map (used only when Google is unavailable), after picking a pin
the map stays zoomed on it when the filter changes, so the list can read
"0 in view". The old code does exactly the same; the Google map (normal
case) recovers. Worth a separate small fix.

> Can we make the map one map and filter by artist gallery venue or all?

Today (2026-10-18): `/map` stacks two maps — a Google map of galleries and
venues (`SpacesMap`, already filters All / Galleries / Venues) above an older
Leaflet map of artists with one dot per chapter city (`ArtistMap.jsx`).
`/gallery-map` is a third page showing the same gallery/venue map alone.
Artists have no address or coordinates — only a chapter (city) — so they can
only be placed at their city unless they are given a location.

### B2. Sold works stay on the artist page — **done, live 2026-10-19** (v12 b56b3b6 · v11/GitHub 1f13cd7)

> Allow pieces that are bought remain on the artist page saying "purchsed" so
> another button under "available for sale" that says sold….

Built 2026-10-19: a "Sold" tick box under "Available for sale" in the artist
editor, Admin Add Listing and Admin Edit Listings. A sold work stays on the
artist page labelled SOLD, with no price and no Enquire; the lightbox and PDF
say Sold; the directory's "for sale" filter skips it. No database change
(works are JSON). Also fixed: Admin Edit Listings rebuilt each work from a
fixed list and dropped every other field (added_date, now sold) — it now keeps
them. Gallery artworks unchanged (not asked for). Tested: verify:sold 29/29,
real browser on TEST 27/27 (report: reports/B2-sold-works.html), verify:all
passes. Live after deploy (read-only): 13/13 — for-sale works on four real
artists still show price + Enquire, nothing mislabelled, main pages clean.

### B3. Link articles to the writer — **done, live 2026-10-19** (v12 f4e24c8 · v11/GitHub bb49249)

> Hot link connecting written articles to editor + artist page of the writer

Found 2026-10-19: `author_id` is the account that POSTED an article (one admin
account posted 95 for eight writers), so the writer is the typed
`author_name` — typed inconsistently ("Benedetta Barzaghi", "…Barzaghi ",
"Barzaghi Benedetta"). Writers are matched by a name key (case, spaces,
apostrophes and word order ignored); no data changed.

Built: the article byline links to the writer's artist page if they have one
(+ "All articles"), otherwise to a new writer page /editorial/writer/<name>
listing everything they wrote; artist pages get a "Writing" section (none for
non-writers). Tested: verify:writers 29/29; real browser on the real articles
22/22 — every writer's count matches the database (Benedetta 44 across all
spellings, Rachel 36, Pranavi 12, Saskia 11, Julie 10, Nicola 1, Erynne 1);
verify:all passes. Report: reports/B3-writer-links.html. Live after deploy:
the same browser test 22/22.

Follow-up (not a fault): link previews and search engines see writer pages
with the general site title, because the bot pre-render (vercel.json
`/:section/:segment`) only covers one-level addresses. Articles are
unaffected. Writers with no artist page have no photo or bio to show.

### B4. Headings inside article text — **done, live 2026-10-19** (v12 18fbd04 · v11/GitHub ffe0a51)

> When uploading the editorials, i would like to be able to add headers in the
> text so slightly larger and bold text to distinguish from the main body.

Built 2026-10-19: a paragraph starting with "## " is a heading (larger, bold);
an "+ Add heading" button in the editor starts one at the cursor, with a hint
under the text box. Only that explicit marker counts — 144 short lines
(addresses, dates, credits) must never be guessed into headings. Images are
never placed between a heading and its paragraph; reading time and the
crawler copy ignore the marker; a bare "##" left empty is dropped. Tested:
verify:headings 26/26; all 115 live articles render byte-for-byte as before
(old vs new component); real browser on TEST 17/17 (wrote and published an
article through the editor); verify:all passes. Report:
reports/B4-article-headings.html. Live after deploy 13/13: eight recent
articles unchanged (paragraph counts match the database, no headings, no
"##"); a REAL sign-in through the live login page, the editor opened, Add
heading worked, then Cancel — 118 articles before and after, nothing saved.

Follow-up seen while testing (pre-existing, not B4): on an article with no
cover image the category tag sits on the "Back to Editorial" line.

### B5. Article gallery as a one-at-a-time slider — **done, live 2026-10-20** (v12 3cbe32e · v11/GitHub e3694cd)

> The Gallery in the middle of the editorials, can this be a single image that
> you scroll through to the next image because right now it looks very
> unprofessional the way its set up.

Built 2026-10-20: a gallery of 2+ images is a slider — one image at a time,
shown whole, arrows on the image, swipe, keyboard ← → (the gallery takes
focus), caption + "2 / 6" + dots. A single gallery image is unchanged. On the
existing Embla carousel. 73 of 115 live articles get a slider.

Also fixed (pre-existing): the editor's "full width" tick was ignored —
ArticleBody dropped `full` when reading images. 4 articles had 7 images
ticked; they now show full width as intended.

Tested: verify:gallery 18/18; all 115 live articles keep every word and
every image (73 slider, 4 full-width fixed, 38 byte-for-byte unchanged);
real browser on real articles 18/18 incl. arrows, wrap-round, keyboard,
dots, swipe, phone, full width, single image; before/after screenshots;
verify:all passes (30 scripts). Report: reports/B5-article-gallery.html.
Live after deploy: the same browser checks 17/17.

### B6. Save editorials as drafts — **done, live 2026-10-31** (v12 3899019 · v11/GitHub 4156533)

> We need a save function in Editorials so we can go back to them and complete
> later

### B7. Map counts wrong, and events missing from the map — **events on the map: done, live 2026-10-30** (v12 d553eb6 · v11/GitHub ef210cc; migration 030 on TEST and LIVE). Counts: Julie checking

> The map function still seems to have some issues and one thing still
> missing. It says only 56 artists in hong kong for example however there is
> more than that, similar with the galleries and venues. For the missing part,
> we had asked that events also be added to the "map" search.

Note: see "Row caps that still truncate silently" in OUTSTANDING.md — a likely
cause of the low counts. Closely tied to B1; plan them together.

Checked live 2026-10-18 (read-only):
- Artists: 77 rows in total — 65 approved (public), 12 drafts. Hong Kong: 58 by
  chapter (55 approved + 3 drafts), 59 counting `based_in`. The map shows 55,
  which is every *published* HK artist. So the map is right about what is
  published; the gap is drafts awaiting approval and artists not yet on the
  site. Confirm with Julie which artists she expected to see.
- The artist map loads only the newest 200 artists (`ArtistMap.jsx:32`). Not
  biting yet (77 rows) but will once the site passes 200 — fix with B1.
- Galleries + venues: 500 approved, 498 have coordinates and appear; 2 do not.
- Events: 163, with `venue`/`address` text but no coordinates — they would need
  geocoding to go on the map.

Planned 2026-10-20, then skipped: add geo_lat/geo_lng to event (additive,
TEST first); fill them from the matching gallery listing's pin where the venue
is already on the site, else the existing geocodeAddress lookup; geocode on
save in both event forms; an "Events" map filter, upcoming events only.
Counts: nothing to build — tell Julie the map shows every published HK artist
(55); 3 more are drafts; ask which others she expected.

### B8. Create galleries and venues from a CSV file — **answered 2026-10-27; needs her CSV export**

> Is it possible to create the galleries & Venues using a CSV file and
> populating (no image just the field text data) this would save us so much
> time for the other chapters. We have fully focused on hong kong and it takes
> a long time to do one by one. You now helped me with the list i sent however
> I still have to finish NY & Londo and this is a lot, doing one by one seems
> like it is not necessary when we have tools like CSV files.

Planned 2026-10-20, then skipped: Admin → "Import CSV" — template download,
upload with a row-by-row preview (ready / already on site / problem), create
live unclaimed listings with map pins looked up and links cleaned, "Undo this
import". No database change. Open questions: Julie's real column headings;
leave claim_email out (a wrong one hands a listing to the wrong person);
Julie runs it herself from the admin panel.

### B9. Open Calls for premium members only — **done, live 2026-10-28** (v12 901bae6 · v11/GitHub d7a0a86; migration 026 on TEST and LIVE; live check 5/5)

> Open Calls is only open to view by premium users- artists and collectors can
> view and respond if premium and Galleries can list or add to this section)

### B10. A Collectors page — **done, live 2026-10-30** (v12 a1234ad · v11/GitHub 852d77a; migration 029 on TEST and LIVE)

> Need a "collectors" page, this is the collectors profile, on here they can
> write a bio and they have a section where the can "collect" ther favorite
> work. Only collectors can see other collectors as well as premium users

### B11. A "Directory" (was "Yellow Pages") — **done, live 2026-10-29** (v12 d560e3a · v11/GitHub 2e0a399; migration 028 on TEST and LIVE)

> Need to add the "Yellow Pages" page, Similar to venus this is where we can
> list places of interest like art stores, framers, printers etc. They only
> need a profile image and a bio (along with social media website address etc
> basic info) no need to upload photos at this point.

### B12. Admin counts for galleries, venues, collectors — **done, live**

> In the admin panel where it says how many artists, can we also add how many
> Galleries, Venues, Collectors so we have that data easily accessible?

Built 2026-10-20: Galleries, Venues and Collectors cards beside Artists, each
an exact database count with "N not published" when there are drafts (drafts
members have not submitted — so Approvals can still be empty). Artists now
counts exactly too (it read a list capped at 200). Tested with a real sign-in
on live data (read-only): every card equals the database (77 / 483 / 19 / 3);
verify:all passes. Report: reports/B12-admin-counts.html.

Follow-up (pre-existing): on a phone the admin page scrolls 877px sideways —
the row of 12 tabs does not wrap. Same before and after B12.

### B13. Clean up Instagram and website links — **done, live**

> When entering instagram links if people add @ or www. It cannot be accepted.
> Lots of links do not work now because they were entered incorrectly. I had to
> go back and edit every artist because of this issue. I am hoping the galleries
> do not have the same problem however I believe they do as they were all
> uploaded as links

Built 2026-10-20/21. Julie was right about galleries. Seen on the live site:
- every gallery page linked Instagram as
  `instagram.com/https://www.instagram.com/…` (452 of 460 are saved as full
  URLs; the page glued instagram.com/ in front again);
- a website saved as `www.evaku.hk` linked back into our own site;
- artist TikTok links lacked the `@` TikTok needs;
- the website boxes were strict "URL" fields, so the browser refused `www.`.

Fix: every page reads links through one set of rules (`src/lib/links.js`):
handle, `@handle`, full URL, `www.` and bare `anna.com` all work. This repairs
every saved link at once **without rewriting anyone's data**. 1,229 of the
1,241 saved values now link correctly. Forms accept `www.` and tidy only what
is wrong on save (`@` dropped, `https://` added); a value already right is kept
byte-for-byte. Google's copy (`api/prerender.js`, SEO tags) uses the same rules.

Needs a person (12 values that are not links, shown as no link rather than a
broken one): Tonnae instagram "tonnaeart @tonnaekwong"; amisifrncn instagram
"Infinity créative. 1", twitter "Jay-Z lokonga", tiktok "Infinity créative ∆",
linkedin "https://www linkea .tech"; Elysee ipenda instagram "Elysee ipenda";
Pranavi Halai twitter/tiktok "n/a"; Shanti Satyan tiktok "none"; waiszecb
linkedin with spaces; galleries "AF Projects/Louise Alexander Gallery" and
"induction gallery" (gallery name in the website box); Hauser & Wirth Zürich
(an email in the Instagram box).

Not changed (outside B13): event, open-call and exhibition "external link"
boxes are still strict URL fields.

Tests: verify:links (926 checks, in verify:all), and a real-Chrome run over
every published artist with a link plus galleries (live data, read-only) and
real saves through the forms on TEST, put back afterwards. Report:
reports/B13-links.html.

### B14. Profile photo can't be adjusted — **done, live**

> People are having difficulty uploading their profile images. They are not
> able to adjust the view still. You were going to add parameters before but
> also allow for adjusting but they said they still cannot adjust.

Built 2026-10-21. Cause: the artist's own form and the gallery owner's form
had a bare file picker — no adjusting at all. Only the collector and admin
forms could crop.

Fix: one picker (`src/components/ProfilePhotoPicker.jsx`) on the artist,
gallery and collector forms: choose a photo, drag it into place and zoom, with
the circle the profile shows drawn over it; the round preview shows the result;
"Adjust current photo" re-opens a photo already uploaded (no need to find the
file again); Cancel keeps the old one. Uploading on save is unchanged (WebP).
Admin forms already had the cropper and are unchanged.

Tests: verify:photo (30 checks, in verify:all), and real Chrome with a real
sign-in (TEST, nothing saved): dragging provably moves the crop, zoom works,
phone fits, Cancel works, re-adjusting an uploaded photo works, a photo that
can't be fetched says so. 22/22. Report: reports/B14-profile-photo.html.

---

## Also open from earlier

- Draft article slug `osaze/akil/stigler`: fix is live in code (0ce6b0b);
  the one-row data repair has not been run in live yet. Its SQL file was in
  `.tmp/` and was deleted on 2026-10-18 (see below) — needs writing again.
- 2026-10-18: a `verify:all` run deleted `.tmp/` (two test scripts removed
  the whole folder; fixed in 053c449). Lost: the WebP migration manifest, all
  batch apply/undo SQL, and the only local backup of the **284 originals that
  were converted in place** (fake `.webp` files). The site is unaffected and
  shows WebP versions of those images. The other 687 originals are still in
  Supabase storage, so undo for those can be rebuilt from storage if needed.
- 9 empty (zero-byte) image files need re-uploading by an editor: Lily
  Stockman article ×7, "Heart to Hart", Richard Crosbie closing image.

## B12–B14 live — 2026-10-21

Pushed as 5d7d2b9 (v11; lint, verify:links 926, verify:photo 30,
verify:adminpanel 127 and verify:all passed there first). Real Chrome on the
live site after the deploy: B12 admin counts 18/18 (real sign-in, read-only);
B13 links 11/11 — 163 profile pages, all 356 links as expected, none broken;
B14 photo adjusting 14/14 (real sign-in; chosen, dragged, zoomed, cancelled —
nothing saved, confirmed no profile created). Google's copy checked as
Googlebot: Eva Ku now gives https://www.evaku.hk/, Loyal its website.

## Julie's answers — received 2026-10-27 (her words)

**A1. Switching profile type**
- Who: "This should be for anyone who signed up to an account by mistake I think."
- Approval: "It should be sent to the approval que"
- Who switches: "They should be able to do it from their profile"
- Other way round (artist → collector): "Yes"

**A3. Disciplines**
- Maximum: "unlimited"
- Main discipline: "Sure that works"
- List: "This listing is ok for now, no one has requested anything different"

**A4. Newest article larger**
- Order: "The newest article should always be first then featured can follow."
- Filters/search: "Only on the main page"
- Preview text: "Subtitle is probably enough."

**B7. Map counts**
- "OK Let me double check maybe its because I am seeing all even if not published?"

**B8. CSV import**
- Columns: "Yes, its the same i sent you before that you used to create the ones for
  boston maine etc. Its currently a google doc but i can export to a csv. Do you
  still have access?"
  (We have the 363 listings that import produced, in
  supabase/imports/gallery-import-2026-09/manifest.json, but not her original
  sheet or its exact column headings. Ask her for the CSV export.)
- No claim email in bulk imports: "Yes thanks."

**B9. Open Calls premium only**
- Premium: "Anyone in a paid plan or that I have manually marked as a premium
  member since we have not yet activated payments"
- Non-premium sees: "When the click on that page it will just say “Upgrade to
  view” and maybe a prompt button to click on to upgrade."
- Galleries posting: "Galleries need to be paid/partner to post"
- Logged out: "Logged out visitors can see all non premium features right now as
  we want to encourage people to join we main change this in the future."

**B10. Collectors page**
- Collections: "Currently Artists and Galleries can “collect” but I am not sure
  what it looks like from a collectors profile. If they can create different
  collections, that would be ideal. Like in pinterest."
- Which works: "Both as it is a virtual collection"
- Visibility (non-premium artists/galleries can't see collectors): "Yes thats
  correct. We want to keep collectors as private as possible."
- Private profile: "Yes"

**B11. Directory**
- Categories: "art stores, framers and printers would be the start"
- Claiming: "Businesses should be able to claim their account as well this make
  less admin for us in the future"
- Map and cities: "Yes ideally"
- Name: "Directory would be great thank you!"

**A2. Chapters — NOT to build now** (owner 2026-10-27: later, billed
separately). Kept so nothing is lost: "Cairns" confirmed; third chapter is
"Taipei". Taglines and about text as she sent them:
- Cairns: "Tropical North Australia, where reef culture meets creative
  practice." About: "Cairns sits in tropical Far North Queensland, where the
  Great Barrier Reef, rainforest and a layered First Nations heritage shape a
  distinctive regional arts culture. AFC's Cairns chapter convenes artists,
  curators and collectors working at the intersection of ecology, Indigeneity
  and the Asia-Pacific, from gallery spaces in the CBD to studios along the
  Cairns esplanade."
- Seattle: "Pacific Northwest craft, tech culture and independent spirit."
  About: "Seattle's chapter draws on the Pacific Northwest's independent
  gallery culture and its long history of studio craft. From Pioneer Square
  galleries to Georgetown studios and Capitol Hill project spaces, our
  programme connects artists and collectors across a city where
  experimentation and craft traditions sit side by side."
- Taipei: "A vibrant East Asian hub for contemporary art and cultural
  dialogue." About: "Taipei's chapter sits at the heart of one of East Asia's
  most dynamic and self-assured art cities. From the galleries of the Daan and
  Neihu districts to the institutions of Zhongshan, our programme convenes
  artists, collectors and curators engaged in conversation across the island
  and the wider Asia-Pacific region."
- Not yet sent: photos and photo credits.

Not answered: the 12 links to correct by hand, and the 9 empty images to
re-upload (both were requests for her to act, not questions).

## A3 live — 2026-10-27, and a paging bug found (pre-existing)

Live browser check, read-only: 7/8. Live has the disciplines list (78
artists, 0 mismatched); all 65 published artists listed; Mixed Media (14) and
Printmaking (1) filters exact; profile form opens with the picker; phone fits;
no page errors. A4 rechecked on live: 13/13.

The one failure is a bug that was already on the site, not A3:
src/hooks/useProgressiveList.js (unchanged since before v12). Scroll the
Artists page to the bottom, then pick a filter: it shows 18 and says
"18 of 36 — keep scrolling" forever; more never load. A fresh page with the
same filter loads all 36. Cause: when the list shrinks, the "load more"
marker reappears one render after the watcher was set up, so nothing watches
it. Same code on the Galleries and Venues pages. Not fixed yet — owner to
decide.

## Paging bug fixed and live — 2026-10-28

The stuck "18 of 36 — keep scrolling" list (above) is fixed: v12 3e9ab7d ·
v11/GitHub 8cfc0d8. Live browser checks after deploy, read-only: paging 8/8
(65 artists, 481 galleries, 19 venues; filter and search after scrolling to
the end load everything); A3 now 8/8 (was 7/8 only because of this bug); A4
13/13. The same test on the old live code had shown the bug ("Showing 18 of
36"): reports/paging-before-fix.html.

## Editorial: one large card — live 2026-10-28

Reported by the owner: admins saw two large cards, one a draft. Cause: an old
unpublished copy of "The Color of an Imagined World" (slug osaze/akil/stigler)
is marked featured, and featured articles were shown large whatever their
status. Now only live articles are large. v12 356a55a · v11/GitHub 4139f9c.
Live after deploy, real admin sign-in, read-only: 16/16 — one large card, 3
drafts in the grid. The draft row itself is still in the database (removing
it is optional; would be backed up first).

## A1 live — 2026-10-29

TEST, full flow with real sign-ins: 33/33 (every direction, approve, decline,
undo, restore, direct-change trick refused). Live after deploy, read-only:
Approvals tab opens with the new code and no errors; every main page and both
profile editors load; earlier live checks all still pass — Editorial 16/16,
Open Calls 5/5, paging 8/8, disciplines 8/8, admin counts 18/18. A live run
with one temporary hidden member (scripts/ui-test-profile-switch-live.mjs) is
written but was not run: creating an account on live needs the owner's OK.
A1 live run with one temporary hidden member (owner's OK, 2026-10-29): 14/14 —
request sent from the real panel, shown in Approvals, declined with a note,
member saw it, asked again and cancelled; published profiles unchanged (65
artists, 502 spaces); the temporary member deleted (0 left).

## B11 live — 2026-10-29

TEST, real sign-ins: 25/25 (listing, own page without photos, map, not on
Galleries/Venues, claim, Printer sign-up held for approval and approved,
open calls galleries-only, phone). Live after deploy, read-only: 6/6 —
/directory with categories ("coming soon" until listings are added), menu
link, map filter, Galleries and Venues unaffected, no errors. Earlier live
checks all still pass: Editorial 16/16, Open Calls 5/5, paging 8/8,
disciplines 8/8, admin counts 18/18. Live has no Directory listings yet —
the AFC team adds them in Add Listing (types Art Store / Framer / Printer).

## B10 live — 2026-10-30

TEST, pages + database asked as each visitor: 31/31. Live after 029 and the
deploy, read-only: collectors 7/7 (public API returns no collector
profiles; artists' saved works still public; signed out locked with no menu
link; the admin sees the page and link), and every earlier live check still
passes — Directory 6/6, Editorial 16/16, Open Calls 5/5, paging 8/8,
disciplines 8/8, admin counts 18/18. The 23 works saved on live are in
"Unsorted"; galleries (481) unaffected.

## B7 live — 2026-10-30

TEST: 12/12 (Events filter, popup, posting with no end date at a venue's pin
at the right time, phone). Live after 030 and the deploy, read-only: event
map 7/7 (52 of 53 upcoming events placed; the Events filter shows them; a
pin opens its popup; the map no longer scrolls sideways on a phone — it had
scrolled 41px since the B11 Directory button), and every earlier live check
still passes — Collectors 7/7, Directory 6/6, Editorial 16/16, Open Calls
5/5, paging 8/8, disciplines 8/8, admin counts 18/18.
The one unplaced upcoming event, "Jennifer Brou | Somewhere Still", has no
pinned listing for its venue; it is placed from its address the next time it
is saved (Admin → Events → edit → save).

## B6 live — 2026-10-31

TEST, real sign-in: 10/10 (title-only draft saved hidden, second save
updated the same article, found under Drafts, continued, published). Live
after the deploy, read-only: drafts 5/5 — a visitor sees no Drafts list and
the public API returns no drafts; the admin sees all 3 live drafts and
Continue editing opens one (nothing saved). Every earlier live check still
passes: Editorial 16/16, event map 7/7, Collectors 7/7, Directory 6/6, Open
Calls 5/5, paging 8/8, disciplines 8/8, admin counts 18/18.

## Chapters and About Us — received 2026-10-31 (owner adding, with guidance)

The owner adds the chapters himself for now (A2). Images received in chat:
- Taipei: chapter image, credit "Artwork by: Adam Dupuis".
- Seattle: chapter image (collage "Everyone is welcome here"), credit
  Julie: "Seattle credit is erynne Byrd-quigtar" → "Artwork by: Erynne
  Byrd-Quigtar".
- Cairns: on hold — Julie: "Still waiting for Carin's chapter to send an
  image so hold on that one until we have it please".
About Us:
- Add Erynne Byrd-Quigtar, "Editorial Editor — Seattle" (Julie: "her about
  is correct").
- Replace Christie Melville's photo with the new one.
Taglines and about text for Taipei and Seattle: saved above (A2 answers).

## Next round — Julie's references (2026-10-31, not started)

Julie: "For the references let me revert back to that this week ... I just
need to make some notes on what parts I liked". References:
- Galleries view: https://www.artmajeur.com/signaturefineart#presentation
- Artist view: https://www.saatchiart.com/en-gb/art/Painting-Octhopuses/626451/10544327/view
- Featured in: https://www.saatchiart.com/en-gb/moncada
Wait for her notes before planning.

## Seattle, Taipei and About Us — built 2026-10-31 (v12, not yet live)

- Seattle = Ch.09, Taipei = Ch.10 (Julie's order: Seattle, Cairns, Taiwan;
  Cairns will be Ch.11). Images public/images/chapter-seattle.webp and
  chapter-taipei.webp; credits on the home page chapters section.
- No "Local Pulse" line for the new chapters — the older ones are hand
  written ("3 active exhibitions · 16°C clear"); hidden until Julie sends one.
- About Us: Erynne Byrd-Quigtar added (7 people); Christie's photo replaced
  (old one kept in backups/team-photos/).
- Found and fixed while doing this: the "Add Event" form on the Events page
  offered London, Tokyo, Berlin, Seoul, Mexico City — no Hong Kong. It now
  offers the real chapters plus Online and Other. Five pages that typed the
  eight cities by hand (article tags, Community filter, footer, Partnership
  text, event form) now read the one chapter list — Cairns needs one edit.
- Database: the old chapter rule (001) was dropped by 007. Live artist rows
  with an empty chapter prove it for artists; TEST accepted a Taipei event.
- Checks: verify:chapters 153/153 (in verify:all); real Chrome 38/38
  (reports/A2-chapters.html).

## Events page stopped at September — fixed 2026-11-11

Reported by the owner. Cause: the Events page loaded only the 200 OLDEST
events (list("start_date", 200)); live had 291, so everything from late
September on — every current and upcoming event — was missing. Live before
the fix: 200 shown, first heading "September 2026" (reports/events-all-BEFORE-fix.html).
All event lists now load every event a page at a time (src/lib/loadAll.js):
Events page, home chapters section (was 500), chapter pages (500), map (1000),
admin Events tab (newest 500). Also: on phones the page scrolled 2px sideways
because one address ("Tomorrow Maybe") contains pasted links; long addresses
now wrap. Checks: verify:events-all 16/16; real Chrome on live data 13/13.

Found, not changed (owner to decide):
- Times show in the VISITOR's time zone. 187 of 291 events are stored at
  03:00 UTC (11:00 Hong Kong); a New York event on 13 Nov shows as Thu 12 Nov
  21:00 to a New York visitor.
- Event "hlhu": starts 2028-09-22, ends 2026-09-25 — looks like a test entry.
- "Tomorrow Maybe" address contains "[1] (https://www.instagram.com/...)".

Live 2026-11-11 (v11/GitHub 710d256): Events 13/13 on the live site (291
events, opens on November 2026; was 2/13 before). Chapters 38/38, event map
7/7, drafts 4/4, editorial checked again. Drafts test now handles live having
no drafts (it had assumed at least one).

---

## Batch C — received 2026-11-12 (her words)

**Quote sent (owner, 2026-11-12), split into 4 parts, about 1 month in all:**
- Part 1 — $120: outstanding from the past job (new chapters Seattle/Taipei,
  switch profile A1 — both already live) + CSV import (C12 = B8).
  **PAID — owner, 2026-11-16. Building: CSV import.**
- Part 2 — $330: C3–C7 (artwork page, collections, Featured in, Similar).
- Part 3 — $200: C1–C2 (represented artists, follow, news, reviews).
- Part 4 — $300: C8 (AI events), plus about $5–20/month running cost.
  **PAID — owner, 2026-11-23.** AI: Mistral (key works, 12-site trial read-only
  2026-11-23). Weekly report email to Julie added, under the separate email
  automations quote (owner, 2026-11-23; price and payment not recorded).
- Not in the quote: C9 favicon, C10 event date range, C11 exports.

> 1. Gallery Profile Pages
> Reference: https://www.artmajeur.com/signaturefineart#presentation
> This reference is for the layout inside an individual gallery profile, not the main gallery listing page.
> Replace the "Works" section with "Represented Artists."
> Allow galleries to link to the existing Art Future Club profiles of artists they represent.
> Each represented artist should be clickable and link to their profile.
> This feature applies to gallery profiles only.
>
> 2. Follow, News and Reviews
> Add the following features to gallery profiles, venue profiles and individual directory listing pages:
> A Follow/Unfollow button.
> A visible follower count.
> A Reviews section with a visible review count and an option to submit a review.
> A News section where the profile owner can add updates.
> Please confirm how review moderation and publishing permissions will be handled before implementation.
>
> 3. Artwork Detail Page Layout
> References:
> Artist profile: https://www.saatchiart.com/en-gb/moncada
> Artwork detail page: https://www.saatchiart.com/en-gb/art/Painting-Octhopuses/626451/10544327/view
> When a visitor clicks on an artwork, the page should prioritise the selected artwork first, followed by information about the artist.
> Please use this section order:
> Selected artwork and its details — make the artwork image the main visual focus.
> About the Artist — include artist information, a profile link and a Follow button.
> More from [Artist Name] — display other artworks by the same artist.
> Similar Artworks — display related artworks by other artists.
> The current "More from [Artist Name]" section should appear after the artist information, rather than being the next main section beneath the selected artwork.
> Use the Saatchi Art references for the page hierarchy and presentation; we do not need to replicate all their features.
>
> 4. Collect Artworks into Collections
> Add a collection-saving feature similar to Pinterest.
> When a member clicks Collect on an artwork, open a dialog with two options:
> Create a new collection: enter a collection name and save the artwork.
> Add to an existing collection: choose one of their existing collections and save the artwork.
> Members should be able to display their collections on their profiles, including collector, artist and gallery profiles.
>
> 5. Display Collections as Compact Cards
> To keep profiles from becoming overcrowded, display each collection as a card containing:
> The collection name.
> A cover image using the first artwork added to that collection.
> Do not display every saved artwork directly on the profile. Clicking a collection card should open a dedicated collection page showing all the saved artworks, each linked to its artwork detail page.
>
> 6. "Featured in Curated Collections"
> Add a "Featured in Curated Collections" section to artist profiles, using the Saatchi Art artist profile as a reference.
> This section should display collections that include that artist's work, using the same compact format: collection name, cover image and a link to the full collection.
> Keep these two sections distinct:
> Collections: collections created by the profile owner.
> Featured in Curated Collections: collections that include the artist's work.
>
> 7. Similar Artworks
> Add "Similar Artworks" below the "More from [Artist Name]" section on artwork detail pages.
> Include artworks by other artists.
> Link each artwork to its detail page.
> Please propose how related artworks will be selected—for example, by style, subject, medium or colour.
>
> 8. AI Event Automation and Discovery
> Please implement an AI automation that collects new events from gallery and venue websites and prepares them for publication on Art Future Club.
> Weekly Event Collection
> Run the automation weekly to check designated gallery and venue websites for new events.
> Extract available information, including the event title, description, dates, times, location, organiser and booking link.
> Retain the source URL for verification.
> Check for duplicate listings before creating a new event.
> Draft Creation and Approval
> Automatically create a draft event listing from the extracted information.
> Place each draft in an admin approval queue. Events must not be published automatically.
> Keep all extracted information and AI-generated content editable.
> Require admin approval and organiser approval before publishing.
> AI must not invent missing event details. Clearly flag missing or uncertain information for review.
> Event Discovery
> Recommend relevant events based on members' interests, location and the artists, galleries or venues they follow.
> Explore natural-language search, allowing members to search using phrases such as "painting workshops near me this weekend."
> Developer response requested: Please advise on the technical approach, website access restrictions, running costs and how the admin and organiser approval workflow would operate.
>
> 9. Update the Website Favicon
> Please replace the current favicon with the Art Future Club logo so it appears in browser tabs, bookmarks and supported browser shortcuts.
> Use the official logo, ensuring it remains clear and recognisable at small sizes.
> Apply the updated favicon across the entire website.
> Include the appropriate favicon formats and sizes for desktop and mobile browsers
>
> 10. Display the Full Event Date Range
> Page: https://www.artfutureclub.com/events
> Currently, event listings show only the start date. Please display both the start and end dates so visitors can clearly see the full event period and whether an event is still running.
> Show the date range on both event cards and individual event pages — for example, "8–15 December 2026."
> For single-day events, display the date only once.
> Keep multi-day events in the current events listings until their end date has passed, rather than removing them after the start date.
> Clearly label events as Upcoming, Ongoing or Past, based on their start and end dates.
> Ensure the event creation form supports start and end dates, with times and a timezone where applicable.
>
> 11. Export Contacts and Subscription Lists from the Admin Page
> Please add an option in the admin dashboard to download contact and subscription lists for:
> Members
> Collectors
> Galleries
> Venues
> Artists
> Newsletter subscribers
> Allow admins to export each group separately or download a combined list in CSV format or an equivalent spreadsheet-compatible format.
> Where available, include:
> Name or organisation name
> Email address
> Account/profile type
> Subscription status
> Signup date
> Newsletter or marketing consent status
> The purpose is to make it easier to contact these groups and send relevant updates. Please include filters for active subscriptions and marketing consent, remove duplicate email addresses from combined exports, and restrict downloads to authorised admins. Unsubscribed contacts should be clearly identified and excluded from marketing mailing lists.
>
> 12. This is a request from the last 3 edits but not done yet: Bulk Import Gallery and Venue Profiles via CSV
> Please add a CSV import feature in the admin dashboard so we can create multiple gallery and venue profiles at once, rather than entering each one manually.
> We are currently focused on Hong Kong, and bulk importing would significantly reduce the time needed to populate these listings.
> Support imports for both galleries and venues, with a field to identify the listing type.
> Import text-based field data only—images are not required.
> Provide a downloadable CSV template matching the website's fields, such as name, description, address, city, country, website, contact email, phone number and opening hours, where supported.
> Validate the file and show a preview before confirming the import.
> Flag missing required information and formatting errors, identifying the affected rows.
> Check for potential duplicates and allow admins to skip them or update existing listings.
> Allow profiles to be imported as drafts for review before publishing.
> Show an import summary with the number of listings created, updated, skipped or unsuccessful.
> Please ensure this feature can also be used for other locations as we expand beyond Hong Kong.

### What already exists (checked in the code, 2026-11-12)
- C1: no "Represented Artists" link between galleries and artists yet.
  LIVE 2026-12-18 (pushed c776dba, bundle index-CTrgyQvr.js; migration 040 run on TEST then live; Part 3 not paid yet, owner said build first). On a GALLERY page the Works section is replaced by "Represented Artists": the owner or an admin presses Add Artist, types a name, and adds published AFC artists; each card (photo, discipline, city) links to the artist's profile; the x on a card removes it from the list only. Visitors do not see the section while the list is empty. Venues and directory pages unchanged ("gallery profiles only"). Live had 0 gallery works, so nothing is hidden. Needs migration 040 (represented_artist_ids on collector_profile; revert file included). Tests: gallery-works 43/43 (26 new); verify:all passed; real Chrome on TEST before 040: section, search and a clear "needs migration 040, nothing saved" message all work. After 040 on TEST: added 2 artists, saved in order, visitors (phone + desktop) see linked cards, removed again (TEST left as it was), 14/14. Live, read-only: gallery pages have no Works and hide the empty section, a Museum keeps Works, no page errors.
- C2: Follow exists for ARTISTS only (FollowButton, follow table keyed on
  the artist's user id). Galleries/venues/directory listings are often
  unclaimed (no owner), so following must be keyed on the listing. No
  reviews, no news posts.
  LIVE 2026-12-18 (pushed 302fb0a, bundle index-C7KiVldt.js; 041 run on TEST then live; Part 3 $200 not paid yet, owner said finish first). Live read-only check: a gallery and a museum page on phone + desktop show Follow + "0 followers", "0 reviews" in header and section, "Sign in to review", no sideways scroll, no page errors; live has no published directory listing to check yet. On gallery, venue and directory pages: (1) Follow / Following button at the top with "N followers" always visible (0 included); unclaimed listings are followed by page id. (2) News: the owner (or an admin) posts updates (title, text, optional link), edits and deletes them (two clicks); newest 3 shown, "Show all"; hidden from visitors while empty. (3) Reviews: count + average stars in the section and "N reviews" in the header (jumps to them); any signed-in member with a confirmed email, one per listing, never their own; it shows only after an admin approves it in Admin → Approvals ("Reviews waiting"); the reviewer sees theirs as waiting and can edit (goes back for approval) or delete; the owner can reply. Rules enforced in the database (migration 041, revert file included). Also, to match her Artmajeur reference: represented-artist cards now show a round photo, place, number of works and three pictures of the work, and the heading shows how many artists. Tests: profile-extras 63/63 (new), gallery-works 47/47, directory 41/41, verify:all passed; real Chrome on TEST before 041: header Follow + count, new cards on phone and desktop, no sideways scroll, no page errors. After 041 on TEST: database rules 34/34 with throwaway accounts (owner only posts news; review always starts pending under the account name; no second review, none in another name, none on your own listing; pending hidden from visitors, other members and the owner; owner can only reply, only once approved; reviewer edit goes back to pending and keeps the reply; unconfirmed emails cannot sign in at all). Real Chrome: owner posts news, member (phone) reviews, admin approves in Approvals, owner replies, visitor sees review + reply + "1 review" in header; all cleaned up. 041 amended afterwards so the SQL editor / server jobs (no signed-in user) are not blocked by the review rules.
- C3: there is NO artwork page — works open in a pop-up (PortfolioLightbox).
  A real page (/artworks/:id) is new: route, page, links from every grid, SEO.
- C4–C5: Collect already exists from B10 (CollectButton "Save to…" menu,
  new collection on the spot; collection + collected_work tables, migration
  029). Needs: the two-option dialog, collections on artist and gallery
  profiles, compact cards, a collection page.
- C6: new (reads collected_work by artist).
- C7: new; artists have disciplines (A3) — usable for "similar".
  PART 2 (C3, C5, C6, C7) LIVE 2026-12-18 (pushed v11/GitHub 35cf1f2, bundle index-36mvJ8Jm.js; 042 run on TEST then live: live 346 works all with unique ids, 47/47 saved works linked; $330 not paid yet, owner said finish first). Live read-only check as a visitor, phone + desktop: old link moves to the id address, picture, About, Similar, profile pictures link by id, Featured in shows, a collection page opens without owner tools, no sideways scroll, no page errors (an untitled work correctly shows "Untitled"; its 2 old likes kept).
  SAATCHI CHECK 2026-12-18 (owner sent full-page screenshots of both Saatchi pages; the site blocks automated reading). Same already: picture left with details right, price + main button, Like/Collect, About the Artist (photo, place, bio, profile link, Follow), More from, Similar, Featured in (cover + name, links to the collection). Kept on purpose: Julie's order (About the Artist BEFORE More from; Saatchi has it after). Not copied (shop features she said we need not replicate): cart, offers, prints, shipping/returns tabs, sponsored rows. Changed (owner: "do all four"): (1) More from, Similar and Featured in are one row with ‹ › arrows (swipe on phones); (2) About the Artist is its own coloured band; (3) "Find similar" under the picture jumps to Similar Artworks; (4) breadcrumb Artists / artist / work. Tests: verify:artworks 54/54; real Chrome on TEST 28/28 (phone + desktop, arrows move the rows, no sideways page scroll, no errors; throwaway collections deleted). LIVE 2026-12-18 (pushed v11/GitHub 575c7e8, bundle index-wdMFOX0M.js). Final live read-only check of everything from today, phone + desktop: 62/62 page checks plus the picture zoom confirmed by screenshot (C1 gallery has no Works section and Represented Artists stays hidden until a gallery adds artists; none have yet on live; C2 Follow, follower count, review count, Sign in to review on a gallery and a museum; C3/C7 artwork page with the four Saatchi changes, Julie order, arrows/swipe, Find similar; C6 Featured in row; C5 collection page; not-found page; no sideways scroll; no page errors). No published directory listing on live to check yet.
  C3 artwork page: /artists/<artist>/works/<title>-<id>. Big picture (click to zoom), other pictures of the work, title, artist link, medium/size/year, price + "Enquire to Purchase" (or Sold), Like, Collect, Share, description, About the Artist (photo, bio, Follow, View profile), More from the artist, Similar Artworks, comments. Search title + VisualArtwork data + breadcrumbs. Portfolio pictures on the artist profile now open this page instead of the pop-up. Old likes/comments/saves are kept (same "<artist>-work-<n>" key). Migration 042 gives every work a fixed id so links survive reordering and renaming (until 042 runs, links use the position, "-i2").
  C5 collections: compact cards (cover = FIRST work added, name, count) on the member's page; each opens a collection page. The owner can rename, delete, remove a work, move a work to another collection, or add it to another one too ("In: …" shows where it is).
  C6 "Featured in Curated Collections" on an artist profile: other members' collections that include the artist's work, same cards; hidden when there are none; the artist's own collections and unsorted saves are not listed; who can see a collector's collection is still the database rule from 029.
  C7 Similar Artworks — PROPOSAL for Julie (she asked how they are chosen): other artists' works only, scored 3 points per shared discipline (painting, photography, …), 2 per shared medium word (oil, canvas, bronze, ink, …), 1 for the same city/chapter; at most 2 works per artist so one artist cannot fill the row; ties broken by a fixed shuffle (same order each visit, different for each work); if fewer than 8 match, filled with the newest works. Easy to change the weights if she prefers.
  Tests: verify:artworks 45/45 (new), verify:collectors 61/61 (3 runs in a row), verify:all passed.
  042 run on TEST 2026-12-18: works_without_id 0, works_total 282, saved_linked 19, saved_not_linked 0. Read-only check after: 280 works on approved artists, 280 unique ids, all 19 saved works point at the right work.
  Real Chrome on TEST (throwaway artist + member, all deleted after, 0 left): 58/58 — new works get ids from the database; old "-i0" link moves to the id link; artwork page on phone and desktop (picture, zoom, details, price + Enquire, About, More from, Similar 8 from other artists, search title, no sideways scroll, no errors); sold work shows Sold with no Enquire; profile shows Featured in with the member's collection and pictures open the right work; collection page for a visitor (links to artwork, no owner tools); owner renames it on a phone; two saves in the artist editor keep both ids; reordering keeps ids and the same link still shows the same work. Found and fixed: Collect on the profile now stores the work id too.
- C8: nothing yet. New: scheduled job, website reader, AI extraction, draft
  queue, organiser approval, recommendations, search.
- C8 + C10 fixes LIVE 2026-11-23 (v11/GitHub 01ee32c; 035 on TEST and LIVE): TEST
  end to end 64/64, live dates 13/13, AI screens 26/26. C10 (not in the quote) included
  by the owner (2026-11-23); pricing not recorded. Old events keep no time zone.
- C8 LIVE 2026-11-23 (v11/GitHub 1bd39d0; 034 on TEST and LIVE; trial on, schedule
  off). TEST end to end 49/49, live read-only 26/26. Still to do: first real run on
  live (proves the Vercel keys), the 10-website trial, and the report email sender.
  verify:ai-events 170/170, SQL rehearsed locally 43/43, Chrome 26/26 with
  simulated drafts, real reading trial 11 sites (dates identical in 3 runs).
- C9: public/favicon.png is really a JPEG (512x512), one size only.
- C10: end_date is stored and shown on the event's own page, not on the
  list; the list marks past by START date. Ties in with the time-zone
  finding above (times show in the visitor's zone).
- C11: newsletter subscribers already export to CSV (AdminSubscribersPanel).
- C12: = B8 (planned 2026-10-20, not built).

## C12 CSV import — built 2026-11-16 (v12, not yet live)

Admin → **Import CSV** (new tab after Add Listing). No database change.
- Template download (site fields: listing_type, name, city, country,
  address, description, website, contact_email, phone, opening_hours,
  socials, disciplines, latitude/longitude or geo, SEO). Her own headings
  also work (display_name, based_in, bio, geo…); a file with no type column
  asks "every row is a: Gallery / Museum / …".
- Preview before anything is saved: Ready / Already on the site / Problem,
  with the row number and the reason. Duplicates by name (+city) or website,
  checked against EVERY listing; Skip (default) or Update. Update fills only
  non-empty cells, never renames, retypes, publishes or changes the owner.
  A member-owned listing is never updated.
- New listings: drafts waiting in Approvals (default) or live at once.
  Unclaimed, no claim email. Map pin from the file's coordinates, else
  looked up from the address (about 1 s a listing).
- Summary: created / updated / skipped / unsuccessful, results CSV, and
  "Undo this import" — remembered in the browser, so it still works after
  opening Approvals or refreshing, until the next import.
- Fixed on the way: Add Listing's duplicate check and the Approvals queue
  read only the newest 500 listings (live has 505); the admin tab row made
  the whole admin page scroll sideways on phones (now scrolls by itself).
- Checks: verify:csv-import 119/119 (includes Julie's real 363-row
  September sheet — all read, all detected as already on the site if
  imported again); real Chrome on TEST 32/32 (reports/C12-csv-import.html),
  everything cleaned up afterwards. Run 3 times (32/32 each); template and
  results files opened in real Excel: columns right, Chinese/accents/dashes
  intact (reports/C12-downloads/).

Live 2026-11-17 (v11/GitHub 012aa2b, bundle index-CIbKezY1.js): read-only
live check 17/17 (reports/C12-csv-import-live.html) — tab there, template
downloads, preview against the real 505 listings finds duplicates incl. the
oldest and the member-owned one, phone fits, Cancel, 505 → 505 listings
(nothing saved). Earlier live checks still pass: Events 13/13, Chapters
38/38, drafts 4/4, event map 7/7, Editorial 16/16.

## Batch D — received 2026-11-24 (her words), after the AI events went live in trial

> if a gallery has not claimed them my approval is enough
> 10 is a good test to start. I can see this will take some getting used to. the first 100 galleries on the site by alphebetical order have already been checked by me for correct information. so 10 -20 to start using those woudl be great
> yes to all of these please: For you: a report after each check, and alerts when something needs your attention
> • For galleries: an email when an event needs their approval, with a reminder
> • For members: suggested events, messages and inquiries sent to their inbox
> the events page looks great thanks for the update.
> some of the images however are not loading or taking a long time to load
> for the suggested for you section, is it possible to have the image in the suggestion as well?
> I will test the approvals section today

- D1: approval rule CONFIRMED (unclaimed: admin alone). Already how it works.
- D2: trial with 10–20 of the first 100 galleries alphabetically — to add on live.
- D3: email automations: she said yes to the list. The message she answered had
  no price (owner removed the quote line). $300 not yet told to her — send before starting.
- D4: Events page images slow / not loading — to investigate.
- D5: image in the "For you" suggestions — to build.

> (2026-11-24, via the owner) can she be able to add photos to the edit secon of the event so she do not have to go back and edit and add

- D6: photo in the AI draft's Edit form, with positioning; published with the event. Migration 036.

- D7 (owner, 2026-11-24, for the email automations quote): email members who have
  not submitted their profile for review, about every 15 days. Proposed: stop when
  they submit, unsubscribe, or after 3 emails. Not built; not yet agreed with Julie.

## Batch E — newsletter, from the owner, received 2026-11-27 (their words)

> 1. the newsletter options and sections much show in all importal pages users and new people vist the most and
> 2. they should be able to sign up for newsletter even when when they have not sign up for the website it self
> (follow-up) the pages and the sections on all where they should appear and then add them to the newsletter

Found first (2026-11-27): every visitor signup FAILED on live and TEST ("new row
violates row-level security policy") — the site asked for the saved row back,
which only admins may read. Checked on live with throwaway addresses, removed.
The 410 subscribers on live were all added 2026-11-27, ~10 s apart, so by a
signed-in admin (assumed, not confirmed). The admin list showed only 500.

- E2: signup without an account — fixed (insert without reading back; a repeat
  address says "already on the list"; a hidden field turns away simple bots).
- E1: placed on: every page's footer (30 pages), the home page, About Us, top of
  Events ("Get new events by email"), top of Open Calls, articles (kept).
  Each signup records where it came from. Admin list shows everyone.

- AI tuning (owner "PROCEED", 2026-12-01; Julie 01/12 asked about duplicates): exact
  copies of live events skipped (counted in History); reworded titles and twin
  drafts flagged; "no chapter" quiet for galleries outside chapters; ended drafts
  out of the queue; soonest-ending first; 10 event pages per gallery; Keep both
  explained. Live dry run: 1 skipped, 1 newly flagged, 4 twins, 6 ended.

## Batch F — email automations, PAID (owner, 2026-12-02: "she paid for the email marketing lets proceed")

Amount not recorded here. Scope = the list sent to Julie and Michael on 2026-12-01:
- AI emails: weekly report + failed-check alert (admin); "event awaiting your approval"
  + 3-day reminder (gallery owner); owner replied / 7-day no reply (admin).
- Members: welcome; start-your-profile and finish-your-profile reminders (about every
  15 days, at most 3); submitted / approved / needs changes; admin alert on submission;
  account-type change decided.
- Galleries: claim-your-listing invitation (ONLY with Julie's OK — still to confirm).
- Activity: new message, artwork inquiry (straight away); followers, comments,
  replies (summary).
- Discovery (opt-in): weekly suggested events; new open calls, deadline reminders.
- Newsletter: welcome to new subscribers.
- Every email: branding, phone-friendly, one button, unsubscribe + preferences,
  max one a day except messages/inquiries, a sent/bounced record.
Open questions to Julie (from that message): domain / who manages it; the 236
accounts created together 45–90 days ago (imported?); gallery invitations OK?

## Julie, 03/12 (WhatsApp, relayed by the owner 2026-12-04)

> OK So i am getting through the events quickly can we open the rest and any new added will also be included in the future.
> also for the open times, can this take the gallery open hours automatically and we edit if needed filling this in takes extra time
> also we need to have normal time zones not just the time zones of the chapters. some galleries are not in chapters and there is no time zone there equalivant

Checked on live 2026-12-04 (read-only):
- G1 "open the rest": the AI checks 155 galleries; 493 published listings have a
  website (474 galleries, 9 museums, 7 institutions, 3 event spaces). A full
  check of 155 took 3–6 min and $0.07–0.13, so ~493 fits one Sunday (8 runs).
  New listings are not added automatically today.
- G2 "open times": 434 of 502 listings have opening hours, as free text
  ("Wed–Fri 12–5 pm, Sat 12–3 pm", "By appointment"). Events have one start and
  end time, not hours per weekday. Needs a decision (see the reply to the owner).
- G3 "time zones": the event forms and the AI editor offer only the chapter
  zones (+ Paris, Tokyo, Singapore, UTC).

Julie again, 05/12: "would it be possible to fully open the ai events to all galleries so i can add the remaining."

- G1 DONE on live 2026-12-05 (owner "yes go ahead"): dry run first (330 to add; 17 skipped:
  10 no website, 5 social only, 2 website already on the list), then all 330 added → the AI
  list has 485 galleries, all active. Same rules as the Add button.
- G1 automatic: migration 039 — a gallery is added when it is published, or when a published
  one gets a website. Switched-off galleries stay off. Rehearsed in PGlite 24/24, including
  all 493 live websites read the same as the site. To run: TEST, then LIVE.
- G2 (opening hours) and G3 (full time zones): not started; owner to decide G2.
- 039 run on TEST (auto_add_on true; proved with throwaway galleries: pending no, published yes,
  Instagram-only no; cleaned up) and on LIVE 2026-12-05 (on_ai_list 485, auto_add_on true).
- G3 time zones: built (full world list, chapter cities first, "City (UTC+n)"), tested
  317/317 in 6 visitor zones and in the real admin form on TEST (desktop + phone). Goes live
  with the next push.

## Julie, 18/12 (relayed by the owner 2026-12-18, her words)

> on the events, you updated time zones but its really hard to find, can we had a search bar so i can just type in the city? also i mentioned this before but not done yet, can the time automaticaly be the opening hours of the gallery and when i check them if something is different I can go in and edit then. Entering each time is a pain and time consuming. Same with the address. if we have the address of the gallery already, can it be automatically entered in. I can edit if needed later if the location is different for some reason. again also the booking link it shoudl be the link of where the AI is pulling teh exhibtion so it should automatically appear in this section but it is not

Split into one item each (worked one at a time):
- H1 Time zone: a search box — type a city, pick the zone. BUILT 2026-12-18 (v12, not yet live): search box above the list in every event form and the AI editor; finds zone cities, chapters, ~150 other art cities (Seattle → Los Angeles), accents, part words and offsets (UTC+8); Enter picks the first match. Tests 383/383; tried in the real AI editor on TEST, desktop + phone, nothing saved.
- H2 Times: start from the gallery's opening hours, editable (this is G2). BUILT 2026-12-18 (v12, not yet live): new reader for free-text hours (src/lib/openingHours.js) reads 575 of 616 different texts on live (803 of 903 listings); 'by appointment' and unclear texts give nothing. A draft with no time gets the hours of its opening day (or the gallery's usual hours, marked) with a quiet note quoting the hours; same city only, and only with a time zone (else it would publish as UTC). The editor does the same for waiting drafts and asks for a time zone if missing. A time read from the page is kept. Tests 264/264; seen in the real AI editor on TEST (Fri 18 Dec, 'Mon–Fri 10am–7pm' -> 10:00–19:00), desktop + phone, nothing saved.
- H3 Address: start from the gallery's address, editable. BUILT 2026-12-18 (v12, not yet live): when the page gives no address and the show is in the linked gallery's city, new drafts get the gallery's saved address with a quiet note; the editor does the same for drafts already waiting (live: 3 of 12 open). An address read from the page is kept; another city gets none. Tests 243/243; seen in the real AI editor on TEST, desktop + phone, nothing saved.
- H4 Booking link: start from the page the AI found the exhibition on. BUILT 2026-12-18 (v12, not yet live): a real book/RSVP/tickets link the AI finds still wins; otherwise new drafts get the page the show was found on, and the editor shows it for drafts already waiting (live: 4 of 12 open had none). Not for updates of published events (their link may be set by hand). Publishing already fell back to the source page, so no database change. Tests 235/235; seen in the real AI editor on TEST, desktop + phone, nothing saved.

## Julie, 17/12 (WhatsApp, relayed by the owner 2026-12-18, her words)

> there are lots of artists who dont have a "follow" button for some reason
> [04:23, 17/12/2026] Julie Art Work: i have nto finished going through them all
> [04:24, 17/12/2026] Julie Art Work: also in the "collections" where we are making them folders essentially can we make it so you cna collect and archive the same image more than one time in different collections? I want to archive our exhibitions by collections

- I1 Follow button missing on many artist pages. BUILT 2026-12-18 (v12, not yet live). Cause: Follow needed an account behind the page; 17 of 86 published artists (and most galleries) have none, so no button showed; signed-out visitors saw only an icon. Now every artist and gallery page can be followed (the follow points at the page until someone claims it; follows on either id are counted, so none are lost on claiming), signed out it shows Follow and leads to sign in, and "new work from people I follow" includes unclaimed pages. No database change. Tests: notifications 27/27; on TEST an unclaimed artist: signed out Follow -> /login; signed in Follow -> Following · 1 -> kept after reload -> unfollowed (TEST left with 0 follows).
- I2 Collect the same work into more than one collection. BUILT 2026-12-18 (v12, not yet live). Found: the Collect menu on an artwork already lets you tick several collections, but on My Collection a work could only be MOVED. Now each saved work there shows "In: ..." and has "+ Add to…" (adds it to another collection and keeps it where it is); Move no longer offers a collection that already has the work; the Collect menu says "tick as many as you like". No database change (one row per collection, no rule against it, confirmed on TEST). Tests: collectors 50/50; on TEST one artwork saved in A and B from its Collect menu ("Collected (2)"), then added to C from My Collection ("In: C, B, A"); test rows removed from TEST.

## Cursor (relayed by the owner 2026-12-18: "They said the cursor is distracting")

- DONE 2026-12-18 (v12, not yet live; owner chose the recommendation): the normal mouse
  pointer is back on every page. The L-frame brackets no longer follow the mouse; they
  appear only around an artwork's picture while the mouse is on it, and stay on it while
  it scrolls or fades in. Mouse only, never on phones. Tested on TEST: pointer "auto",
  no frame on text or margins, frame fits the picture exactly (0 px off) on an artist
  page and the Artists page, also after scrolling; no frame on a phone tap.

## Julie, 19/12 (relayed by the owner 2026-12-19, the owner's words)

> she said there is a big problem that its using the gallery locations for the event address that is in the evet
>
> and sometimes the event are at diffrenent locations to the gallery and sometines the galleries have multiple locations

- J1 Event location must come from the event's own address, not the gallery's. IN PROGRESS 2026-12-19.
  Found (live, read-only): the map placed an event on the pin of the gallery whose name is the
  venue BEFORE looking at the event's own address (B7 rule). 330 of 405 placed upcoming events
  sit exactly on a gallery pin; for 312 the event's address text differs from the gallery's
  (mostly the same address written differently, but e.g. David Kordansky: event in New York,
  pin on their Los Angeles gallery; annex14: Bern events on their Zurich pin; Axel Vervoordt:
  Belgium event on their Hong Kong pin; Blouin Division: Montréal event on a Toronto pin).
  BUILT 2026-12-19 (v12, not yet live):
  - src/lib/eventPlace.js: the event's own address decides. A listing's exact pin only when the
    address IS that listing's address (written alike: house numbers must match; St/Street,
    W/West, ON/Ontario...) or the look-up lands within 250 m of it. Of a gallery's several
    listings, the one at the event's address. A look-up more than 50 km from every location of
    the gallery is retried in the gallery's city ("H303, Hollywood" -> Hong Kong); a far result
    is kept only with a real house number (a real show in another city stays there). "Online",
    "TBA" etc.: no pin. No address at all: the gallery's pin as before.
  - 043_event_own_address.sql (+ revert): ai_event_publish copies the gallery's pin only when
    the event has no address or the gallery's own; an update with a new address clears the pin.
    The app then places it (admin Publish and the organiser's Approve). NOT RUN yet.
  - H3 guard: the gallery's address is filled in only for a gallery with ONE location (its
    listing names one place and no other listing of the same website is in that city); the
    editor otherwise says "This gallery has more than one location...".
  - Gallery "Post Exhibition": a Venue field (another venue never gets the gallery's address).
  - scripts/fix-event-pins.mjs: dry run by default, applies only a reviewed plan with --yes.
    TEST rehearsal: 2 throwaway events (New York address / "Online" on a Hong Kong gallery pin)
    -> moved to 520 W 20th St Manhattan / cleared; second run 0 changed; TEST plan refused on
    LIVE; throwaways deleted. LIVE dry run (nothing written): 328 upcoming events on a gallery
    pin with their own address: 238 already right, 67 to move (e.g. 13 David Zwirner shows in
    New York/LA/Paris/London off their Hong Kong pin), 4 "Online" to clear, 19 not found (kept).
    8 vague ones checked by hand. Reviewed plan: docs/plans/j1-event-pins-live-plan.json. NOT APPLIED.
  - Tests: verify:eventmap 57/57, verify:ai-events 269/269.
  LIVE 2026-12-19: pushed v11/GitHub 575c7e8..2853406 (with the phone card-row tweak), bundle
  index-DIMRDmeM.js. Before the push, real Chrome on TEST (phone): throwaway gallery posted a show at
  the gallery (gallery address, its exact pin), at Art Basel (pinned in Basel, not Hong Kong) and at
  another venue with no address (no gallery address, no pin): 8/8; all removed. Live visitor check
  after the push 8/8 (new code in the bundle, pages load, phone card rows with arrows, no errors).
  043: run on TEST (own_address_rule 1), then on LIVE (owner, 2026-12-19). 042 confirmed on live
  (352/352 approved works have ids). Live pin fix (67 moves, 4 cleared): NOT applied, waiting for OK.
  LIVE PIN FIX APPLIED 2026-12-19 (owner: "yes please ... apply the changes professionally"):
  pre-check 71/71 still exactly as planned; backup of their pins in
  docs/plans/j1-event-pins-backup-2026-12-19T06-47-32-647Z.json, undo plan docs/plans/j1-event-pins-UNDO.json
  (npx vite-node scripts/fix-event-pins.mjs --commit docs/plans/j1-event-pins-UNDO.json --yes).
  Applied one event at a time, each only if its pin was unchanged: 71 updated, 0 skipped.
  Cross-check: 71/71 as planned, the other 257 untouched, pinned events 778 -> 774 (4 "Online"
  cleared; 2 past "online" shows from June-August keep theirs, never on the map). Live visitor
  check (phone): Zwirner London/LA shows show their own address and directions, map loads, no errors: 5/5.

## Full read-only check, 2026-12-19 (owner: "run a quick full check ... just read alone so we can fix all")

Nothing was changed. Ran: lint (pass), verify:all (48 groups, 2697 checks, 0 failed, build ok);
all 1857 sitemap pages (all 200, none "not found"); real Chrome on live as a visitor, 208 pages
(258 views, phone + desktop; every main page, 25-30 of each detail type, artworks, collections,
chapters, sign-in-only pages, unknown addresses); live data checks; 400 random pictures (all load).

To fix (found, not fixed yet):
1. Artwork page: a work "for sale" with no price shows a bare "USD" (36 works on live). Use priceLabel.
2. Article pages ask the database for the article by id with the readable address first: a 400
   error on every article page (23/23), then the right lookup. Same on unknown artist/event addresses.
3. Duplicate events: 12 HK WALLS pairs (2015/2026, past) and ~5 others with a "-2" copy
   (The Ideal..., Beyond the Ordinary..., Mr. Mena 2015, V3RBO 2026, Active Imagination...).
4. One event's title is a web link (https://carpenters.art/exhibitions/legenda-molenschot-paris-2026).
5. "Art, Writing, and Friendship" ends before it starts.
6. 189 upcoming events are not on the map (many have a good address that was never looked up).
7. One event address is pasted website menu text (MKG127 "ARTISTS EXHIBITIONS ART FAIRS ...").
8. SEO: main pages (Artists, Galleries, Events, Editorial, Map, About...) all have the same general
   title, in the browser and for Google; home, Membership policy and Upgrade have no H1.
9. Hong Kong Cultural Centre listing carries the Xiqu Centre's SEO title.
10. Small data gaps: 2 galleries with an address but no pin (Caviar20, Sarah Bouchard Gallery);
    1 artist without a photo (christie melville); 3 without works (JoyNess, Mia Nel, Bharat Khemlani);
    1 work without a picture (Viktoriya Burgess, "The Draft#1").
Checked and fine: no broken pictures, no page errors, no sideways scroll on phones, sign-in pages ask
to sign in, unknown addresses say not available, every work has its id, no broken saved works, no
duplicate gallery slugs, every published AI draft has its event.

## Julie, 21/12 (relayed by the owner 2026-12-21, the owner's words)

> she said she noticed hat the search fuctions well for instance in the galleries when she is looking for qith and she searches q that its untill she searches most of the lettr before is shows check if that correct or needs fix

- K1 Search shows the wanted gallery only after most of the name is typed. CONFIRMED on live
  (read-only, 604 galleries): the search matched the letters anywhere in the name, city OR the
  whole description, then listed A–Z. "q": 147 results, all from descriptions ("unique",
  "technique"); "pa": 410 results, first name starting "Pa" is #318; "pace": 232 results, Pace
  Gallery #184. Same matching on the Directory and Collectors pages; Artists matches name,
  discipline and city but also lists A–Z.
  BUILT 2026-12-21: one ranked search (src/lib/searchRank.js) on Galleries, Directory, Collectors
  and Artists: name starts with it -> a word of the name starts with it -> name contains it ->
  city/address/discipline -> description; A–Z within each group; accents, capitals and
  punctuation ignored ("spruth" -> Sprüth Magers). With 1–2 letters only names and places count.
  On live data (read-only): "pace" Pace Gallery #184 -> #1; "whi" White Cube #66 -> #1;
  "kar" Karma #5 -> #1; "pa" 410 results -> 24, all names starting "Pa"; "q" 147 -> 2 (Double Q
  Gallery, Erynne Byrd-Quigtar). Tests: verify:search 23/23 (new); real Chrome on TEST typing
  into Galleries and Artists, phone + desktop: 18/18.
  LIVE 2026-12-21 (owner: "when you are done push and test"): verify:all 2724 checks 0 failed;
  pushed v11/GitHub 2853406..16ea397, bundle index-Bu7dIQSW.js. Live, real Chrome: typed "q" ->
  2 galleries (Double Q Gallery, Erynne Byrd-Quigtar); "pa" -> 24, Pablo Bogdan, Pace, Page
  Waterman first; "pace" -> Pace Gallery first; "whi" -> White Cube first. Typing test on Galleries
  and Artists, phone + desktop: 18/18, no page errors.

## Julie, end of December (relayed by the owner 2026-12-28, her words)

> i found some more issues. when i go to update or edit galleries and venues It does not have all the original fields such as opening hours. some are missing and i need to add them
> also the approval for events for claimed galleries is nto working
> they dont seem to know how to approve them so some of the events already passed
> can we have it so when they claim their account they can allow us to post the exhibitions for them but they still have the option to do it themselves as well

Owner (same day): "don't push"; Julie feels things keep breaking while others are fixed.
Checked in the code 2026-12-28 (nothing changed yet):

- L1 Edit galleries/venues is missing fields. CONFIRMED. Admin → Edit Listings
  (src/components/AdminEditListingsPanel.jsx) edits only name, logo, cover, claim email, type,
  address, partnership, based in, website, Instagram, bio, disciplines. Missing although the
  listing has them (and the gallery's own Edit Profile form shows them): opening hours, phone,
  contact email, Facebook, LinkedIn, Twitter, TikTok, seeking, budget, SEO title/description/
  keywords, map pin. Saving does NOT wipe them (only the shown fields are sent). Also: "Based in"
  is a chapter-only dropdown, so a Boston/Zurich/Bangkok listing cannot show its city, and a
  listing with none would be saved as the first chapter. Add Listing has no opening hours either.
- L2 Claimed galleries do not approve their events. CONFIRMED how it fails: the only place a
  gallery can approve is a box on /notifications, hidden while empty, with no link from their
  own gallery page; the admin's "Awaiting organiser" tab can only Edit or Reject (no publish on
  their behalf, the database allows only the owner, 034 ai_event_organiser_review); a waiting
  event stays there after it ends. The "event awaiting your approval" email exists (037) but
  only sends if Admin → Emails is switched on and the mail key is set — NOT verified on live.
- L3 Let a gallery, when claiming, allow AFC to post its exhibitions, while still posting itself.
  Not built. Needs a per-listing permission and a database change (TEST first, then live).

Live, read-only (2026-12-28, GETs with the service key, nothing written): email sending ON, test
mode OFF since 2026-12-10. 7 events waiting on galleries: Bernheim | Zürich 5 (2 already ended,
oldest waiting 32 days), Galerie Andres Thalmann 2 (20 days). 10 claimed galleries/venues. The
galleries' first "awaiting your approval" emails (5–9 Dec) went ONLY to the owner's test address
(test mode); after 10 Dec they got the 3-day reminders but never the original request. One real
"awaiting" email since (26 Dec). Main cause of L2, with the approval box being on /notifications only.

BUILT 2026-12-28 (v12, not pushed — owner: "don't push", test on localhost):
- L1 Admin → Edit Listings, galleries/venues: opening hours, phone, contact email (with a note it is
  not the claim email), Facebook, LinkedIn, X/Twitter, TikTok, SEO title/description/keywords.
  "Based in" stays the chapter dropdown (the Galleries/Venues chapter filters match on it;
  verify:adminpanel guards that) but also offers "Not set" and the listing's own non-chapter city
  ("Boston, USA" used to DISPLAY as the first chapter). Saving no longer writes "" over fields that
  were never set, and a listing with no city is no longer saved as the first chapter. Add Listing:
  opening hours, phone, contact email; it no longer saves the NEXT listing with no city (the reset
  cleared based_in while the dropdown still showed the first chapter).
- L2 The gallery's owner sees "Events to approve" on their OWN gallery page (not only
  /notifications); ended shows are not offered (the database refuses them anyway, 034). Admin →
  AI Events: a show that ended while waiting on a gallery moves to History ("Ended before the
  gallery answered").
- L3 Migration 044_afc_may_publish (+ revert): collector_profile.afc_may_publish (NULL = not asked).
  When on, Julie's Approve publishes a claimed gallery's event at once; new admin action
  "Publish now (the gallery allows it)" for events already waiting. The owner answers on their own
  page ("Yes, Art Future Club may publish them" / "No, I will approve each one", changeable); Julie
  can tick it in Edit Listings once a gallery agrees (only shown for claimed listings). Galleries
  that already claimed start NOT allowed (unanswered) — nothing changes for them until they or
  Julie say so. 044 is generated from 036's function body by a script (4 edits, each matched once)
  and refuses to run if the database's ai_event_review is not 036's (md5 of the body), so nothing
  unseen is overwritten. Publishing on a gallery's behalf goes through 'new' so the admin is not
  emailed "the gallery replied". Rehearsed in PGlite 22/22 (run 4 times; the very first run failed
  once while applying and could not be reproduced). NOT RUN on TEST or live yet.
- Also: artwork page no longer shows a bare "USD" for a work for sale without a price (to-do 1);
  article pages look up by readable address first, so no failing request on every article (to-do 7).
- Tests: verify:adminforms 25 -> 48 (new L1 checks, and the test helper now loads each panel fresh —
  it had been silently reusing the first stub); verify:ai-events 269 -> 284 (L2/L3).

## Julie, 28/12 (WhatsApp, relayed by the owner 2026-12-29, her words)

> [14:17, 28/12/2026] also gallery in the middle on the editorials is no longer in the middle when i just posted it ended up at the end
> [14:18, 28/12/2026] would we be able to add likes, comment and share to the articles as well? somewhere where its pretty obvious?
> [14:25, 28/12/2026] also i just noticed the articles are still not able to edit the type (bold headers etc.) or layout it i seperate by a return button, it still connects the information in a paragraph form unless i put a space between each one

Checked 2026-12-29 (live read-only, 128 articles, all published):
- M1 Gallery at the end. Her article of 28/12 ("Hyper-Border: The Expanded Screen", 10 paragraphs,
  22 images) is saved with layout image_after_intro = Intro image ticked, "Gallery in Middle" NOT
  ticked, which puts the gallery at the end. New articles start with "Gallery in Middle" off; that
  default has not changed since August (git), so nothing broke — but 110 of 128 articles use a
  middle layout, so off is the wrong default for her.
- M2 Likes, comments, share on articles: none of the three is on the article page today. The
  like/comment tables accept any target type since 011; no database change needed.
- M3 Single Return: text is split into paragraphs only at a blank line (src/lib/articleText.js), and
  the page joins the lines of a paragraph. 68 of 128 articles have single Returns inside a paragraph
  — mostly exhibition details (title / dates / venue on separate lines) now shown run together.
  Headings: the "+ Add heading" button (B4) exists, but no article has ever used one (0 of 128).
  Bold: 2 articles already contain **…** meant as bold ("fiber heart", "Southside arts hub"),
  currently shown with the asterisks.

BUILT 2026-12-29 (local commit, not pushed):
- M1: a NEW article starts with "Gallery in Middle" ticked (ArticleForm). Existing articles keep
  their saved layout. Her 28/12 article is unchanged: tick "Gallery in Middle" and save it (live
  data is not changed from here).
- M2: article page has a bar under the byline (Like, Comments link, share icons) and, after the
  text, "Share" buttons plus an open Comments section. Uses the existing Like/Comment/Share
  components with target type "article". One Like button only (two would each count separately).
  CommentsSection gained an optional defaultOpen (other pages unchanged).
- M3: a single Return is now a line break inside the paragraph; an empty line is still a new
  paragraph (so image placement is unchanged). **words** show in bold, also in the 2 articles
  that already had them. The editor has a toolbar on top of the text box: "+ Add heading" and
  "B" (bold the selected words). Crawler text drops the ** markers.
- Tests: verify:headings now 44 checks (adds line breaks, bold, toolbar, M1 default, M2 wiring).

Live test 2026-12-29 (Claude in Chrome, logged in as admin, test changes reversed):
all run checks PASS (gallery fields + save/restore, Add Listing fields, AI Events notes,
editor line breaks/heading/bold/draft, like 0->1->0, comment, share, old articles, phone width).
Skipped on purpose: ticking Bernheim's "may publish" (no consent) - covered on TEST (ui-test-l3 17/17).
Test draft and test comment deleted by exact id afterwards; Bernheim unchanged (hours, not answered).
Found: Google Maps on gallery pages shows "can't load Google Maps correctly" -
BillingNotEnabledMapError (Google Cloud billing for the Maps key; not code).
Found: Hyper-Border's closing details are typed on ONE line in the text (no Returns), so they show
on one line - press Return between them. Nigel Hall event: venue "Galerie Andres Thalmann Paris"
with a Zurich address (data to check). Editor said "live preview on the right" on narrow screens
where the preview is hidden - wording now only shows on wide screens.
