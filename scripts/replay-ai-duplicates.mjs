/**
 * What the duplicate rules would do with the drafts on a project, READ-ONLY.
 *   npx vite-node scripts/replay-ai-duplicates.mjs [live|test]
 */
import { readFileSync } from "node:fs";
import { classify, draftSection, matchKey } from "../src/lib/aiEvents.js";
const E = Object.fromEntries(readFileSync(".env", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const live = process.argv[2] !== "test";
const U = live ? E.VITE_SUPABASE_URL : E.COPY_SUPABASE_URL, K = live ? E.SUPABASE_SERVICE_ROLE_KEY : E.COPY_SUPABASE_SERVICE_ROLE_KEY;
const g = async (q) => (await fetch(`${U}/rest/v1/${q}`, { headers: { apikey: K, Authorization: `Bearer ${K}` } })).json();
const D = await g("ai_event_draft?select=id,title,state,match_key,start_date,end_date,source_id,source_url,event_id,duplicate_of,flags,created_date,ai_event_source(name)&limit=2000&order=created_date");
const EV = await g("event?select=id,title,venue,organizer_name,start_date,end_date&limit=2000");
const open = D.filter((d) => d.state === "new" || d.state === "changes");
const r = { waiting: open.length, wouldSkip: [], flaggedNow: 0, flaggedAfter: [], sibling: [], ended: [] };
for (const d of open) {
  const others = EV.filter((e) => e.id !== d.duplicate_of || true);
  const k = classify({ ...d, venue: d.ai_event_source?.name }, D.filter((x) => x.id !== d.id && x.source_id === d.source_id), others, d.ai_event_source?.name || "");
  if (d.duplicate_of) r.flaggedNow++;
  if (k.action === "skip" && k.reason === "on_site") r.wouldSkip.push(d.title);
  else if (k.duplicate_of && !d.duplicate_of) r.flaggedAfter.push(d.title);
  if (k.sibling) r.sibling.push(`${d.title} ~ ${k.sibling.title}`);
  if (draftSection(d) === "history") r.ended.push(`${d.title} (${d.end_date || d.start_date})`);
}
console.log(JSON.stringify(r, null, 1));
void matchKey;
