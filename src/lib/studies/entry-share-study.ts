// THE ENTRY-LEVEL SHARE BY FIELD, ONE DATED EDITION AT A TIME (get found, round 24).
//
// What share of each field's open postings are entry-level. "Entry-level" is
// OUR CLASSIFICATION (supabase/functions/job-board/experience.ts), never an
// employer's label, and the section says so before any figure:
//   * a figure in the posting's own title or description asking for at most
//     ENTRY_YEARS_MAX years (a "preferred" / "a plus" figure does not bind)
//     makes it entry-level; the highest binding figure wins;
//   * with no figure, a title word (intern, trainee, apprentice, junior,
//     graduate, new grad, entry-level, early career) and no senior word does;
//   * with neither, the level an employer picked in its hiring system fills in
//     (Personio only, n1421);
//   * anything else is "unspecified". Unspecified postings are NOT left out:
//     they stay in each field's total and count as not entry-level.
// No error rate has been measured (no hand-judged sample for precision or
// recall). The one measured check is the daily label audit's contradiction
// count (job-board index.ts labelAudit), printed as exactly that.
//
// The field is ours too: the title classifier (categories.ts); its residue is
// "Other".
//
// Two stored records, never live reads:
//  1. src/data/studies/entry-share-<edition>.json: verbatim parts of three
//     anon answers captured once (get-found-1230/r24/requests.log):
//     get_stats_cache's entry_stats (get_entry_level_stats: the numerators,
//     TOP ENTRY_CACHE_FIELD_LIMIT fields only), the job-board "facets" answer
//     (refresh_job_board_facets' categoriesFacet: the denominators), and
//     get_audit_result's daily history (the contradiction counts). Both counts
//     use the same rule (still listed, inside the 30-day window; the round-24
//     test reads both SQL texts), but they are two counts made minutes apart,
//     so the per-field share is refused when they are further apart than
//     ENTRY_SHARE_MAX_GAP_MIN.
//  2. src/data/studies/entry-bands-<YYYY-MM>.json: the owner's read-only SQL
//     answer (get-found-1230/r24/owner-entry-bands.sql): every field, every
//     band, at one instant. NONE IS STORED YET, so ENTRY_BAND_READINGS is
//     empty and that part prints nothing.
//
// Every number printed comes from those files, a share computed from them, a
// constant declared below, or a count of rows: nothing is typed. Pure.
import { ENTRY_BANDS_FILES, ENTRY_SHARE_FILES } from "@/data/studies/editions";
import { BOARD_CATEGORY_LABELS } from "@/lib/board-category-labels";
import { PAY_STUDY_FINDING_MIN, PAY_STUDY_LICENCE, payStudyChartSvg, studyAxisMax, studyFormat, type StudyRow, type StudyStrings } from "@/lib/studies/pay-transparency-study";
import { editionsBlockHtml, fieldMoves, olderEditions, pointsDelta, sameBasis, type EditionChanges } from "@/lib/studies/study-editions";

export interface EntryShareEdition {
  edition: string;
  source: string;
  captured_at: string;
  note?: string;
  reading: {
    entry: { cache_computed_at: string; stale_parts: unknown[]; total_entry: number; by_category: Record<string, number> };
    fields: { refreshed_at: string; read_at: string; facets_carried: boolean; categories: Record<string, number> };
    label_audit: Array<{ at: string; sampled: number; entry_checked: number; entry_contradicted: number }>;
  };
  /**
   * The rules the figures were counted under, stored by the capture (round
   * 25), so an edition is compared only with one counted the same way.
   * Editions stored before then carry none and use RULES_BEFORE_CAPTURE.
   */
  rules?: EntryShareRules;
}

/** The counting rules an edition names (see the constants below). */
export interface EntryShareRules { entry_years_max: number; audit_years: number; window_days: number; cache_field_limit: number }

/** A stored answer of the owner's read-only SQL (r24/owner-entry-bands.sql). Counts only, one instant. */
export interface EntryBandReading {
  edition: string;
  computed_at: string;
  window_days: number;
  /** The audit's own pattern ("N+ years ... experience", N >= audit_years) run over EVERY entry-level posting with a description. */
  audit_years: number;
  fields: Array<{ category: string; postings: number; entry: number; mid: number; senior: number; expert: number; unspecified: number; entry_with_description: number; entry_contradicted: number }>;
}

/** The editions, newest first, from the generated registry (round 25): a new month is a stored file, never a typed import. */
export const ENTRY_SHARE_EDITIONS: readonly EntryShareEdition[] = ENTRY_SHARE_FILES as readonly EntryShareEdition[];
export const ENTRY_SHARE_LATEST: EntryShareEdition = ENTRY_SHARE_EDITIONS[0];
/** The owner's band readings, newest first. Empty until round 24's SQL is run. */
export const ENTRY_BAND_READINGS: readonly EntryBandReading[] = ENTRY_BANDS_FILES as readonly EntryBandReading[];
/** The band reading stored for an edition's month, if any (round 25: drawn only beside its own month's edition). */
export const entryBandsFor = (e: { edition: string }, all: readonly EntryBandReading[] = ENTRY_BAND_READINGS) => all.find((r) => r.edition === e.edition) ?? null;

export const ENTRY_SHARE_PATH = "/entry-level-index";
export const entryShareAnchor = (e: EntryShareEdition) => `study-${e.edition}`;
export const entryShareCsvPath = (e: EntryShareEdition) => `/data/entry-level-share-${e.edition}.csv`;
export const entryBandsCsvPath = (r: EntryBandReading) => `/data/entry-level-bands-${r.edition}.csv`;
/** The aggregate figures' licence: the data pages' default (SEO-F24), round 21's constant. */
export const ENTRY_SHARE_LICENCE = PAY_STUDY_LICENCE;

/** get_entry_level_stats keeps only this many fields in by_category (its LIMIT; the test reads the SQL). */
export const ENTRY_CACHE_FIELD_LIMIT = 12;
/** Both counts' window, in days (the SQL's interval; the test reads both texts). */
export const ENTRY_SHARE_WINDOW_DAYS = 30;
/** The most years a binding figure may ask for and still be entry-level (experience.ts bandFromYears). */
export const ENTRY_YEARS_MAX = 2;
/** The label audit counts an entry posting as contradicted when its text asks this many years or more (index.ts). */
export const ENTRY_AUDIT_YEARS = 3;
/** The numerators and denominators may be at most this many minutes apart, or no field share is drawn. */
export const ENTRY_SHARE_MAX_GAP_MIN = 60;
/** A ranked finding names only fields with at least this many postings (round 21's floor). */
export const ENTRY_SHARE_FINDING_MIN = PAY_STUDY_FINDING_MIN;

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const esc = (s: unknown) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fill = (s: string | undefined, vars: Record<string, string | number>) =>
  String(s ?? "").replace(/\{\{(\w+)\}\}/g, (_, k) => String(vars[k] ?? ""));
const share1 = (n: number, of: number) => (of > 0 ? Math.round((1000 * n) / of) / 10 : 0);
const stamp = (iso: string) => { const d = new Date(iso).toISOString(); return `${d.slice(0, 10)} ${d.slice(11, 16)} UTC`; };
const isoZ = (iso: string) => new Date(iso).toISOString().replace(/\.\d{3}Z$/, "Z");
const label = (k: string) => (BOARD_CATEGORY_LABELS as Record<string, string>)[k] ?? k;

export interface EntryFieldRow { key: string; label: string; postings: number; entry: number | null; pct: number | null }

/**
 * The most minutes that can lie between the numerators' count and the
 * denominators' count (review M4). refreshed_at is the stamp of the refresh
 * pass, not the moment refresh_job_board_facets ran: that count ran after the
 * stamp and before we read the answer (read_at). So it ran somewhere in
 * [refreshed_at, read_at], and the gap is bounded by the farther end.
 * Rounded up; NaN when a stamp is unreadable or out of order.
 */
export function entryShareGapMinutes(e: EntryShareEdition): number {
  const c = Date.parse(e.reading.entry.cache_computed_at);
  const lo = Date.parse(e.reading.fields.refreshed_at);
  const hi = Date.parse(e.reading.fields.read_at);
  if (![c, lo, hi].every(Number.isFinite) || lo > hi) return NaN;
  return Math.ceil(Math.max(Math.abs(c - lo), Math.abs(hi - c)) / 60_000);
}

/** May the per-field shares be drawn? Both counts fresh, close together, and every numerator within its denominator. */
export function entryShareDrawable(e: EntryShareEdition): boolean {
  const { entry, fields } = e.reading;
  if (!entry || !fields || fields.facets_carried) return false;
  if (![entry.cache_computed_at, fields.refreshed_at, fields.read_at].every((t) => typeof t === "string" && Number.isFinite(Date.parse(t)))) return false;
  if (Array.isArray(entry.stale_parts) && entry.stale_parts.includes("entry_stats")) return false;
  const gap = entryShareGapMinutes(e);
  if (!Number.isFinite(gap) || gap > ENTRY_SHARE_MAX_GAP_MIN) return false;
  const open = Object.values(fields.categories ?? {}).reduce((s, n) => s + (isNum(n) && n > 0 ? n : 0), 0);
  if (!isNum(entry.total_entry) || open <= 0 || entry.total_entry > open) return false;
  return Object.entries(entry.by_category ?? {}).every(([k, n]) => isNum(n) && n >= 0 && isNum(fields.categories?.[k]) && n <= fields.categories[k]);
}

/** Every field the board counts: named fields with a share (highest first), Other, then the fields the cache does not split. */
export function entryShareFields(e: EntryShareEdition): EntryFieldRow[] {
  const cats = e.reading.fields.categories ?? {};
  const by = e.reading.entry.by_category ?? {};
  const rows = Object.entries(cats)
    .filter(([, n]) => isNum(n) && n > 0)
    .map(([k, n]) => ({ key: k, label: label(k), postings: n, entry: isNum(by[k]) ? by[k] : null, pct: isNum(by[k]) ? share1(by[k], n) : null }));
  const named = rows.filter((r) => r.key !== "other" && r.pct !== null).sort((a, b) => b.pct! - a.pct! || b.postings - a.postings);
  const other = rows.filter((r) => r.key === "other");
  const unsplit = rows.filter((r) => r.key !== "other" && r.pct === null).sort((a, b) => b.postings - a.postings || a.key.localeCompare(b.key));
  return [...named, ...other, ...unsplit];
}

/** All open postings: the entry-level count over the sum of the field counts (the same denominator the fields use, so the rows add up). */
export function entryShareOverall(e: EntryShareEdition): { entry: number; open: number; pct: number } {
  const open = Object.values(e.reading.fields.categories ?? {}).reduce((s, n) => s + (isNum(n) && n > 0 ? n : 0), 0);
  const entry = e.reading.entry.total_entry;
  return { entry, open, pct: share1(entry, open) };
}

/**
 * The fields the cache does not split, together: their entry-level postings
 * are the total less the split ones. Null when that does not add up. (total_entry
 * also counts a posting with no field, which by_category leaves out; there are
 * none today, since the field counts' jsonb_object_agg cannot hold a null key,
 * so the facets count would fail first. Review L11.)
 */
export function entryShareUnsplit(e: EntryShareEdition): { labels: string[]; entry: number; postings: number; pct: number } | null {
  const rows = entryShareFields(e).filter((r) => r.entry === null);
  if (!rows.length) return null;
  const split = Object.values(e.reading.entry.by_category ?? {}).reduce((s, n) => s + (isNum(n) ? n : 0), 0);
  const entry = e.reading.entry.total_entry - split;
  const postings = rows.reduce((s, r) => s + r.postings, 0);
  if (entry < 0 || entry > postings) return null;
  return { labels: rows.map((r) => r.label), entry, postings, pct: share1(entry, postings) };
}

/** The daily label audit, pooled over the days stored. */
export function entryAudit(e: EntryShareEdition): { days: number; checked: number; contradicted: number; pct: number; from: string; to: string } | null {
  const h = (e.reading.label_audit ?? []).filter((x) => isNum(x.entry_checked) && isNum(x.entry_contradicted) && x.entry_contradicted <= x.entry_checked && Number.isFinite(Date.parse(x.at)));
  if (!h.length) return null;
  const checked = h.reduce((s, x) => s + x.entry_checked, 0);
  const contradicted = h.reduce((s, x) => s + x.entry_contradicted, 0);
  if (checked <= 0) return null;
  const days = h.map((x) => new Date(x.at).toISOString().slice(0, 10)).sort();
  return { days: h.length, checked, contradicted, pct: share1(contradicted, checked), from: days[0], to: days[days.length - 1] };
}

export const entryShareMeasured = (e: EntryShareEdition) => stamp(e.reading.entry.cache_computed_at);
export const entryShareMeasuredDay = (e: EntryShareEdition) => new Date(e.reading.entry.cache_computed_at).toISOString().slice(0, 10);
export function entryShareEditionName(e: EntryShareEdition, lang = "en-US"): string {
  const [y, m] = e.edition.split("-").map(Number);
  return new Intl.DateTimeFormat(lang, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 15)));
}

// ---- CSV ----
const csvCell = (v: string | number | null) => {
  if (v === null) return "";
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const ENTRY_SHARE_CSV_HEADER = ["edition", "dimension", "key", "label", "postings", "postings_counted_at", "classified_entry_level_postings", "entry_level_counted_at", "classified_entry_level_pct", "source_url", "licence"];

/** One line for all postings, one per field (blank entry cells where the reading does not split the field), one for the unsplit fields together. */
export function entryShareCsv(e: EntryShareEdition, site = "https://resumebooster.work"): string {
  // A reading the page would refuse writes the header only (review L12): no doubtful overall share either.
  if (!entryShareDrawable(e)) return ENTRY_SHARE_CSV_HEADER.join(",") + "\n";
  const url = `${site}${ENTRY_SHARE_PATH}#${entryShareAnchor(e)}`;
  const nAt = isoZ(e.reading.entry.cache_computed_at);
  const dAt = isoZ(e.reading.fields.refreshed_at);
  const line = (cells: Array<string | number | null>) => [e.edition, ...cells, url, ENTRY_SHARE_LICENCE].map(csvCell).join(",");
  const all = entryShareOverall(e);
  const un = entryShareUnsplit(e);
  return [
    ENTRY_SHARE_CSV_HEADER.join(","),
    line(["all", "all", "All open postings", all.open, dAt, all.entry, nAt, all.pct]),
    ...entryShareFields(e).map((r) => line(["field", r.key, r.label, r.postings, dAt, r.entry, r.entry === null ? null : nAt, r.pct])),
    ...(un ? [line(["fields_not_split", "not_split", un.labels.join("; "), un.postings, dAt, un.entry, nAt, un.pct])] : []),
  ].join("\n") + "\n";
}

// ---- The owner's band reading (dormant) ----
export interface EntryBandRow { key: string; label: string; postings: number; stated: number; statedPct: number; entry: number; entryPct: number; entryOfStatedPct: number; checked: number; contradicted: number; contradictedPct: number | null }

/** The band rows, or null when the reading may not be drawn (missing, another window, or bands that do not add up). */
export function entryBands(r: EntryBandReading | null | undefined): EntryBandRow[] | null {
  if (!r || !Number.isFinite(Date.parse(r.computed_at)) || r.window_days !== ENTRY_SHARE_WINDOW_DAYS || r.audit_years !== ENTRY_AUDIT_YEARS || !Array.isArray(r.fields)) return null;
  const rows: EntryBandRow[] = [];
  for (const f of r.fields) {
    const parts = [f.entry, f.mid, f.senior, f.expert, f.unspecified];
    if (typeof f.category !== "string" || ![f.postings, ...parts, f.entry_with_description, f.entry_contradicted].every((n) => isNum(n) && n >= 0)) return null;
    if (parts.reduce((s, n) => s + n, 0) !== f.postings || f.entry_with_description > f.entry || f.entry_contradicted > f.entry_with_description) return null;
    if (f.postings <= 0) continue;
    const stated = f.postings - f.unspecified;
    rows.push({ key: f.category, label: label(f.category), postings: f.postings, stated, statedPct: share1(stated, f.postings), entry: f.entry, entryPct: share1(f.entry, f.postings), entryOfStatedPct: share1(f.entry, stated), checked: f.entry_with_description, contradicted: f.entry_contradicted, contradictedPct: f.entry_with_description > 0 ? share1(f.entry_contradicted, f.entry_with_description) : null });
  }
  const named = rows.filter((x) => x.key !== "other").sort((a, b) => b.entryPct - a.entryPct || b.postings - a.postings);
  const out = [...named, ...rows.filter((x) => x.key === "other")];
  return out.length >= 2 ? out : null;
}

export const ENTRY_BANDS_CSV_HEADER = ["edition", "measured_at", "key", "label", "postings", "level_stated_postings", "level_stated_pct", "classified_entry_level_postings", "classified_entry_level_pct", "classified_entry_level_pct_of_stated", "classified_entry_level_with_description", "classified_entry_level_first_years_phrase_3plus", "source_url", "licence"];
export function entryBandsCsv(r: EntryBandReading, site = "https://resumebooster.work"): string {
  const url = `${site}${ENTRY_SHARE_PATH}#bands-${r.edition}`;
  return [
    ENTRY_BANDS_CSV_HEADER.join(","),
    ...(entryBands(r) ?? []).map((b) => [r.edition, isoZ(r.computed_at), b.key, b.label, b.postings, b.stated, b.statedPct, b.entry, b.entryPct, b.entryOfStatedPct, b.checked, b.contradicted, url, ENTRY_SHARE_LICENCE].map(csvCell).join(",")),
  ].join("\n") + "\n";
}

/** The band part, or "" when no drawable reading exists. */
export function entryBandsHtml(r: EntryBandReading | null | undefined, S: StudyStrings, lang = "en-US"): string {
  const rows = entryBands(r);
  if (!r || !rows) return "";
  const { fmt, pct } = studyFormat(lang);
  const anchor = `bands-${r.edition}`;
  const measured = stamp(r.computed_at);
  const checked = rows.reduce((s, b) => s + b.checked, 0);
  const contradicted = rows.reduce((s, b) => s + b.contradicted, 0);
  const heads = [S.colField, S.colPostings, S.entryBandsColStated, S.entryColShare, S.entryBandsColOfStated, fill(S.entryBandsColContradicted, { years: fmt(ENTRY_AUDIT_YEARS) })];
  const body = rows.map((b) => `<tr><td class="py-1 pr-4">${esc(b.label)}</td>${[fmt(b.postings), pct(b.statedPct), pct(b.entryPct), pct(b.entryOfStatedPct), b.contradictedPct === null ? "—" : `${pct(b.contradictedPct)} (${fmt(b.contradicted)})`].map((v) => `<td class="py-1 pr-4 text-right tabular-nums">${esc(v)}</td>`).join("")}</tr>`).join("");
  return `<div id="${esc(anchor)}" class="mt-8" data-bands="${esc(r.edition)}">
<h3 class="text-lg font-semibold mb-2">${esc(S.entryBandsHeading)}</h3>
<p class="text-sm mb-2">${esc(fill(S.entryBandsIntro, { measured, window: fmt(r.window_days) }))}</p>
<p class="text-sm text-muted-foreground mb-2">${esc(fill(S.entryBandsContradicted, { years: fmt(ENTRY_AUDIT_YEARS), k: fmt(contradicted), n: fmt(checked), pct: pct(share1(contradicted, checked)) }))}</p>
<div class="overflow-x-auto" tabindex="0" role="region" aria-label="${esc(S.tableRegionLabel)}"><table class="w-full text-sm mt-2"><thead><tr>${heads.map((h, i) => `<th scope="col" class="py-1 pr-4 font-medium ${i ? "text-right" : "text-left"}">${esc(h)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>
<p class="text-sm mb-2 mt-2"><a href="${esc(entryBandsCsvPath(r))}" download class="text-primary underline font-semibold">${esc(S.entryBandsDownload)}</a></p>
</div>`;
}

// ---- HTML ----
function fieldsTable(rows: EntryFieldRow[], S: StudyStrings, lang: string): string {
  const { fmt, pct } = studyFormat(lang);
  const head = [S.colField, S.entryColShare, S.entryColEntry, S.colPostings];
  const body = rows.map((r) => `<tr><td class="py-1 pr-4">${esc(r.label)}</td><td class="py-1 pr-4 text-right tabular-nums">${esc(r.pct === null ? S.entryNotSplit : pct(r.pct))}</td><td class="py-1 pr-4 text-right tabular-nums">${esc(r.entry === null ? "—" : fmt(r.entry))}</td><td class="py-1 text-right tabular-nums">${esc(fmt(r.postings))}</td></tr>`).join("");
  return `<details class="mt-2"><summary class="text-sm cursor-pointer">${esc(S.tableSummary)}</summary><div class="overflow-x-auto" tabindex="0" role="region" aria-label="${esc(S.tableRegionLabel)}"><table class="w-full text-sm mt-2"><thead><tr>${head.map((h, i) => `<th scope="col" class="py-1 pr-4 font-medium ${i ? "text-right" : "text-left"}">${esc(h)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div></details>`;
}

/**
 * The study section, as HTML. `S` is the data-study shard's "dataStudy"
 * object. Returns "" when the edition cannot be drawn (it prints nothing rather than a gap).
 */
export function entryShareHtml(e: EntryShareEdition, S: StudyStrings, opts: { site?: string; lang?: string; bands?: EntryBandReading | null; editions?: readonly EntryShareEdition[] } = {}): string {
  if (!entryShareDrawable(e)) return "";
  const rows = entryShareFields(e);
  const drawn = rows.filter((r) => r.pct !== null);
  if (drawn.length < 2) return "";
  const site = opts.site ?? "https://resumebooster.work";
  const lang = opts.lang ?? "en-US";
  const { fmt, pct, num } = studyFormat(lang);
  const edName = entryShareEditionName(e, lang);
  const readAt = stamp(e.reading.fields.read_at);
  const measured = entryShareMeasured(e);
  const fieldsAt = stamp(e.reading.fields.refreshed_at);
  const anchor = entryShareAnchor(e);
  const pageUrl = `${site}${ENTRY_SHARE_PATH}#${anchor}`;
  const all = entryShareOverall(e);
  const un = entryShareUnsplit(e);
  const audit = entryAudit(e);
  const other = rows.find((r) => r.key === "other");
  const fieldsTotal = rows.reduce((s, r) => s + r.postings, 0);
  const ranked = drawn.filter((r) => r.key !== "other" && r.postings >= ENTRY_SHARE_FINDING_MIN);
  const hi = ranked[0];
  const lo = ranked[ranked.length - 1];

  const p = (k: string, v: Record<string, string | number> = {}, c = "text-sm text-muted-foreground mb-2") => `<p class="${c}">${esc(fill(S[k], v))}</p>`;
  const li = (k: string, v: Record<string, string | number> = {}) => `<li>${esc(fill(S[k], v))}</li>`;
  const years = { max: fmt(ENTRY_YEARS_MAX), years: fmt(ENTRY_AUDIT_YEARS), window: fmt(ENTRY_SHARE_WINDOW_DAYS) };

  const chartRows: StudyRow[] = drawn.map((r) => ({ key: r.key, label: r.label, total: r.postings, payPct: r.pct!, payN: r.entry, modePct: null, modeN: null }));
  const axis = studyAxisMax([...chartRows.map((r) => r.payPct), all.pct]);
  const fig = payStudyChartSvg(`${anchor}-field`, chartRows, all.pct, S.entryFigTitle, fill(S.entryFigDesc, { measured, axis: num(axis) }), { ...S, barTitle: S.entryBarTitle, refLabel: S.entryRefLabel }, lang, axis);

  return `<section id="${esc(anchor)}" class="py-12 border-t border-border" data-study="entry-share-${esc(e.edition)}">
<div class="container max-w-4xl">
<h2 class="text-2xl font-bold mb-2">${esc(fill(S.entryHeading, { edition: edName }))}</h2>
${p("entryIntro", { measured, total: fmt(all.open) })}
<div class="rounded-xl border border-border p-4 my-4">
<h3 class="text-base font-semibold mb-2">${esc(S.entryIsHeading)}</h3>
<ul class="list-disc pl-5 text-sm space-y-1">${li("entryIs1", years)}${li("entryIs2")}${li("entryIs3", years)}${li("entryIs4", { pct: num(share1(other?.postings ?? 0, fieldsTotal)) })}</ul>
</div>
<div class="grid sm:grid-cols-2 gap-4 my-4">
<p class="rounded-xl border border-border p-4"><strong class="block text-3xl">${esc(pct(all.pct))}</strong><span class="text-sm">${esc(fill(S.entryStatAll, { n: fmt(all.entry), total: fmt(all.open) }))}</span></p>
${audit ? `<p class="rounded-xl border border-border p-4"><strong class="block text-3xl">${esc(pct(audit.pct))}</strong><span class="text-sm">${esc(fill(S.entryStatAudit, { k: fmt(audit.contradicted), n: fmt(audit.checked), years: fmt(ENTRY_AUDIT_YEARS) }))}</span></p>` : ""}
</div>
<h3 class="text-lg font-semibold mt-6 mb-2">${esc(S.entryErrorHeading)}</h3>
<ul class="list-disc pl-5 text-sm space-y-1">
${li("entryError1")}
${audit ? li("entryError2", { days: fmt(audit.days), from: audit.from, to: audit.to, n: fmt(audit.checked), k: fmt(audit.contradicted), pct: num(audit.pct), years: fmt(ENTRY_AUDIT_YEARS) }) : ""}
${audit ? li("entryError3", years) : ""}
</ul>
<h3 class="text-lg font-semibold mt-6 mb-2">${esc(S.findingsHeading)}</h3>
<ul class="list-disc pl-5 text-sm space-y-1">
${hi && lo && hi !== lo ? li("entryFindingRange", { floor: fmt(ENTRY_SHARE_FINDING_MIN), hi: hi.label, hiPct: num(hi.pct!), hiK: fmt(hi.entry!), hiN: fmt(hi.postings), lo: lo.label, loPct: num(lo.pct!), loK: fmt(lo.entry!), loN: fmt(lo.postings) }) : ""}
${li("entryFindingSays")}
${other && other.pct !== null ? li("entryFindingOther", { pct: num(other.pct), k: fmt(other.entry!), n: fmt(other.postings) }) : ""}
${un ? li("entryFindingUnsplit", { count: fmt(un.labels.length), limit: fmt(ENTRY_CACHE_FIELD_LIMIT), labels: un.labels.join(", "), pct: num(un.pct), k: fmt(un.entry), n: fmt(un.postings) }) : ""}
</ul>
<figure class="mt-6">
<figcaption class="text-base font-semibold mb-2">${esc(S.entryFigTitle)}</figcaption>
${fig}
${p("entryFigNote", { axis: num(axis), count: fmt(rows.length - drawn.length) }, "text-xs text-muted-foreground mt-1")}
${fieldsTable(rows, S, lang)}
</figure>
${entryBandsHtml(opts.bands === undefined ? entryBandsFor(e) : opts.bands, S, lang)}
<h3 class="text-lg font-semibold mt-6 mb-2">${esc(S.methodHeading)}</h3>
<ul class="list-disc pl-5 text-sm space-y-1">
${li("entryM1", { measured, ...years })}${li("entryM2", { at: fieldsAt, read: readAt, ...years })}${li("entryM3", { gap: fmt(entryShareGapMinutes(e)) })}${li("entryM4", { floor: fmt(ENTRY_SHARE_FINDING_MIN) })}
</ul>
<h3 class="text-lg font-semibold mt-6 mb-2">${esc(S.limitsHeading)}</h3>
<ul class="list-disc pl-5 text-sm space-y-1">
${li("entryL1")}${li("entryL2")}${li("entryL6")}${li("entryL3")}${li("entryL4")}${li("entryL5")}
</ul>
<h3 class="text-lg font-semibold mt-6 mb-2">${esc(S.datasetHeading)}</h3>
<p class="text-sm mb-2"><a href="${esc(entryShareCsvPath(e))}" download class="text-primary underline font-semibold">${esc(fill(S.download, { edition: edName }))}</a> <span class="text-muted-foreground">(CSV, ${esc(fill(S.rows, { n: fmt(1 + rows.length + (un ? 1 : 0)) }))})</span></p>
<p class="text-sm text-muted-foreground mb-2">${esc(S.entryDatasetNote)} <a href="${ENTRY_SHARE_LICENCE}" rel="license" class="text-primary underline">CC BY 4.0</a>.</p>
<h3 class="text-lg font-semibold mt-6 mb-2">${esc(S.citeHeading)}</h3>
<p class="text-sm" data-cite="entry-share-${esc(e.edition)}">${esc(fill(S.entryCite, { edition: edName, measured: entryShareMeasuredDay(e), url: pageUrl }))}</p>${entryShareEditionsHtml(e, S, { site, lang, editions: opts.editions })}
</div>
</section>`;
}

// ---- Earlier editions (round 25) ----
/** The rules in force when the 2026-12 edition was stored (before the capture recorded them). */
export const RULES_BEFORE_CAPTURE: EntryShareRules = { entry_years_max: 2, audit_years: 3, window_days: 30, cache_field_limit: 12 };
/** The rules this build counts under, as the capture stores them. */
export const ENTRY_SHARE_RULES: EntryShareRules = { entry_years_max: ENTRY_YEARS_MAX, audit_years: ENTRY_AUDIT_YEARS, window_days: ENTRY_SHARE_WINDOW_DAYS, cache_field_limit: ENTRY_CACHE_FIELD_LIMIT };

/**
 * What an edition is counted over: its sources, its rules, the fields making
 * up the total, and the fields the cache split (its top fields move month to
 * month; a different split set is a different basis).
 */
export function entryShareBasis(e: EntryShareEdition) {
  return {
    source: e.source,
    rules: e.rules ?? RULES_BEFORE_CAPTURE,
    fields: Object.keys(e.reading.fields.categories ?? {}).sort(),
    split: Object.keys(e.reading.entry.by_category ?? {}).sort(),
  };
}

/** The earlier-editions block under edition `e` ("" when `e` has no earlier edition). Refused editions are never compared. */
export function entryShareEditionsHtml(e: EntryShareEdition, S: StudyStrings, opts: { site?: string; lang?: string; editions?: readonly EntryShareEdition[] } = {}): string {
  const older = olderEditions(e, opts.editions ?? ENTRY_SHARE_EDITIONS);
  if (!older.length) return "";
  const site = opts.site ?? "https://resumebooster.work";
  const lang = opts.lang ?? "en-US";
  const { fmt, pct, signed } = studyFormat(lang);
  const prev = older[0];
  const prevName = entryShareEditionName(prev, lang);
  // An earlier edition the builder would refuse is not compared, and no reason is claimed for it (review L4).
  let changes: EditionChanges | null = null;
  if (!entryShareDrawable(prev)) changes = null;
  else if (sameBasis(entryShareBasis(prev), entryShareBasis(e))) {
    const a = entryShareOverall(prev), b = entryShareOverall(e);
    const rows = (x: EntryShareEdition) => entryShareFields(x).filter((r) => r.key !== "other" && r.pct !== null).map((r) => ({ key: r.key, label: r.label, pct: r.pct!, n: r.postings }));
    const mv = fieldMoves(rows(prev), rows(e), ENTRY_SHARE_FINDING_MIN);
    changes = {
      kind: "compared", heading: fill(S.changesHeading, { prev: prevName }), note: S.changesNote,
      lines: [
        fill(S.entryChangeShare, { from: pct(a.pct), to: pct(b.pct), delta: signed(pointsDelta(a.pct, b.pct)) }),
        fill(S.entryChangeTotal, { from: fmt(a.open), to: fmt(b.open) }),
        ...(mv.up ? [fill(S.changeFieldUp, { min: fmt(ENTRY_SHARE_FINDING_MIN), label: mv.up.label, from: pct(mv.up.from), to: pct(mv.up.to), delta: signed(mv.up.delta) })] : []),
        ...(mv.down ? [fill(S.changeFieldDown, { min: fmt(ENTRY_SHARE_FINDING_MIN), label: mv.down.label, from: pct(mv.down.from), to: pct(mv.down.to), delta: signed(mv.down.delta) })] : []),
      ],
    };
  } else {
    changes = { kind: "basis_changed", heading: fill(S.changesHeading, { prev: prevName }), text: fill(S.basisChanged, { prev: prevName }) };
  }
  // An earlier edition the builder would refuse is listed with its CSV and citation, but no figure.
  const stubs = older.map((x) => {
    const name = entryShareEditionName(x, lang);
    const o = entryShareOverall(x);
    return {
      anchor: entryShareAnchor(x), edition: x.edition, citeKey: `entry-share-${x.edition}`, csvPath: entryShareCsvPath(x), csvLabel: S.editionCsv,
      extras: (() => { const b = entryBandsFor(x); return b ? [{ anchor: `bands-${b.edition}`, csvPath: entryBandsCsvPath(b), label: S.entryBandsDownload }] : []; })(),
      headline: entryShareDrawable(x) ? fill(S.entryEditionHeadline, { edition: name, measured: entryShareMeasuredDay(x), pct: pct(o.pct), total: fmt(o.open) }) : name,
      cite: fill(S.entryCite, { edition: name, measured: entryShareMeasuredDay(x), url: `${site}${ENTRY_SHARE_PATH}#${entryShareAnchor(x)}` }),
    };
  });
  return editionsBlockHtml({ key: `entry-share-${e.edition}`, heading: S.editionsHeading, intro: S.editionsIntro, stubs, changes });
}

/** The edition as its own schema.org Dataset; every field is true of the CSV. */
export function entryShareDatasetLd(e: EntryShareEdition, site: string, orgId: string) {
  const day = entryShareMeasuredDay(e);
  return {
    "@context": "https://schema.org",
    "@type": "Dataset",
    "@id": `${site}${ENTRY_SHARE_PATH}#${entryShareAnchor(e)}`,
    name: `Resume Booster entry-level share by field, ${entryShareEditionName(e)} edition`,
    description: "The share of open job postings on employers' own boards that Resume Booster's classifier labels entry-level (a binding requirement of at most two years, a range counting by its lower end; or, with no figure, an early-career English title word; or, on Personio only, that system's own years or level field), overall and by field, on one dated reading. The labels and the fields are Resume Booster's classification of each posting's own words, not the employers' labels; postings that state no level count as not entry-level.",
    url: `${site}${ENTRY_SHARE_PATH}#${entryShareAnchor(e)}`,
    isAccessibleForFree: true,
    creator: { "@id": orgId },
    license: ENTRY_SHARE_LICENCE,
    dateCreated: day,
    temporalCoverage: day,
    variableMeasured: ["open postings", "open postings by field", "postings classified entry-level", "share of postings classified entry-level, by field"],
    distribution: [{ "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: `${site}${entryShareCsvPath(e)}` }],
  };
}
