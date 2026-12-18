/**
 * SUPABASE PROVIDER — production backend.
 *
 * Implements exactly the same contract as providers/mock.js, so switching
 * between them is a one-line change in src/api/base44Client.js and no page or
 * component needs to change.
 *
 * CONTRACT (components depend on all four — do not "improve" them):
 *   1. list/filter resolve to a BARE ARRAY, never { data }
 *   2. create resolves to the created row INCLUDING its generated id
 *   3. get REJECTS when the row is missing (ArticleReader relies on this to
 *      fall through from an id lookup to a slug lookup)
 *   4. UploadFile resolves to { file_url }
 */

import { createClient } from "@supabase/supabase-js";
// Relative, not the @ alias: verify-supabase.mjs loads this file under plain
// node, which does not resolve vite aliases. mock.js imports ../../lib/slugs.js
// for the same reason.
import { addressCandidates, matchPrecision } from "../../lib/addressQuery.js";
import { isImageFile, isWebpBytes, toWebp } from "../../lib/toWebp.js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

// This module is always imported so the facade can choose between backends at
// runtime. It must therefore NOT throw when credentials are absent — in that
// case the facade selects the demo provider and nothing here is ever called.
export const supabase = url && anonKey
  ? createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

function client() {
  if (!supabase) {
    throw new Error(
      "Supabase is not configured. Set VITE_SUPABASE_URL and " +
        "VITE_SUPABASE_ANON_KEY in .env (see .env.example)."
    );
  }
  return supabase;
}

/* ------------------------------------------------- entity name -> table name */

const TABLES = {
  Article: "article",
  ArtistProfile: "artist_profile",
  CollectedWork: "collected_work",
  CollectorProfile: "collector_profile",
  Comment: "comment",
  Event: "event",
  Follow: "follow",
  ForumPost: "forum_post",
  ForumReply: "forum_reply",
  GalleryWork: "gallery_work",
  Inquiry: "inquiry",
  Like: "like",
  Message: "message",
  NewsletterSubscriber: "newsletter_subscriber",
  Notification: "notification",
  OpenCall: "open_call",
  // A1: profile type change requests and the archive of replaced profiles (027).
  ProfileSwitchRequest: "profile_switch_request",
  // B10: a member's named collections (029).
  Collection: "collection",
  ProfileArchive: "profile_archive",
  Subscription: "subscription",
  // Which derived notifications this member has already read. See migration
  // 018 — the notifications themselves are derived and never stored.
  NotificationRead: "notification_read",
  // Roles live on profiles; the admin members panel reads and updates them.
  // Since 020 this table is readable only by its owner and by admins, because
  // it also holds every member's email address.
  Profile: "profiles",
  /*
   * The three columns of `profiles` that are genuinely public: id, full_name,
   * role. A view, added by migration 020.
   *
   * Anything on a public page that needs something about another member reads
   * THIS, never Profile. The table's read policy used to be `using (true)`,
   * which — because RLS filters rows and not columns — handed the anon key in
   * the browser bundle every member's email and a list of which accounts were
   * administrators.
   */
  PublicProfile: "profiles_public",
  /*
   * artist_profile and collector_profile unioned into one pageable list, added
   * by migration 021. READ-ONLY, and admin-only in practice: it carries
   * claim_email and status, and runs with security_invoker so the caller's own
   * RLS applies. The admin panel reads this and writes through ArtistProfile /
   * CollectorProfile, choosing by the `kind` column.
   */
  AdminListing: "admin_listings",
  // C8: the weekly AI check (034). Drafts change only through the two review
  // functions below; these are read by admins (and an organiser's own drafts).
  AiEventDraft: "ai_event_draft",
  AiEventSource: "ai_event_source",
  AiEventRun: "ai_event_run",
  AiEventSettings: "ai_event_settings",
  // Batch F (037): admins only.
  EmailSettings: "email_settings",
  EmailOutbox: "email_outbox",
  // C2 (041): news posts and reviews on gallery / venue / directory pages.
  ProfileNews: "profile_news",
  ProfileReview: "profile_review",
};

/* ------------------------------------------------------------ query helpers */

/**
 * Sort strings are Base44-style: "-created_date" descending, "start_date"
 * ascending. nullsFirst:false keeps rows with a null sort key at the end,
 * matching how the demo provider and the original backend ordered them.
 */
function applySort(query, sort) {
  if (!sort) return query;
  const desc = sort.startsWith("-");
  const column = desc ? sort.slice(1) : sort;
  return query.order(column, { ascending: !desc, nullsFirst: false });
}

/**
 * The whole filter language the app uses: equality, plus { $in: [...] }.
 * ($ne is supported too, for parity with the demo provider.)
 */
function applyWhere(query, where = {}) {
  for (const [column, condition] of Object.entries(where)) {
    if (condition && typeof condition === "object" && !Array.isArray(condition)) {
      if ("$in" in condition) {
        query = query.in(column, condition.$in);
        continue;
      }
      if ("$ne" in condition) {
        query = query.neq(column, condition.$ne);
        continue;
      }
    }
    query = condition === null ? query.is(column, null) : query.eq(column, condition);
  }
  return query;
}

/**
 * Case-insensitive "contains" across several columns, as one OR.
 *
 * Commas and parentheses separate terms in PostgREST's or() syntax, so a query
 * containing either would change the meaning of the filter rather than being
 * searched for. They are stripped rather than escaped: that syntax has no
 * escape for them, and a search box is not worth a 400.
 */
function applySearch(query, search) {
  const q = (search && search.q ? search.q : "").trim().replace(/[,()]/g, " ").trim();
  const columns = (search && search.columns) || [];
  if (!q || !columns.length) return query;
  return query.or(columns.map((c) => c + ".ilike.*" + q + "*").join(","));
}

function fail(error, context) {
  const err = new Error(error?.message || `${context} failed`);
  err.status = error?.code === "PGRST116" ? 404 : error?.status;
  err.cause = error;
  throw err;
}

/* ------------------------------------------------- a column that isn't there */

/**
 * PostgREST's error for selecting a column that does not exist.
 *
 * THIS TOOK THE SITE DOWN, so it is worth being precise about.
 *
 * Naming columns instead of `select("*")` is a large performance win, but it
 * couples the deployed front end to the deployed schema. When `slug` was added
 * to eleven column lists and the migration that creates the column had not yet
 * been run, every one of those queries came back 400 — not "no slug", but no
 * rows at all. The artists directory, the galleries, the venues, the events, the
 * city chapters, the maps and the notifications were all simply empty.
 *
 * A missing column must degrade to a missing FIELD, never to a missing page. So
 * the offending column is dropped and the query retried once. The moment the
 * migration runs, the first attempt succeeds and this never engages again.
 */
const UNDEFINED_COLUMN = "42703";

/** `column artist_profile.slug does not exist` -> `slug` */
function missingColumnFrom(error) {
  if (!error || error.code !== UNDEFINED_COLUMN) return null;
  const m = /column\s+(?:[\w.]+\.)?"?([\w]+)"?\s+does not exist/i.exec(error.message || "");
  return m ? m[1] : null;
}

/**
 * Run a select, and if it fails only because one named column is absent from
 * the database, drop that column and run it again.
 *
 * @param build   (columns) => a PostgREST query for that column list
 * @param columns the requested column list, or undefined for every column
 * @param label   used in the error message when it genuinely fails
 */
async function selectTolerantly(build, columns, label) {
  const { data, error } = await build(columns || "*");
  if (!error) return data ?? [];

  const missing = missingColumnFrom(error);
  // `*` cannot name a missing column, so there is nothing to retry without.
  if (!missing || !columns) fail(error, label);

  const reduced = columns
    .split(",")
    .map((c) => c.trim())
    .filter((c) => c && c !== missing)
    .join(",");
  if (!reduced || reduced === columns) fail(error, label);

  if (typeof console !== "undefined") {
    console.warn(
      `[afc] ${label}: column "${missing}" is not in the database yet — ` +
        "returning rows without it. Run the pending migration."
    );
  }

  const retry = await build(reduced);
  if (retry.error) fail(retry.error, label);
  return retry.data ?? [];
}

/* ----------------------------------------------------------------- entities */

function entity(name) {
  const table = TABLES[name];

  return {
    /**
     * `columns` is OPTIONAL and defaults to every column, so every existing
     * call site is unaffected.
     *
     * It exists because `select("*")` was pulling far more than any page
     * rendered: the editorial section on the home page downloaded the full
     * body text of all 106 articles — 637 kB — in order to show one headline
     * and one cover image. Naming the columns takes that to a few kB.
     *
     * Pass a PostgREST column list, e.g. "id,display_name,avatar_url".
     * Always include `id`: React keys and every link are built from it.
     */
    async list(sort, limit, columns) {
      return selectTolerantly(
        (cols) => {
          let q = applySort(client().from(table).select(cols), sort);
          if (limit) q = q.limit(limit);
          return q;
        },
        columns,
        `${name}.list`
      );
    },

    async filter(where, sort, limit, columns) {
      return selectTolerantly(
        (cols) => {
          let q = applySort(applyWhere(client().from(table).select(cols), where), sort);
          if (limit) q = q.limit(limit);
          return q;
        },
        columns,
        `${name}.filter`
      );
    },

    /**
     * One page of rows, plus the total number that match.
     *
     * list() and filter() deliberately return a bare array, which is why this
     * is a separate method rather than a new argument on them: every existing
     * call site keeps its shape, and only a caller that needs to paginate has
     * to deal with { rows, count }.
     *
     * The count is what makes truncation impossible to hide. A capped list that
     * silently drops its oldest rows is the fault this exists to prevent, so
     * callers should render the total, not only the page.
     *
     *   const { rows, count } = await Entity.page({
     *     where: { status: "pending" },
     *     search: { q: "ines", columns: ["display_name", "claim_email"] },
     *     sort: "-created_date", limit: 50, offset: 100,
     *     columns: "id,display_name",
     *   });
     *
     * `search` is an OR of case-insensitive contains across the named columns.
     * A missing or empty q applies no search at all.
     */
    async page({ where, search, sort, limit = 50, offset = 0, columns } = {}) {
      const build = (cols) => {
        let q = client().from(table).select(cols, { count: "exact" });
        q = applyWhere(q, where);
        q = applySearch(q, search);
        q = applySort(q, sort);
        return q.range(offset, offset + limit - 1);
      };

      let res = await build(columns || "*");
      // Same tolerance as selectTolerantly: a column the database does not have
      // yet must degrade to a missing field, never to an empty page.
      const missing = missingColumnFrom(res.error);
      if (missing && columns) {
        const reduced = columns.split(",").map((c) => c.trim())
          .filter((c) => c && c !== missing).join(",");
        if (reduced && reduced !== columns) {
          if (typeof console !== "undefined") {
            console.warn(
              "[afc] " + name + ".page: column \"" + missing + "\" is not in the " +
                "database yet — returning rows without it. Run the pending migration."
            );
          }
          res = await build(reduced);
        }
      }
      if (res.error) fail(res.error, name + ".page");
      return { rows: res.data ?? [], count: res.count ?? 0 };
    },

    async get(id) {
      const { data, error } = await supabase
        .from(table)
        .select("*")
        .eq("id", id)
        .single();
      // .single() errors when zero rows match — which is the behaviour
      // ArticleReader depends on. Do not soften this to return null.
      if (error) fail(error, `${name}.get`);
      return data;
    },

    async create(payload) {
      const { data, error } = await supabase
        .from(table)
        .insert(payload)
        .select()
        .single();
      if (error) fail(error, `${name}.create`);
      return data;
    },

    async update(id, payload) {
      const { data, error } = await supabase
        .from(table)
        .update(payload)
        .eq("id", id)
        .select()
        .single();
      if (error) fail(error, `${name}.update`);
      return data;
    },

    async delete(id) {
      const { error } = await client().from(table).delete().eq("id", id);
      if (error) fail(error, `${name}.delete`);
      return { id };
    },
  };
}

export const entities = Object.fromEntries(
  Object.keys(TABLES).map((n) => [n, entity(n)])
);

/* --------------------------------------------------------------------- auth */

/**
 * The app expects { id, email, full_name, role }. Supabase's auth.users has
 * only id and email, so full_name and role come from the profiles table.
 */
async function currentUser() {
  const {
    data: { user },
  } = await client().auth.getUser();
  if (!user) {
    const err = new Error("Not authenticated");
    err.status = 401;
    throw err;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, role")
    .eq("id", user.id)
    .maybeSingle();

  return {
    id: user.id,
    email: user.email,
    full_name: profile?.full_name || user.email?.split("@")[0] || "",
    // Never trust a client-side default here: the real gate is RLS +
    // trg_protect_role in the database. This value only drives UI visibility.
    role: profile?.role || "user",
  };
}

export const auth = {
  me: currentUser,

  /**
   * Subscribe to auth events. ResetPassword uses this to know when the client
   * has finished turning a recovery link into a session — the URL fragment is
   * consumed and cleared before React renders, so it cannot be read directly.
   */
  /**
   * Attach any profile that was pre-made for this member's email address.
   *
   * Runs a SECURITY DEFINER function rather than an update: linking a profile
   * means setting user_id, which members are rightly forbidden from doing.
   * The function performs that one narrow action after checking the caller's
   * own verified email. Requires migration 013.
   *
   * Returns the kinds claimed, e.g. ["artist"], or [] when there was nothing.
   */
  async claimMyProfile() {
    const { data, error } = await client().rpc("claim_my_profile");
    if (error) return [];   // not fatal: the member simply has nothing to claim
    return (data || []).map((r) => r.claimed).filter(Boolean);
  },

  /**
   * May the current visitor see Open Calls, and post one? (B9)
   *
   * Asked of the database (migration 026) rather than worked out here, so
   * the page and the read policy can never disagree about who is premium.
   * Any failure answers "no": a locked page is the safe way to be wrong.
   * `failed` tells the page it was a failure, not a "no", so it can offer
   * to try again rather than tell a paying member to upgrade.
   */
  async openCallAccess() {
    let data, error;
    try {
      ({ data, error } = await client().rpc("open_call_access"));
    } catch (e) {
      error = e;
    }
    if (error) return { can_view: false, can_post: false, failed: true };
    const row = Array.isArray(data) ? data[0] : data;
    return { can_view: !!row?.can_view, can_post: !!row?.can_post };
  },

  /**
   * May the current visitor see collectors? (B10, migration 029: admins,
   * premium members, and collectors themselves.) Asked of the database so
   * the page and the read policy agree. `failed` marks a failure rather
   * than a "no", so the page can offer to try again.
   */
  async canSeeCollectors() {
    let data, error;
    try { ({ data, error } = await client().rpc("can_see_collectors")); } catch (e) { error = e; }
    if (error) return { allowed: false, failed: true };
    return { allowed: data === true };
  },

  /*
   * Changing profile type (A1, migration 027). Each runs one database
   * function, which checks who is asking; the member's own profile is never
   * written from the browser for this. Errors carry the database's own
   * wording, which is written for members to read.
   */
  async requestProfileSwitch({ toType, discipline = null, reason = null }) {
    const { data, error } = await client().rpc("request_profile_switch", { p_to_type: toType, p_discipline: discipline, p_reason: reason });
    if (error) throw new Error(error.message);
    return data;
  },
  async cancelProfileSwitch() {
    const { data, error } = await client().rpc("cancel_profile_switch");
    if (error) throw new Error(error.message);
    return data;
  },
  async reviewProfileSwitch({ requestId, approve, note = null }) {
    const { data, error } = await client().rpc("review_profile_switch", { p_request: requestId, p_approve: approve, p_note: note });
    if (error) throw new Error(error.message);
    return data;
  },
  async restoreProfileArchive(archiveId) {
    const { data, error } = await client().rpc("restore_profile_archive", { p_archive: archiveId });
    if (error) throw new Error(error.message);
    return data;
  },

  /**
   * Newsletter signup for anyone (E2). Inserts WITHOUT asking for the row
   * back: the list is readable by admins only, so returning it made every
   * visitor's signup fail. An address already on the list is not an error.
   */
  async subscribeNewsletter({ email, source }) {
    const { error } = await client().from("newsletter_subscriber").insert({ email, consent: true, source });
    if (!error) return { already: false };
    if (error.code === "23505") return { already: true };
    throw new Error(error.message);
  },
  // C8 (034): every approval step is enforced inside the database.
  async reviewAiEvent({ draftId, action, patch = {}, note = null }) {
    const { data, error } = await client().rpc("ai_event_review", { p_draft: draftId, p_action: action, p_patch: patch, p_note: note });
    if (error) throw new Error(error.message);
    return data;
  },
  async organiserReviewAiEvent({ draftId, action, note = null }) {
    const { data, error } = await client().rpc("ai_event_organiser_review", { p_draft: draftId, p_action: action, p_note: note });
    if (error) throw new Error(error.message);
    return data;
  },
  /** Admin → Emails: send a test of one email, or send what is due now. */
  async emailAction(body) {
    const { data } = await client().auth.getSession();
    const res = await fetch("/api/email-send", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data?.session?.access_token || ""}` }, body: JSON.stringify(body) });
    const b = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(b.error || `Could not send (${res.status}).`);
    return b;
  },
  /** Admin "Run now": works for a short while; call again until done. */
  async runAiEventCheck() {
    const { data } = await client().auth.getSession();
    const res = await fetch("/api/ai-events", { method: "POST", headers: { Authorization: `Bearer ${data?.session?.access_token || ""}` } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `The check could not run (${res.status}).`);
    return body;
  },

  onAuthStateChange(callback) {
    return client().auth.onAuthStateChange((event) => callback(event));
  },

  async isAuthenticated() {
    const {
      data: { session },
    } = await client().auth.getSession();
    return !!session;
  },

  async loginViaEmailPassword(email, password, captchaToken) {
    const { data, error } = await client().auth.signInWithPassword({ email, password, ...(captchaToken ? { options: { captchaToken } } : {}) });
    if (error) throw new Error(error.message);
    return { access_token: data.session?.access_token, user: await currentUser() };
  },

  async register({ email, password, full_name, captchaToken }) {
    const { data, error } = await client().auth.signUp({
      email,
      password,
      options: { data: { full_name: full_name || "" }, ...(captchaToken ? { captchaToken } : {}) },
    });
    if (error) throw new Error(error.message);

    // When "Confirm email" is OFF in the Supabase dashboard, signUp returns a
    // session immediately and there is no code to enter. When it is ON, there
    // is no session yet and the user must supply the emailed token. Reporting
    // which happened lets the UI adapt without a code change either way.
    return { ok: true, needsVerification: !data.session };
  },

  /**
   * Requires one dashboard change: set the "Confirm signup" email template to
   * use {{ .Token }} instead of {{ .ConfirmationURL }}, so users receive a
   * 6-digit code. That matches the existing Register.jsx UI exactly.
   */
  async verifyOtp({ email, otpCode }) {
    const { data, error } = await client().auth.verifyOtp({
      email,
      token: String(otpCode),
      type: "signup",
    });
    if (error) throw new Error(error.message);
    return { access_token: data.session?.access_token, user: await currentUser() };
  },

  async resendOtp(email, captchaToken) {
    const { error } = await client().auth.resend({ type: "signup", email, ...(captchaToken ? { options: { captchaToken } } : {}) });
    if (error) throw new Error(error.message);
    return { ok: true };
  },

  async resetPasswordRequest(email, captchaToken) {
    const { error } = await client().auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
      ...(captchaToken ? { captchaToken } : {}),
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  },

  /**
   * Supabase delivers a recovery session via the URL fragment, which the
   * client picks up automatically (detectSessionInUrl). By the time the user
   * reaches this form they are already in a recovery session, so the reset is
   * simply an update to the password.
   */
  async resetPassword({ newPassword }) {
    const { error } = await client().auth.updateUser({ password: newPassword });
    if (error) throw new Error(error.message);
    return { ok: true };
  },

  setToken() {
    /* handled by the Supabase client's own session persistence */
  },

  async loginWithProvider(provider = "google", redirectTo = "/") {
    const { error } = await client().auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}${redirectTo}` },
    });
    if (error) throw new Error(error.message);
  },

  async logout(redirectTo) {
    await client().auth.signOut();
    if (typeof window !== "undefined") {
      window.location.href =
        typeof redirectTo === "string" && redirectTo.startsWith("/") ? redirectTo : "/";
    }
  },

  redirectToLogin() {
    if (typeof window !== "undefined") window.location.href = "/login";
  },
};

/* ------------------------------------------------------------- integrations */

const BUCKET = "uploads";

/*
 * Every image is converted to verified WebP before upload — see
 * src/lib/toWebp.js for why the old "compress if worthwhile" path was
 * replaced. Non-images (PDFs) are uploaded unchanged.
 */
async function prepareUpload(file) {
  if (!isImageFile(file)) return file;
  const webp = await toWebp(file);
  // Belt and braces: never let a non-WebP image reach storage.
  if (!isWebpBytes(new Uint8Array(await webp.slice(0, 12).arrayBuffer()))) {
    throw new Error("Image conversion failed — nothing was uploaded. Please try again.");
  }
  return webp;
}

async function UploadFile({ file }) {
  if (!file) throw new Error("No file provided");

  const optimised = await prepareUpload(file);
  const {
    data: { user },
  } = await client().auth.getUser();

  const safeName = optimised.name.replace(/[^\w.\-]/g, "_");
  const path = `${user?.id ?? "public"}/${crypto.randomUUID()}-${safeName}`;

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, optimised, { cacheControl: "31536000", upsert: false });
  if (error) throw new Error(error.message);

  const { data } = client().storage.from(BUCKET).getPublicUrl(path);
  return { file_url: data.publicUrl };
}

async function InvokeLLM() {
  // Deliberately not wired up. Its only caller generated a "thanks, we'll be
  // in touch" acknowledgement, which a transactional email does better and
  // without putting an LLM key in the infrastructure.
  return {
    text: "Thank you for your enquiry. The AFC team will be in touch within 3 business days.",
  };
}

export const integrations = { Core: { UploadFile, InvokeLLM } };

/* ---------------------------------------------------------------- functions */

/**
 * Geocoding without a deployed Edge Function.
 *
 * OpenStreetMap's Nominatim allows cross-origin browser requests, so address
 * lookup can work straight from the page. This keeps "Locate address" working
 * before anyone installs the Supabase CLI, and stays as a fallback afterwards.
 *
 * Nominatim's usage policy allows roughly one request per second, which suits
 * a human typing an address into a form.
 */
const nominatimSleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One Nominatim lookup. Returns the hit, or null when nothing matched. */
async function nominatimSearch(query) {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", query);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "1");
  url.searchParams.set("addressdetails", "1");

  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Address lookup failed (${res.status})`);
  const [hit] = await res.json();
  return hit || null;
}

async function geocodeInBrowser({ address }) {
  if (!address) throw new Error("Address is required");

  /*
   * Each simplification in turn, stopping at the first that resolves. A Hong
   * Kong gallery address opens with a floor and unit that Nominatim cannot
   * match at all — see src/lib/addressQuery.js. The stored address is never
   * altered; only the query is.
   */
  const candidates = addressCandidates(address);
  for (let i = 0; i < candidates.length; i++) {
    const hit = await nominatimSearch(candidates[i]);
    if (hit) {
      const a = hit.address ?? {};
      return {
        lat: parseFloat(hit.lat),
        lng: parseFloat(hit.lon),
        placename:
          a.suburb || a.neighbourhood || a.city_district || a.city || a.town || address,
        region: [a.city || a.town || a.state, a.country].filter(Boolean).join(", "),
        display_name: hit.display_name,
        // So the page can say the pin is the street or district rather than
        // the door, instead of implying a precision we do not have.
        precision: matchPrecision(i),
        matched: candidates[i],
      };
    }
    // Nominatim's policy is about one request a second. Only pause when there
    // is another attempt to make.
    if (i < candidates.length - 1) await nominatimSleep(1100);
  }

  throw new Error(
    "Address not found. Check the street name and city, or drop the building name."
  );
}

async function invoke(name, payload) {
  const body = payload || {};
  try {
    const { data, error } = await client().functions.invoke(name, { body });

    // supabase-js reports any non-2xx as a generic "non-2xx status code" and
    // discards the body, so the function's own explanation is lost. Read it
    // off the FunctionsHttpError context instead.
    if (error) {
      let detail = "";
      try {
        const res = error?.context;
        if (res && typeof res.json === "function") {
          const parsed = await res.json();
          detail = parsed?.error || parsed?.message || "";
        }
      } catch {
        /* body was not JSON */
      }
      throw new Error(detail || error.message);
    }

    if (data) return data;
    throw new Error("Empty response");
  } catch (err) {
    // The Edge Functions are an optional deployment step. Geocoding has a
    // browser-side equivalent, so fall back rather than failing the feature.
    if (name === "geocodeAddress") return geocodeInBrowser(body);
    throw err;
  }
}

export const functions = { invoke };

export const BACKEND = "supabase";