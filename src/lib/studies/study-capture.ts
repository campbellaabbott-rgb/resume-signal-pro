// THE MONTHLY CAPTURE: ANSWERS IN, A STORED EDITION OUT, OR A REFUSAL
// (get found, round 25).
//
// scripts/data-study-capture.mjs reads the SAME anon aggregates each study's
// first edition was made from (rounds 21, 23, 24) and hands the raw answers
// here. Each capture function either builds the edition file exactly the way
// the first edition was stored (the same keys, the same renames, the same
// dropped parts; the round-25 test rebuilds the December editions from their
// raw answers and gets the committed files back) or REFUSES with its reasons.
// A refused reading is never written: the script writes only an `ok` verdict.
//
// The gates are the studies' own: stale parts, a cache older than
// CAPTURE_MAX_AGE_HOURS when read, totals that do not add up, carried facets,
// the entry-level counts too far apart, a numerator above its denominator,
// and finally the study's own builder, which must draw the section (a reading
// the page would print nothing for is not an edition). On top: one edition a
// month, never over an existing file, never older than the newest stored.
//
// The pay-transparency laws table has no aggregate to read: each month every
// row is read again on its official page (a research step), and
// checkPayLawsEdition refuses a table whose rows were not all read that
// month, or that drops a row without saying why.
//
// The owner's read-only SQL answers (r22 place split, r23 age bands, r24
// level bands) are stored through their builders' own gates the same way.
//
// Also here: the changelog line each new edition DRAFTS. The owner's rule is
// that changelog entries go in only for changes verified live, so the draft
// goes to a file outside the repository and is never added to
// src/data/changelog.ts by this code.
//
// Pure: no file access, no network, no clock (the caller passes read times).
import {
  PAY_STUDY_EDITIONS, payStudyEditionName, payStudyHtml, payStudyOverall, payStudyMeasuredDay,
  studyFormat, type PayStudyEdition, type StudyStrings,
} from "@/lib/studies/pay-transparency-study";
import {
  LISTING_AGE_EDITIONS, LISTING_AGE_BAND_READINGS, listingAgeBands, listingAgeClasses, listingAgeEditionName, listingAgeHtml,
  listingAgeMeasuredDay, listingAgeOverall, systemDateClass, type ListingAgeBandReading, type ListingAgeEdition,
} from "@/lib/studies/listing-age-study";
import {
  ENTRY_SHARE_EDITIONS, ENTRY_BAND_READINGS, ENTRY_SHARE_RULES, entryBands, entryShareDrawable, entryShareEditionName, entryShareHtml,
  entryShareMeasuredDay, entryShareOverall, type EntryBandReading, type EntryShareEdition,
} from "@/lib/studies/entry-share-study";
import {
  PAY_LAWS_EDITIONS, PAY_PLACE_READINGS, payLawCounts, payLawsHtml, payPlaceHtml, type PayLawsEdition, type PayPlaceReading,
} from "@/lib/studies/pay-laws-study";
import type { StudyKind } from "@/lib/studies/study-registry";

/** A cache older than this when we read it is refused (each is recomputed hourly or faster; three missed passes is a stopped writer). */
export const CAPTURE_MAX_AGE_HOURS = 3;
/** A stamp more than this many minutes after our own read is refused (a clock that disagrees is not a reading). */
export const CAPTURE_MAX_FUTURE_MIN = 5;
/** The newest label-audit run must be at most this old when read (it runs daily). */
export const CAPTURE_AUDIT_MAX_AGE_HOURS = 48;

export type Verdict<T> = { ok: true; kind: StudyKind; edition: string; value: T; reasons: [] } | { ok: false; kind: StudyKind; edition: string | null; reasons: string[] };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const validIso = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v));
/** PostgREST answers a jsonb function with the value; a set-returning one with a one-row array. */
const unwrap = (raw: unknown): unknown => (Array.isArray(raw) && raw.length === 1 ? raw[0] : raw);
const month = (iso: string) => new Date(iso).toISOString().slice(0, 7);
const secZ = (iso: string) => new Date(iso).toISOString().replace(/\.\d{3}Z$/, "Z");
const ageHours = (stamp: string, readAt: string) => (Date.parse(readAt) - Date.parse(stamp)) / 3_600_000;

/** Freshness of one stamp against our read time: too old, or from the future. */
function freshness(name: string, stamp: unknown, readAt: string, maxHours = CAPTURE_MAX_AGE_HOURS): string[] {
  if (!validIso(stamp)) return [`${name}: no readable timestamp`];
  const h = ageHours(stamp, readAt);
  if (h > maxHours) return [`${name}: computed ${stamp}, ${h.toFixed(1)} h before the read (limit ${maxHours} h): the writer may have stopped`];
  if (h < -CAPTURE_MAX_FUTURE_MIN / 60) return [`${name}: computed ${stamp}, after the read at ${readAt}`];
  return [];
}

/** One edition a month, never over a stored one, never older than the newest stored. */
export function sequenceProblems(edition: string, stored: readonly { edition: string }[]): string[] {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(edition)) return [`edition "${edition}" is not YYYY-MM`];
  if (stored.some((s) => s.edition === edition)) return [`edition ${edition} is already stored: an edition is never overwritten (a new month is a new file)`];
  const newest = [...stored].map((s) => s.edition).sort().pop();
  if (newest && edition < newest) return [`edition ${edition} is older than the newest stored edition ${newest}`];
  return [];
}

const refuse = <T>(kind: StudyKind, edition: string | null, reasons: string[]): Verdict<T> => ({ ok: false, kind, edition, reasons });
const done = <T>(kind: StudyKind, edition: string, value: T, reasons: string[]): Verdict<T> =>
  reasons.length ? refuse<T>(kind, edition, reasons) : { ok: true, kind, edition, value, reasons: [] };

// ---- Pay transparency (round 21's reading: get_transparency_cache) ----
export const PAY_STUDY_NOTE = "A stored reading: the answer of the public get_transparency_cache RPC (the row /pay-transparency and the bake read), captured once, verbatim except pay.top_companies (per-board rows this study does not print; the full answer is kept with the round's notes). Never edit by hand; a new edition is a new file.";

export function capturePayTransparency(raw: unknown, readAt: string, opts: { S: StudyStrings; stored?: readonly PayStudyEdition[] }): Verdict<PayStudyEdition & { _note: string }> {
  const kind = "pay-transparency";
  const r = unwrap(raw);
  if (!validIso(readAt)) return refuse(kind, null, ["no read time"]);
  if (!isObj(r) || !isObj(r.pay) || !isObj(r.coverage) || !isObj(r.pay.overall) || !Array.isArray(r.pay.categories) || !isObj(r.coverage.overall) || !Array.isArray(r.coverage.by_source)) {
    return refuse(kind, null, ["the answer is not get_transparency_cache's shape (pay.overall, pay.categories, coverage.overall, coverage.by_source)"]);
  }
  if (!validIso(r.computed_at)) return refuse(kind, null, ["computed_at missing or unreadable"]);
  const edition = month(r.computed_at);
  const reasons: string[] = [];
  if (!Array.isArray(r.stale_parts)) reasons.push("stale_parts missing: the cache did not say which parts are stale");
  else if (r.stale_parts.length) reasons.push(`stale parts: ${JSON.stringify(r.stale_parts)}`);
  reasons.push(...freshness("get_transparency_cache", r.computed_at, readAt));
  const o = r.coverage.overall as Record<string, unknown>;
  const cats = r.pay.categories as Array<Record<string, unknown>>;
  const src = r.coverage.by_source as Array<Record<string, unknown>>;
  const total = o.total;
  if (!isNum(total) || total <= 0) reasons.push("coverage.overall.total is not a positive count");
  else {
    if ((r.pay.overall as Record<string, unknown>).total !== total) reasons.push("pay.overall.total differs from coverage.overall.total");
    if (cats.reduce((s, c) => s + (isNum(c.total) ? c.total : NaN), 0) !== total) reasons.push("the field rows do not add up to the total");
    if (src.reduce((s, c) => s + (isNum(c.total) ? c.total : NaN), 0) !== total) reasons.push("the hiring-system rows do not add up to the total");
    if (src.reduce((s, c) => s + (isNum(c.pay_n) ? c.pay_n : NaN), 0) !== o.pay_n) reasons.push("the hiring systems' pay counts do not add up to the overall pay count");
    // Every printed share must be its own count over its own total (review M2): the page prints pay_pct as stored.
    const pp = r.pay.overall as Record<string, unknown>;
    if (pp.pay_pct !== o.pay_pct) reasons.push("pay.overall.pay_pct differs from coverage.overall.pay_pct");
    if (pp.pay_n !== undefined && pp.pay_n !== o.pay_n) reasons.push("pay.overall.pay_n differs from coverage.overall.pay_n");
    const shareOk = (n: unknown, t: unknown, pct: unknown) => isNum(n) && isNum(t) && t > 0 && n >= 0 && n <= t && isNum(pct) && Math.abs(pct - Math.round((1000 * n) / t) / 10) <= 0.05;
    if (!shareOk(o.pay_n, total, o.pay_pct)) reasons.push("the overall pay share is not its pay count over the total");
    if (!shareOk(o.mode_n, total, o.mode_pct)) reasons.push("the overall work-mode share is not its count over the total");
    for (const x of src) {
      if (!shareOk(x.pay_n, x.total, x.pay_pct)) reasons.push(`${String(x.source)}: the pay share is not its pay count over its postings`);
      if (!shareOk(x.mode_n, x.total, x.mode_pct)) reasons.push(`${String(x.source)}: the work-mode share is not its count over its postings`);
    }
    for (const c of cats) if (!isNum(c.total) || c.total <= 0 || !isNum(c.pay_pct) || c.pay_pct < 0 || c.pay_pct > 100) reasons.push(`field ${String(c.category)}: no positive total or a share outside 0-100`);
  }
  const value = {
    _note: PAY_STUDY_NOTE,
    edition,
    source: "get_transparency_cache",
    captured_at: secZ(readAt),
    reading: {
      pay: { overall: r.pay.overall, categories: cats },
      coverage: { overall: o, by_source: src },
      computed_at: r.computed_at,
      stale_parts: r.stale_parts as unknown[],
    },
  } as unknown as PayStudyEdition & { _note: string };
  reasons.push(...sequenceProblems(edition, opts.stored ?? PAY_STUDY_EDITIONS));
  if (!reasons.length && !payStudyHtml(value, opts.S, { editions: [] })) reasons.push("the study's builder draws nothing from this reading");
  return done(kind, edition, value, reasons);
}

// ---- Listing age (round 23's reading: get_stats_cache date_coverage + ghost_stats.open_window_days) ----
export const LISTING_AGE_NOTE = "date_coverage verbatim (computed by refresh_job_board_stats over postings with missing_since IS NULL); of ghost_stats only open_window_days and its computed_at are kept. The other ghost_stats keys (takedown counts among them) are deliberately not stored: the study does not print them. date_classes is the board's listing rule for each system on the day of the capture (src/lib/listing/age.ts), stored so a later rule change never re-sorts this edition. Captured by scripts/data-study-capture.mjs.";

export function captureListingAge(rawStats: unknown, readAt: string, opts: { S: StudyStrings; stored?: readonly ListingAgeEdition[] }): Verdict<ListingAgeEdition> {
  const kind = "listing-age";
  const r = unwrap(rawStats);
  if (!validIso(readAt)) return refuse(kind, null, ["no read time"]);
  if (!isObj(r) || !Array.isArray(r.date_coverage) || !isObj(r.ghost_stats)) return refuse(kind, null, ["the answer is not get_stats_cache's shape (date_coverage, ghost_stats)"]);
  const rows = r.date_coverage as Array<Record<string, unknown>>;
  const stamps = [...new Set(rows.map((x) => x.computed_at))];
  if (stamps.length !== 1 || !validIso(stamps[0])) return refuse(kind, null, [`date_coverage rows carry ${stamps.length} computed_at stamps; one count has one stamp`]);
  const dcAt = stamps[0] as string;
  const edition = month(dcAt);
  const g = r.ghost_stats as Record<string, unknown>;
  const reasons: string[] = [];
  // The test holds every stored listing-age edition to empty stale_parts, at both levels.
  if (!Array.isArray(r.stale_parts)) reasons.push("stale_parts missing");
  else if (r.stale_parts.length) reasons.push(`stale parts: ${JSON.stringify(r.stale_parts)}`);
  if (Array.isArray(g.stale_parts) && g.stale_parts.length) reasons.push(`ghost_stats stale parts: ${JSON.stringify(g.stale_parts)}`);
  reasons.push(...freshness("get_stats_cache", r.computed_at, readAt), ...freshness("date_coverage", dcAt, readAt), ...freshness("ghost_stats", g.computed_at, readAt));
  if (!isNum(g.open_window_days)) reasons.push("ghost_stats.open_window_days is not a number");
  const clean = rows.map((x) => ({ source: x.source, total: x.total, dated: x.dated }));
  for (const x of clean) if (typeof x.source !== "string" || !isNum(x.total) || !isNum(x.dated) || x.dated < 0 || x.dated > x.total) reasons.push(`date_coverage row ${JSON.stringify(x)} is not {source, total >= dated >= 0}`);
  const date_classes = Object.fromEntries(clean.filter((x) => typeof x.source === "string").map((x) => [x.source as string, systemDateClass(x.source as string)]));
  const value: ListingAgeEdition = {
    edition,
    source: "get_stats_cache",
    captured_at: secZ(readAt),
    note: LISTING_AGE_NOTE,
    reading: {
      cache_computed_at: r.computed_at as string,
      stale_parts: (r.stale_parts ?? []) as unknown[],
      date_coverage_computed_at: dcAt,
      date_coverage: clean as ListingAgeEdition["reading"]["date_coverage"],
      // Only these three keys: never a takedown, closure or relist figure (GD3-GD5).
      ghost_stats: { computed_at: g.computed_at as string, open_window_days: g.open_window_days as number, stale_parts: (g.stale_parts ?? []) as unknown[] },
      date_classes,
    },
  };
  reasons.push(...sequenceProblems(edition, opts.stored ?? LISTING_AGE_EDITIONS));
  if (!reasons.length && !listingAgeHtml(value, opts.S, { editions: [] })) reasons.push("the study's builder draws nothing from this reading");
  return done(kind, edition, value, reasons);
}

// ---- Entry-level share (round 24's three reads) ----
export function entryShareNote(reads: { stats: string; facets: string; audit: string }, log: string): string {
  return `Parts of three anon reads made by scripts/data-study-capture.mjs, ${reads.stats} / ${reads.facets} / ${reads.audit} (${log}). The values are verbatim; keys are renamed as in the 2026-12 edition: reading.entry = get_stats_cache computed_at, stale_parts, entry_stats.total_entry and entry_stats.by_category; reading.fields = the job-board facets answer's refreshedAt (refreshed_at), categories, and our own read time of that answer (read_at); facets_carried is the answer's facetsCarried (false when absent); reading.label_audit = each get_audit_result history entry's at, labelAudit.sampled (sampled), labelAudit.entryChecked (entry_checked) and labelAudit.entryContradicted (entry_contradicted). Dropped because the study does not print them: entry_stats.total_open (the board's open count read from an earlier refresh pass, so its count time is not known), remote_entry, companies_with_entry, the facets answer's totalAllCompanies and sources, and every other key. rules are the counting rules this build used.`;
}

export function captureEntryShare(raw: { stats: unknown; facets: unknown; audit: unknown }, reads: { stats: string; facets: string; audit: string }, opts: { S: StudyStrings; stored?: readonly EntryShareEdition[]; log: string }): Verdict<EntryShareEdition> {
  const kind = "entry-share";
  const st = unwrap(raw.stats), fa = unwrap(raw.facets), au = unwrap(raw.audit);
  if (![reads.stats, reads.facets, reads.audit].every(validIso)) return refuse(kind, null, ["a read time is missing"]);
  if (!isObj(st) || !isObj(st.entry_stats)) return refuse(kind, null, ["the stats answer has no entry_stats"]);
  if (!isObj(fa) || !isObj(fa.categories)) return refuse(kind, null, ["the facets answer has no categories"]);
  if (!isObj(au) || !Array.isArray(au.history)) return refuse(kind, null, ["the audit answer has no history"]);
  if (!validIso(st.computed_at)) return refuse(kind, null, ["get_stats_cache computed_at missing or unreadable"]);
  const edition = month(st.computed_at);
  const es = st.entry_stats as Record<string, unknown>;
  const reasons: string[] = [];
  if (!Array.isArray(st.stale_parts)) reasons.push("stale_parts missing");
  else if (st.stale_parts.length) reasons.push(`stale parts: ${JSON.stringify(st.stale_parts)}`);
  reasons.push(...freshness("get_stats_cache", st.computed_at, reads.stats), ...freshness("facets refreshedAt", fa.refreshedAt, reads.facets));
  if (!validIso(fa.refreshedAt) || month(fa.refreshedAt) !== edition) reasons.push("the field counts were not refreshed in the same month as the entry-level counts");
  const history = (au.history as Array<Record<string, unknown>>).filter((h) => isObj(h.labelAudit));
  const label_audit = history.map((h) => {
    const la = h.labelAudit as Record<string, unknown>;
    return { at: h.at as string, sampled: la.sampled as number, entry_checked: la.entryChecked as number, entry_contradicted: la.entryContradicted as number };
  });
  const newest = label_audit.map((x) => x.at).filter(validIso).sort().pop();
  if (!newest) reasons.push("no label-audit run in the audit history");
  else reasons.push(...freshness("newest label-audit run", newest, reads.audit, CAPTURE_AUDIT_MAX_AGE_HOURS));
  const value: EntryShareEdition = {
    edition,
    source: "get_stats_cache (entry_stats) + job-board facets (categories) + get_audit_result (labelAudit history)",
    captured_at: secZ(reads.stats),
    note: entryShareNote(reads, opts.log),
    reading: {
      entry: { cache_computed_at: st.computed_at as string, stale_parts: (st.stale_parts ?? []) as unknown[], total_entry: es.total_entry as number, by_category: es.by_category as Record<string, number> },
      fields: { refreshed_at: fa.refreshedAt as string, read_at: secZ(reads.facets), facets_carried: fa.facetsCarried === undefined ? false : !!fa.facetsCarried, categories: fa.categories as Record<string, number> },
      label_audit,
    },
    rules: { ...ENTRY_SHARE_RULES },
  };
  if (value.reading.fields.facets_carried) reasons.push("the facets answer was carried from an earlier pass (facetsCarried)");
  if (!isObj(es.by_category) || Object.keys(es.by_category).length !== ENTRY_SHARE_RULES.cache_field_limit) reasons.push(`entry_stats.by_category does not hold the cache's top ${ENTRY_SHARE_RULES.cache_field_limit} fields`);
  // The builder's own gate: both counts fresh, at most an hour apart, every numerator within its denominator.
  if (!entryShareDrawable(value)) reasons.push("the builder refuses this reading (stale entry_stats, carried facets, counts more than an hour apart, or a numerator above its denominator)");
  reasons.push(...sequenceProblems(edition, opts.stored ?? ENTRY_SHARE_EDITIONS));
  if (!reasons.length && !entryShareHtml(value, opts.S, { editions: [] })) reasons.push("the study's builder draws nothing from this reading");
  return done(kind, edition, value, reasons);
}

// ---- The laws table (a research step: every row read again that month) ----
export function checkPayLawsEdition(file: unknown, opts: { S: StudyStrings; today: string; stored?: readonly PayLawsEdition[] }): Verdict<PayLawsEdition> {
  const kind = "pay-laws";
  if (!isObj(file) || typeof file.edition !== "string" || !Array.isArray(file.laws) || !Array.isArray(file.not_listed)) return refuse(kind, null, ["not a laws table (edition, as_of, read_on, laws[], not_listed[])"]);
  const e = file as unknown as PayLawsEdition;
  const reasons: string[] = [];
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(e.as_of ?? "") || !day.test(e.read_on ?? "")) reasons.push("as_of and read_on must be YYYY-MM-DD");
  else {
    if (e.as_of.slice(0, 7) !== e.edition) reasons.push(`as_of ${e.as_of} is not in the edition's month ${e.edition}`);
    if (e.read_on !== e.as_of) reasons.push("read_on differs from as_of: the table is as of the day it was read");
    if (e.as_of > opts.today) reasons.push(`as_of ${e.as_of} is after today (${opts.today})`);
  }
  const reads: string[] = [];
  for (const l of e.laws) {
    if (!l || typeof l.id !== "string" || typeof l.jurisdiction !== "string") { reasons.push("a row has no id or jurisdiction"); continue; }
    if (!["posting", "on_request", "before_interview"].includes(l.type)) reasons.push(`${l.id}: type ${l.type}`);
    if (!["in_force", "enacted_not_in_force", "transposition_deadline"].includes(l.status)) reasons.push(`${l.id}: status ${l.status}`);
    if (l.in_force_from !== null && !day.test(l.in_force_from ?? "")) reasons.push(`${l.id}: in_force_from is neither null nor a date`);
    if (l.status === "in_force" && l.in_force_from && day.test(e.as_of ?? "") && l.in_force_from > e.as_of) reasons.push(`${l.id}: in force from ${l.in_force_from}, after the table's as_of`);
    if (!Array.isArray(l.sources) || !l.sources.length) { reasons.push(`${l.id}: no official source`); continue; }
    for (const s of l.sources) {
      if (!s || typeof s.url !== "string" || !/^https:\/\//.test(s.url) || !day.test(s.read ?? "")) { reasons.push(`${l.id}: a source without an https url or a read date`); continue; }
      // A re-read table: every row's page read in this edition's month, never carried from an earlier read.
      if (s.read.slice(0, 7) !== e.edition) reasons.push(`${l.id}: ${s.url} was read ${s.read}, not in ${e.edition}: every row is read again for a new table`);
      if (day.test(e.as_of ?? "") && s.read > e.as_of) reasons.push(`${l.id}: read ${s.read}, after the table's as_of`);
      reads.push(s.read);
    }
  }
  if (reads.length && day.test(e.as_of ?? "") && reads.sort().pop() !== e.as_of) reasons.push("as_of is not the day of the last read");
  const stored = opts.stored ?? PAY_LAWS_EDITIONS;
  const prev = [...stored].sort((a, b) => (a.edition < b.edition ? 1 : -1))[0];
  const idList = e.laws.map((l) => l?.id);
  if (new Set(idList).size !== idList.length) reasons.push("two rows share an id");
  if (prev) {
    const ids = new Set(idList);
    // A dropped row is explained only by a not_listed entry naming THAT row (its id, or its exact jurisdiction
    // name when the entry has no id): a region or a shared code never excuses another row (review L1).
    const nl = e.not_listed as Array<{ id?: string; jurisdiction: string }>;
    for (const l of prev.laws) if (!ids.has(l.id) && !nl.some((x) => (x.id !== undefined ? x.id === l.id : x.jurisdiction === l.jurisdiction))) {
      reasons.push(`${l.id} (${l.jurisdiction}) was in the ${prev.edition} table and is neither a row nor in not_listed with a reason`);
    }
  }
  if (e.not_listed.some((x) => !x || typeof x.why !== "string" || !x.why.trim())) reasons.push("a not_listed place has no reason");
  reasons.push(...sequenceProblems(e.edition, stored));
  if (!reasons.length && !payLawsHtml(e, opts.S, { editions: [] })) reasons.push("the laws builder draws nothing from this table");
  return done(kind, e.edition, e, reasons);
}

// ---- The owner's SQL answers (dormant parts, folded in when supplied) ----
export function checkPlaceReading(r: unknown, opts: { S: StudyStrings; stored?: readonly PayPlaceReading[]; laws?: readonly PayLawsEdition[] }): Verdict<PayPlaceReading> {
  const kind = "pay-by-place";
  if (!isObj(r) || typeof r.edition !== "string" || !validIso(r.computed_at)) return refuse(kind, null, ["not a place reading (edition, laws_edition, computed_at, regions, countries, coverage)"]);
  const x = r as unknown as PayPlaceReading;
  const reasons: string[] = [];
  if (month(x.computed_at) !== x.edition) reasons.push(`computed_at ${x.computed_at} is not in the edition's month`);
  const allLaws = opts.laws ?? PAY_LAWS_EDITIONS;
  const laws = allLaws.find((l) => l.edition === x.laws_edition);
  const newestLaws = [...allLaws].map((l) => l.edition).sort().pop();
  if (!laws) reasons.push(`laws_edition ${x.laws_edition} is not a stored laws table`);
  else {
    if (x.computed_at.slice(0, 10) < laws.as_of) reasons.push(`measured before its laws table's as_of (${laws.as_of})`);
    // One place reading per laws table, judged against the newest table, so each stays on the page beside its table (review M3).
    if (x.laws_edition !== newestLaws) reasons.push(`laws_edition ${x.laws_edition} is not the newest laws table (${newestLaws})`);
    if ((opts.stored ?? PAY_PLACE_READINGS).some((p) => p.laws_edition === x.laws_edition)) reasons.push(`a place reading for laws table ${x.laws_edition} is already stored`);
  }
  reasons.push(...sequenceProblems(x.edition, opts.stored ?? PAY_PLACE_READINGS));
  if (!reasons.length && laws && !payPlaceHtml(x, laws, opts.S)) reasons.push("the place builder draws nothing from this reading");
  return done(kind, x.edition, x, reasons);
}

export function checkAgeBandsReading(r: unknown, opts: { stored?: readonly ListingAgeBandReading[]; editions?: readonly ListingAgeEdition[] }): Verdict<ListingAgeBandReading> {
  const kind = "listing-age-bands";
  if (!isObj(r) || typeof r.edition !== "string" || !validIso(r.computed_at)) return refuse(kind, null, ["not an age-band reading"]);
  const x = r as unknown as ListingAgeBandReading;
  const reasons: string[] = [];
  if (month(x.computed_at) !== x.edition) reasons.push(`computed_at ${x.computed_at} is not in the edition's month`);
  // Drawn beside its own month's edition only (review M3): that edition must be stored first.
  if (!(opts.editions ?? LISTING_AGE_EDITIONS).some((e) => e.edition === x.edition)) reasons.push(`no listing-age edition ${x.edition} is stored: store the month's capture first`);
  if (!listingAgeBands(x)) reasons.push("the bands builder refuses this reading (writer stale, other window or read gate, unswept rows, boards not read, or bands that do not add up)");
  reasons.push(...sequenceProblems(x.edition, opts.stored ?? LISTING_AGE_BAND_READINGS));
  return done(kind, x.edition, x, reasons);
}

export function checkEntryBandsReading(r: unknown, opts: { stored?: readonly EntryBandReading[]; editions?: readonly EntryShareEdition[] }): Verdict<EntryBandReading> {
  const kind = "entry-bands";
  if (!isObj(r) || typeof r.edition !== "string" || !validIso(r.computed_at)) return refuse(kind, null, ["not a level-band reading"]);
  const x = r as unknown as EntryBandReading;
  const reasons: string[] = [];
  if (month(x.computed_at) !== x.edition) reasons.push(`computed_at ${x.computed_at} is not in the edition's month`);
  if (!(opts.editions ?? ENTRY_SHARE_EDITIONS).some((e) => e.edition === x.edition)) reasons.push(`no entry-share edition ${x.edition} is stored: store the month's capture first`);
  if (!entryBands(x)) reasons.push("the bands builder refuses this reading (another window or audit threshold, or levels that do not add up)");
  reasons.push(...sequenceProblems(x.edition, opts.stored ?? ENTRY_BAND_READINGS));
  return done(kind, x.edition, x, reasons);
}

// ---- The changelog line each edition DRAFTS (never published by this code) ----
const LANGS = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"] as const;
/** The draft's closing sentence per language (the headline before it is the page's own string). */
const CHANGELOG_TAIL: Record<(typeof LANGS)[number], string> = {
  en: "Earlier editions keep their own links and CSV files.",
  "en-GB": "Earlier editions keep their own links and CSV files.",
  de: "Frühere Ausgaben behalten ihre eigenen Links und CSV-Dateien.",
  es: "Las ediciones anteriores conservan sus propios enlaces y archivos CSV.",
  fr: "Les éditions précédentes gardent leurs propres liens et fichiers CSV.",
  hi: "पिछले संस्करणों के अपने लिंक और CSV फ़ाइलें बनी रहती हैं।",
  nl: "Eerdere edities houden hun eigen links en CSV-bestanden.",
  pt: "As edições anteriores mantêm seus próprios links e arquivos CSV.",
  tl: "Nananatili sa mga naunang edisyon ang sarili nilang mga link at CSV file.",
};

export interface ChangelogDraft {
  status: string;
  entry: { id: string; date: null; tags: ["new"] };
  /** changelogEntries.<id> per language, for src/i18n/changelog/<lang>.json once live. */
  strings: Record<string, { title: string; description: string }>;
}

const fill = (s: string | undefined, vars: Record<string, string | number>) => String(s ?? "").replace(/\{\{(\w+)\}\}/g, (_, k) => String(vars[k] ?? ""));
const camel = (s: string) => s.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());

/**
 * The 9-language changelog entry for one new edition, as a DRAFT: `date` is
 * null until the owner (or the deploy check) has seen the edition live; only
 * then does it go into src/data/changelog.ts and src/i18n/changelog/*.json.
 */
export function changelogDraft(kind: "pay-transparency" | "listing-age" | "entry-share" | "pay-laws", edition: unknown, shards: Record<string, StudyStrings>): ChangelogDraft {
  const strings: ChangelogDraft["strings"] = {};
  let ed = "";
  for (const lang of LANGS) {
    const S = shards[lang];
    if (!S) throw new Error(`no data-study strings for ${lang}`);
    const tag = lang === "en" ? "en-US" : lang;
    const { fmt, pct } = studyFormat(tag);
    let title = "", headline = "";
    if (kind === "pay-transparency") {
      const e = edition as PayStudyEdition; ed = e.edition;
      const name = payStudyEditionName(e, tag); const o = payStudyOverall(e);
      title = fill(S.heading, { edition: name });
      headline = fill(S.payEditionHeadline, { edition: name, measured: payStudyMeasuredDay(e), pct: pct(o.payPct), total: fmt(o.total) });
    } else if (kind === "listing-age") {
      const e = edition as ListingAgeEdition; ed = e.edition;
      const name = listingAgeEditionName(e, tag); const own = listingAgeClasses(e).find((c) => c.key === "employer")!;
      title = fill(S.ageHeading, { edition: name });
      headline = fill(S.ageEditionHeadline, { edition: name, measured: listingAgeMeasuredDay(e), pct: pct(own.pct), total: fmt(listingAgeOverall(e).total) });
    } else if (kind === "entry-share") {
      const e = edition as EntryShareEdition; ed = e.edition;
      const name = entryShareEditionName(e, tag); const o = entryShareOverall(e);
      title = fill(S.entryHeading, { edition: name });
      headline = fill(S.entryEditionHeadline, { edition: name, measured: entryShareMeasuredDay(e), pct: pct(o.pct), total: fmt(o.open) });
    } else {
      const e = edition as PayLawsEdition; ed = e.edition;
      title = S.lawsHeading;
      let asOf = e.as_of;
      try { asOf = new Intl.DateTimeFormat(tag, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${e.as_of}T12:00:00Z`)); } catch { /* keep the ISO day */ }
      headline = fill(S.lawsEditionHeadline, { asOf, n: fmt(e.laws.length), inForce: fmt(payLawCounts(e).postingInForce) });
    }
    if (!title.trim() || !headline.trim()) throw new Error(`changelog draft: no ${!title.trim() ? "title" : "headline"} string for ${lang}`);
    strings[lang] = { title, description: `${headline} ${CHANGELOG_TAIL[lang]}` };
  }
  return {
    status: "DRAFT, NOT PUBLISHED. Add to src/data/changelog.ts and src/i18n/changelog/<lang>.json only after the edition is checked live (studies-monthly-runbook.md); set date to that day.",
    entry: { id: `${camel(kind)}Edition${ed.replace("-", "")}`, date: null, tags: ["new"] },
    strings,
  };
}
