// THE LISTING-AGE STUDY, ONE DATED EDITION AT A TIME (get found, round 23).
//
// Measure A of the ghost-listings work (memory project_ghost_metric; owner
// decision GD1): a listing's age is the days since the date the EMPLOYER's own
// hiring system gives it, never the day we first saw it (first_seen is when we
// found a posting, not when it was posted: project_stat_provenance). The
// takedown measure (Measure B) is NOT part of this study and must never be:
// it is shadow-only by owner decision (GD3/GD4), and GD5 hides relist counts.
// Nothing here reads, stores or prints a takedown, closure or relist figure.
//
// Two stored records, never live reads:
//  1. src/data/studies/listing-age-<edition>.json: the date_coverage part of
//     get_stats_cache (the same aggregate /ghost-job-index reads for its
//     "which systems state a date" table), captured once. It says, per hiring
//     system, how many postings the board holds as still listed and how many
//     carry the employer's date. The board's listing rule (src/lib/listing/
//     age.ts, mirrored in supabase/functions/public-api/date-classes.ts; the
//     round-23 test holds all three equal) says what KIND of date each
//     system's is, so the study can say how many listings can be aged at all.
//  2. src/data/studies/listing-age-bands-<YYYY-MM>.json: the owner's
//     read-only SQL answer (get-found-1230/r23/owner-listing-age-bands.sql),
//     the age bands. NONE IS STORED YET, so LISTING_AGE_BAND_READINGS is empty
//     and the bands section prints nothing.
//
// Every number this module prints comes from one of those files, a share
// computed from them, a threshold declared below, or a count of rows: nothing
// is typed. Pure: no DOM, no network, no import.meta.
import { LISTING_AGE_BANDS_FILES, LISTING_AGE_FILES } from "@/data/studies/editions";
import { REDATING_SOURCES } from "@/lib/listing/age";
import { publicSourceLabel } from "@/lib/public-source-label";
import { PAY_STUDY_LICENCE, payStudyChartSvg, studyFormat, type StudyRow, type StudyStrings } from "@/lib/studies/pay-transparency-study";
import { editionsBlockHtml, olderEditions, pointsDelta, sameBasis, type EditionChanges } from "@/lib/studies/study-editions";

export interface ListingAgeEdition {
  edition: string;
  source: string;
  captured_at: string;
  note?: string;
  reading: {
    cache_computed_at: string;
    stale_parts: unknown[];
    date_coverage_computed_at: string;
    date_coverage: Array<{ source: string; total: number; dated: number }>;
    ghost_stats: { computed_at: string; open_window_days: number | null; stale_parts?: unknown[] };
    /**
     * The kind of date each system's dated postings had WHEN CAPTURED (round
     * 25: the capture stores the listing rule's answer, so a later change to
     * the rule never re-sorts a published edition). Older editions use
     * FROZEN_DATE_CLASSES.
     */
    date_classes?: Record<string, Exclude<DateClass, "none">>;
  };
}

/** A stored answer of the owner's read-only SQL (r23/owner-listing-age-bands.sql). Counts only. */
export interface ListingAgeBandReading {
  edition: string;
  computed_at: string;
  /** The oldest employer date the board keeps (job-board long-open.ts LONG_OPEN_MAX_DAYS). */
  max_days: number;
  /** The board's search window, in days (the same 30 the reading's open_window_days states). */
  window_days: number;
  min_postings: number;
  /** When the older-roles table was last written: a stale writer means the 31-90 band is not known. */
  long_open_last_write: string | null;
  /** Both bands count only boards wholly read within this many days (long-open.ts LONG_OPEN_READ_MS, the board's own rule). */
  board_read_max_days: number;
  /** Postings dated past the window still awaiting the freshness sweep: they fall in no band. */
  stale_rows_in_postings: number;
  /** Per system: boards read within board_read_max_days, of all its boards with a still-listed posting (review N1). */
  boards: Record<string, { read: number; all: number }>;
  systems: Array<{ source: string; dated: number; d0_30: number; d31_60: number; d61_90: number }>;
}

/** The editions, newest first, from the generated registry (round 25): a new month is a stored file, never a typed import. */
export const LISTING_AGE_EDITIONS: readonly ListingAgeEdition[] = LISTING_AGE_FILES as readonly ListingAgeEdition[];
export const LISTING_AGE_LATEST: ListingAgeEdition = LISTING_AGE_EDITIONS[0];
/** The band readings, newest first. Empty until the owner runs round 23's SQL. */
export const LISTING_AGE_BAND_READINGS: readonly ListingAgeBandReading[] = LISTING_AGE_BANDS_FILES as readonly ListingAgeBandReading[];
/** The band reading stored for an edition's month, if any (round 25: a band reading is drawn only beside its own month's edition). */
export const listingAgeBandsFor = (e: { edition: string }, all: readonly ListingAgeBandReading[] = LISTING_AGE_BAND_READINGS) => all.find((r) => r.edition === e.edition) ?? null;

export const LISTING_AGE_PATH = "/ghost-job-index";
export const listingAgeAnchor = (e: ListingAgeEdition) => `study-${e.edition}`;
export const listingAgeCsvPath = (e: ListingAgeEdition) => `/data/listing-age-${e.edition}.csv`;
export const listingAgeBandsCsvPath = (r: ListingAgeBandReading) => `/data/listing-age-bands-${r.edition}.csv`;
/** The aggregate figures' licence: the data pages' default (SEO-F24), the same constant round 21 uses. */
export const LISTING_AGE_LICENCE = PAY_STUDY_LICENCE;

/** A band reading is drawn only when the older-roles writer wrote within this many days of the reading. */
export const LISTING_AGE_WRITER_MAX_DAYS = 3;
/** The board shows an older role only when its board was wholly read within this many days (long-open.ts LONG_OPEN_READ_MS). */
export const LISTING_AGE_BOARD_READ_MAX_DAYS = 3;
/** A band reading is refused when rows awaiting the freshness sweep exceed this share of its dated listings. */
export const LISTING_AGE_MAX_UNSWEPT_SHARE = 0.01;
/** A system is counted only when at least this share of its boards were read within the gate (review N1). */
export const LISTING_AGE_MIN_READ_SHARE = 0.8;
/** A system is named in a band finding only with at least this many dated listings. */
export const LISTING_AGE_BAND_MIN = 500;
/** The bands' upper edges in days, as the SQL counts them: the search window, then to the oldest date kept. */
export const LISTING_AGE_BAND_EDGES = [30, 60, 90] as const;

// ---- Date classes: the board's own listing rule, per system ----
export type DateClass = "employer" | "employer_relative" | "feed_date_moves_on_edit" | "republish_moves_date" | "none";
/** Display order: the one class whose dates can show a long-listed role first. */
export const DATE_CLASS_ORDER: readonly DateClass[] = ["employer", "employer_relative", "feed_date_moves_on_edit", "republish_moves_date", "none"];
/** Systems that state a date as "N days ago" (Workday): the public-api mirror's EMPLOYER_RELATIVE. */
export const EMPLOYER_RELATIVE_SOURCES: readonly string[] = ["workday"];
/** Systems that move the date when the same posting is republished (Ashby): the mirror's REPUBLISH_MOVES_DATE. */
export const REPUBLISH_SOURCES: readonly string[] = ["ashby"];
/** Workday's last "posted N days ago" step is "30+ days" (date-classes.ts, employer_relative): its dates never reach further back. */
export const EMPLOYER_RELATIVE_CAP_DAYS = 30;

/** The CSV's English names for the classes (held equal to the en shard's ageClass_* by the round-23 test). */
export const DATE_CLASS_LABEL_EN: Record<DateClass, string> = {
  employer: "Employer's own date",
  employer_relative: "Days-ago count",
  feed_date_moves_on_edit: "Date moves on edit or repost",
  republish_moves_date: "Date moves on republish",
  none: "No date",
};

/** The class of a system's DATED postings (its undated ones are "none"). */
export function systemDateClass(source: string): Exclude<DateClass, "none"> {
  const s = source.trim().toLowerCase();
  if (REDATING_SOURCES.includes(s)) return "feed_date_moves_on_edit";
  if (EMPLOYER_RELATIVE_SOURCES.includes(s)) return "employer_relative";
  if (REPUBLISH_SOURCES.includes(s)) return "republish_moves_date";
  return "employer";
}

/**
 * The classes the listing rule gave on the day of an edition stored before
 * the capture recorded them (2026-12: src/lib/listing/age.ts REDATING_SOURCES,
 * Workday's days-ago count, Ashby's republish; every other system its own
 * date). Frozen so the published edition never re-sorts; the round-25 test
 * holds it equal to the rule the December edition was published under.
 */
export const FROZEN_DATE_CLASSES: Record<string, Record<string, Exclude<DateClass, "none">>> = {
  "2026-12": {
    workday: "employer_relative", oracle: "employer", smartrecruiters: "employer", greenhouse: "employer", paylocity: "feed_date_moves_on_edit",
    ukg: "feed_date_moves_on_edit", workable: "employer", ashby: "republish_moves_date", teamtailor: "employer", jazzhr: "employer",
    breezy: "feed_date_moves_on_edit", adp: "employer", lever: "employer", bamboohr: "employer", recruitee: "employer",
    usajobs: "feed_date_moves_on_edit", pinpoint: "employer", personio: "employer", rippling: "employer",
  },
};

/** A system's class in THIS edition: what the capture stored, else the frozen map, else today's rule. */
export function editionDateClass(e: ListingAgeEdition, source: string): Exclude<DateClass, "none"> {
  return e.reading.date_classes?.[source] ?? FROZEN_DATE_CLASSES[e.edition]?.[source] ?? systemDateClass(source);
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const esc = (s: unknown) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fill = (s: string | undefined, vars: Record<string, string | number>) =>
  String(s ?? "").replace(/\{\{(\w+)\}\}/g, (_, k) => String(vars[k] ?? ""));
/** A share to one decimal, as the reading's own shares are stated. */
export const share1 = (n: number, of: number) => (of > 0 ? Math.round((1000 * n) / of) / 10 : 0);

export interface AgeSystemRow { key: string; label: string; total: number; dated: number; datedPct: number; dateClass: DateClass }
export interface AgeClassRow { key: DateClass; total: number; pct: number; systems: string[] }

export function listingAgeSystems(e: ListingAgeEdition): AgeSystemRow[] {
  return e.reading.date_coverage
    .filter((r) => typeof r.source === "string" && isNum(r.total) && isNum(r.dated) && r.total > 0 && r.dated >= 0 && r.dated <= r.total)
    .map((r) => ({ key: r.source, label: publicSourceLabel(r.source) ?? r.source, total: r.total, dated: r.dated, datedPct: share1(r.dated, r.total), dateClass: r.dated > 0 ? editionDateClass(e, r.source) : ("none" as const) }))
    .sort((a, b) => b.total - a.total || a.key.localeCompare(b.key));
}

export function listingAgeOverall(e: ListingAgeEdition): { total: number; dated: number; datedPct: number } {
  const rows = listingAgeSystems(e);
  const total = rows.reduce((s, r) => s + r.total, 0);
  const dated = rows.reduce((s, r) => s + r.dated, 0);
  return { total, dated, datedPct: share1(dated, total) };
}

/** Every still-listed posting in exactly one class: a system's dated rows in its class, its undated rows in "none". */
export function listingAgeClasses(e: ListingAgeEdition): AgeClassRow[] {
  const rows = listingAgeSystems(e);
  const { total } = listingAgeOverall(e);
  const by = new Map<DateClass, { n: number; systems: string[] }>(DATE_CLASS_ORDER.map((c) => [c, { n: 0, systems: [] }]));
  for (const r of rows) {
    if (r.dated > 0) { const b = by.get(r.dateClass)!; b.n += r.dated; b.systems.push(r.label); }
    if (r.total > r.dated) { const b = by.get("none")!; b.n += r.total - r.dated; b.systems.push(r.label); }
  }
  return DATE_CLASS_ORDER.map((c) => ({ key: c, total: by.get(c)!.n, pct: share1(by.get(c)!.n, total), systems: by.get(c)!.systems }));
}

/** "2026-12-31 02:00 UTC": when the date_coverage part was computed (the figures' own stamp). */
export function listingAgeMeasured(e: ListingAgeEdition): string {
  const d = new Date(e.reading.date_coverage_computed_at).toISOString();
  return `${d.slice(0, 10)} ${d.slice(11, 16)} UTC`;
}
export const listingAgeMeasuredDay = (e: ListingAgeEdition) => new Date(e.reading.date_coverage_computed_at).toISOString().slice(0, 10);
export function listingAgeEditionName(e: ListingAgeEdition, lang = "en-US"): string {
  const [y, m] = e.edition.split("-").map(Number);
  return new Intl.DateTimeFormat(lang, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 15)));
}

// ---- Band readings (dormant until the owner's SQL answer is stored) ----
export interface AgeBandRow { key: string; label: string; dated: number; d0_30: number; d31_60: number; d61_90: number; older: number; olderPct: number; dateClass: Exclude<DateClass, "none"> }

/**
 * The band reading's rows, or null when it may not be drawn: no reading, a
 * malformed one, a writer that had stopped (the 31-90 band would read as
 * "none older" when it is "not known"), or bands that do not add up.
 */
export function listingAgeBands(r: ListingAgeBandReading | null | undefined): AgeBandRow[] | null {
  if (!r || !Number.isFinite(Date.parse(r.computed_at)) || !isNum(r.min_postings)) return null;
  // The reading must count the bands this module labels (a different window would mislabel every column).
  if (r.window_days !== LISTING_AGE_BAND_EDGES[0] || r.max_days !== LISTING_AGE_BAND_EDGES[2]) return null;
  // Counted with the board's own freshness gate per board, or not at all (review H3).
  if (r.board_read_max_days !== LISTING_AGE_BOARD_READ_MAX_DAYS || !isNum(r.stale_rows_in_postings)) return null;
  if (!r.boards || typeof r.boards !== "object") return null;
  const wellRead = (src: string) => {
    const b = r.boards[src];
    return !!b && isNum(b.read) && isNum(b.all) && b.all > 0 && b.read <= b.all && b.read >= LISTING_AGE_MIN_READ_SHARE * b.all;
  };
  const floor = Math.max(r.min_postings, LISTING_AGE_BAND_MIN);
  const last = r.long_open_last_write ? Date.parse(r.long_open_last_write) : NaN;
  if (!Number.isFinite(last) || Date.parse(r.computed_at) - last > LISTING_AGE_WRITER_MAX_DAYS * 86_400_000) return null;
  const rows = (Array.isArray(r.systems) ? r.systems : [])
    .filter((s) => typeof s.source === "string" && [s.dated, s.d0_30, s.d31_60, s.d61_90].every((n) => isNum(n) && n >= 0) && s.dated === s.d0_30 + s.d31_60 + s.d61_90 && s.dated >= floor && wellRead(s.source))
    .map((s) => {
      const older = s.d31_60 + s.d61_90;
      return { key: s.source, label: publicSourceLabel(s.source) ?? s.source, dated: s.dated, d0_30: s.d0_30, d31_60: s.d31_60, d61_90: s.d61_90, older, olderPct: share1(older, s.dated), dateClass: systemDateClass(s.source) };
    })
    .sort((a, b) => b.olderPct - a.olderPct || b.dated - a.dated);
  const datedAll = rows.reduce((s, b) => s + b.dated, 0);
  if (r.stale_rows_in_postings > LISTING_AGE_MAX_UNSWEPT_SHARE * datedAll) return null;
  return rows.length >= 2 ? rows : null;
}

// ---- CSV ----
const csvCell = (v: string | number | null) => {
  if (v === null) return "";
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const LISTING_AGE_CSV_HEADER = ["edition", "measured_at", "dimension", "key", "label", "date_class", "postings", "dated_postings", "dated_pct", "share_of_all_pct", "source_url", "licence"];
const isoZ = (iso: string) => new Date(iso).toISOString().replace(/\.\d{3}Z$/, "Z");

/** One line for all still-listed postings, one per date class, one per hiring system. Blank = not a figure of that row. */
export function listingAgeCsv(e: ListingAgeEdition, site = "https://resumebooster.work"): string {
  const at = isoZ(e.reading.date_coverage_computed_at);
  const url = `${site}${LISTING_AGE_PATH}#${listingAgeAnchor(e)}`;
  const all = listingAgeOverall(e);
  const line = (cells: Array<string | number | null>) => [e.edition, at, ...cells, url, LISTING_AGE_LICENCE].map(csvCell).join(",");
  return [
    LISTING_AGE_CSV_HEADER.join(","),
    line(["all", "all", "All still-listed postings", null, all.total, all.dated, all.datedPct, null]),
    ...listingAgeClasses(e).map((c) => line(["date_class", c.key, DATE_CLASS_LABEL_EN[c.key], c.key, c.total, null, null, c.pct])),
    ...listingAgeSystems(e).map((r) => line(["hiring_system", r.key, r.label, r.dateClass, r.total, r.dated, r.datedPct, share1(r.total, all.total)])),
  ].join("\n") + "\n";
}

export const LISTING_AGE_BANDS_CSV_HEADER = ["edition", "measured_at", "key", "label", "date_class", "dated_listings", "dated_0_30_days", "dated_31_60_days", "dated_61_90_days", "dated_31_90_pct", "source_url", "licence"];
export function listingAgeBandsCsv(r: ListingAgeBandReading, site = "https://resumebooster.work"): string {
  const rows = listingAgeBands(r) ?? [];
  const url = `${site}${LISTING_AGE_PATH}#bands-${r.edition}`;
  return [
    LISTING_AGE_BANDS_CSV_HEADER.join(","),
    ...rows.map((b) => [r.edition, isoZ(r.computed_at), b.key, b.label, b.dateClass, b.dated, b.d0_30, b.d31_60, b.d61_90, b.olderPct, url, LISTING_AGE_LICENCE].map(csvCell).join(",")),
  ].join("\n") + "\n";
}

// ---- HTML ----
function systemsTable(rows: AgeSystemRow[], S: StudyStrings, lang: string): string {
  const { fmt, pct } = studyFormat(lang);
  const head = [S.colSystem, S.colPostings, S.ageColDated, S.ageColClass];
  const body = rows.map((r) => `<tr><td class="py-1 pr-4">${esc(r.label)}</td><td class="py-1 pr-4 text-right tabular-nums">${esc(fmt(r.total))}</td><td class="py-1 pr-4 text-right tabular-nums">${esc(pct(r.datedPct))}</td><td class="py-1">${esc(S[`ageClass_${r.dateClass}`])}</td></tr>`).join("");
  return `<div class="overflow-x-auto" tabindex="0" role="region" aria-label="${esc(S.tableRegionLabel)}"><table class="w-full text-sm mt-2"><thead><tr>${head.map((h, i) => `<th scope="col" class="py-1 pr-4 font-medium ${i === 1 || i === 2 ? "text-right" : "text-left"}">${esc(h)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function classTable(rows: AgeClassRow[], S: StudyStrings, lang: string): string {
  const { fmt, pct } = studyFormat(lang);
  const body = rows.map((c) => `<tr><td class="py-1 pr-4">${esc(S[`ageClass_${c.key}`])}</td><td class="py-1 pr-4 text-right tabular-nums">${esc(fmt(c.total))}</td><td class="py-1 pr-4 text-right tabular-nums">${esc(pct(c.pct))}</td><td class="py-1">${esc(c.systems.join(", "))}</td></tr>`).join("");
  return `<details class="mt-2"><summary class="text-sm cursor-pointer">${esc(S.tableSummary)}</summary><div class="overflow-x-auto" tabindex="0" role="region" aria-label="${esc(S.tableRegionLabel)}"><table class="w-full text-sm mt-2"><thead><tr>${[S.ageColClass, S.colPostings, S.ageColShare, S.ageColSystems].map((h, i) => `<th scope="col" class="py-1 pr-4 font-medium ${i === 1 || i === 2 ? "text-right" : "text-left"}">${esc(h)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div></details>`;
}

/** The bands part, or "" when no drawable reading exists (it never prints a band it has not measured). */
export function listingAgeBandsHtml(r: ListingAgeBandReading | null | undefined, S: StudyStrings, lang = "en-US"): string {
  const rows = listingAgeBands(r);
  if (!r || !rows) return "";
  const { fmt, pct, num } = studyFormat(lang);
  const anchor = `bands-${r.edition}`;
  const d = new Date(r.computed_at).toISOString();
  const measured = `${d.slice(0, 10)} ${d.slice(11, 16)} UTC`;
  // The headline pools only systems whose dates the listing rule calls the employer's own (class "employer").
  const own = rows.filter((b) => b.dateClass === "employer");
  const ownDated = own.reduce((s, b) => s + b.dated, 0);
  const ownOlder = own.reduce((s, b) => s + b.older, 0);
  const ownPct = share1(ownOlder, ownDated);
  const chartRows: StudyRow[] = rows.map((b) => ({ key: b.key, label: b.label, total: b.dated, payPct: b.olderPct, payN: b.older, modePct: null, modeN: null }));
  const fig = payStudyChartSvg(`${anchor}-older`, chartRows, own.length ? ownPct : null, S.ageBandsFigTitle,
    fill(S.ageBandsFigDesc, { measured, window: fmt(r.window_days), max: fmt(r.max_days), days: fmt(r.board_read_max_days) }),
    { ...S, barTitle: S.ageBandsBarTitle, refLabel: S.ageBandsRefLabel }, lang);
  const body = rows.map((b) => `<tr><td class="py-1 pr-4">${esc(b.label)}</td>${[b.dated, b.d0_30, b.d31_60, b.d61_90].map((n) => `<td class="py-1 pr-4 text-right tabular-nums">${esc(fmt(n))}</td>`).join("")}<td class="py-1 text-right tabular-nums">${esc(pct(b.olderPct))}</td></tr>`).join("");
  const [e1, e2, e3] = LISTING_AGE_BAND_EDGES;
  const heads = [S.colSystem, S.ageBandsColDated, fill(S.ageBandsCol, { from: fmt(0), to: fmt(e1) }), fill(S.ageBandsCol, { from: fmt(e1 + 1), to: fmt(e2) }), fill(S.ageBandsCol, { from: fmt(e2 + 1), to: fmt(e3) }), fill(S.ageBandsColOlder, { from: fmt(e1 + 1), to: fmt(e3) })];
  const ashby = rows.find((b) => b.dateClass === "republish_moves_date");
  return `<div id="${esc(anchor)}" class="mt-8" data-bands="${esc(r.edition)}">
<h3 class="text-lg font-semibold mb-2">${esc(fill(S.ageBandsHeading, { window: fmt(r.window_days) }))}</h3>
${own.length ? `<p class="text-sm mb-2">${esc(fill(S.ageBandsFinding, { days: fmt(r.board_read_max_days), n: fmt(ownDated), k: fmt(ownOlder), pct: num(ownPct), systems: own.map((b) => b.label).join(", "), window: fmt(r.window_days), max: fmt(r.max_days), measured }))}</p>` : ""}
<p class="text-sm text-muted-foreground mb-2">${esc(fill(S.ageBandsFloor, { max: fmt(r.max_days) }))}</p>
${ashby ? `<p class="text-sm text-muted-foreground mb-2">${esc(fill(S.ageBandsRepublish, { label: ashby.label }))}</p>` : ""}
<figure class="mt-4"><figcaption class="text-base font-semibold mb-2">${esc(S.ageBandsFigTitle)}</figcaption>${fig}
<details class="mt-2"><summary class="text-sm cursor-pointer">${esc(S.tableSummary)}</summary><div class="overflow-x-auto" tabindex="0" role="region" aria-label="${esc(S.tableRegionLabel)}"><table class="w-full text-sm mt-2"><thead><tr>${heads.map((h, i) => `<th scope="col" class="py-1 pr-4 font-medium ${i ? "text-right" : "text-left"}">${esc(h)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div></details></figure>
<p class="text-sm mb-2"><a href="${esc(listingAgeBandsCsvPath(r))}" download class="text-primary underline font-semibold">${esc(S.ageBandsDownload)}</a></p>
</div>`;
}

/**
 * The study section, as HTML. `S` is the data-study shard's "dataStudy"
 * object. Returns "" when the edition lacks the figures it is made of.
 */
export function listingAgeHtml(e: ListingAgeEdition, S: StudyStrings, opts: { site?: string; lang?: string; bands?: ListingAgeBandReading | null; editions?: readonly ListingAgeEdition[] } = {}): string {
  const site = opts.site ?? "https://resumebooster.work";
  const systems = listingAgeSystems(e);
  const all = listingAgeOverall(e);
  const win = e.reading.ghost_stats?.open_window_days;
  if (systems.length < 2 || all.total <= 0 || !isNum(win)) return "";
  const lang = opts.lang ?? "en-US";
  const { fmt, pct, num } = studyFormat(lang);
  const edName = listingAgeEditionName(e, lang);
  const measured = listingAgeMeasured(e);
  const anchor = listingAgeAnchor(e);
  const pageUrl = `${site}${LISTING_AGE_PATH}#${anchor}`;
  const classes = listingAgeClasses(e);
  const cls = (k: DateClass) => classes.find((c) => c.key === k)!;

  const p = (k: string, v: Record<string, string | number> = {}, c = "text-sm text-muted-foreground mb-2") => `<p class="${c}">${esc(fill(S[k], v))}</p>`;
  const li = (k: string, v: Record<string, string | number> = {}) => `<li>${esc(fill(S[k], v))}</li>`;
  const finding = (k: DateClass, key: string) => {
    const c = cls(k);
    return c.total > 0 ? li(key, { pct: num(c.pct), n: fmt(c.total), labels: c.systems.join(", "), cap: fmt(EMPLOYER_RELATIVE_CAP_DAYS) }) : "";
  };

  const chartRows: StudyRow[] = classes.map((c) => ({ key: c.key, label: S[`ageClass_${c.key}`], total: c.total, payPct: c.pct, payN: c.total, modePct: null, modeN: null }));
  const fig1 = payStudyChartSvg(`${anchor}-class`, chartRows, null, S.ageFig1Title, fill(S.ageFig1Desc, { measured, total: fmt(all.total) }), { ...S, barTitle: S.ageBarTitle }, lang);
  const own = cls("employer");

  return `<section id="${esc(anchor)}" class="py-12 border-t border-border" data-study="listing-age-${esc(e.edition)}">
<div class="container max-w-4xl">
<h2 class="text-2xl font-bold mb-2">${esc(fill(S.ageHeading, { edition: edName }))}</h2>
${p("ageIntro", { measured, total: fmt(all.total) })}
<div class="rounded-xl border border-border p-4 my-4">
<h3 class="text-base font-semibold mb-2">${esc(S.ageIsHeading)}</h3>
<ul class="list-disc pl-5 text-sm space-y-1">${li("ageIs1")}${li("ageIs2")}${li("ageIs3")}${li("ageIs4")}</ul>
</div>
<div class="grid sm:grid-cols-2 gap-4 my-4">
<p class="rounded-xl border border-border p-4"><strong class="block text-3xl">${esc(pct(all.datedPct))}</strong><span class="text-sm">${esc(fill(S.ageStatDated, { n: fmt(all.dated), total: fmt(all.total) }))}</span></p>
<p class="rounded-xl border border-border p-4"><strong class="block text-3xl">${esc(pct(own.pct))}</strong><span class="text-sm">${esc(fill(S.ageStatOwn, { n: fmt(own.total), total: fmt(all.total) }))}</span></p>
</div>
<h3 class="text-lg font-semibold mt-6 mb-2">${esc(S.findingsHeading)}</h3>
<ul class="list-disc pl-5 text-sm space-y-1">
${finding("employer", "ageFindingEmployer")}${finding("employer_relative", "ageFindingRelative")}${finding("feed_date_moves_on_edit", "ageFindingMoves")}${finding("republish_moves_date", "ageFindingRepublish")}${finding("none", "ageFindingNone")}
${li("ageFindingWindow", { window: fmt(win) })}
</ul>
<figure class="mt-6">
<figcaption class="text-base font-semibold mb-2">${esc(S.ageFig1Title)}</figcaption>
${fig1}
${classTable(classes, S, lang)}
</figure>
<figure class="mt-6">
<figcaption class="text-base font-semibold mb-2">${esc(S.ageTableTitle)}</figcaption>
${systemsTable(systems, S, lang)}
</figure>
${listingAgeBandsHtml(opts.bands === undefined ? listingAgeBandsFor(e) : opts.bands, S, lang)}
<h3 class="text-lg font-semibold mt-6 mb-2">${esc(S.methodHeading)}</h3>
<ul class="list-disc pl-5 text-sm space-y-1">
${li("ageM1", { measured })}${li("ageM2")}${li("ageM3")}${li("ageM4", { window: fmt(win) })}
</ul>
<h3 class="text-lg font-semibold mt-6 mb-2">${esc(S.limitsHeading)}</h3>
<ul class="list-disc pl-5 text-sm space-y-1">
${li("ageL1")}${li("ageL2", { window: fmt(win) })}${li("ageL3")}${li("ageL4")}${li("ageL5")}
</ul>
<h3 class="text-lg font-semibold mt-6 mb-2">${esc(S.datasetHeading)}</h3>
<p class="text-sm mb-2"><a href="${esc(listingAgeCsvPath(e))}" download class="text-primary underline font-semibold">${esc(fill(S.download, { edition: edName }))}</a> <span class="text-muted-foreground">(CSV, ${esc(fill(S.rows, { n: fmt(1 + classes.length + systems.length) }))})</span></p>
<p class="text-sm text-muted-foreground mb-2">${esc(S.ageDatasetNote)} <a href="${LISTING_AGE_LICENCE}" rel="license" class="text-primary underline">CC BY 4.0</a>.</p>
<h3 class="text-lg font-semibold mt-6 mb-2">${esc(S.citeHeading)}</h3>
<p class="text-sm" data-cite="listing-age-${esc(e.edition)}">${esc(fill(S.ageCite, { edition: edName, measured: listingAgeMeasuredDay(e), url: pageUrl }))}</p>${listingAgeEditionsHtml(e, S, { site, lang, editions: opts.editions })}
</div>
</section>`;
}

// ---- Earlier editions (round 25) ----
/**
 * What an edition is counted over: the source, the window, and each system
 * with the kind of date it had. A system added or gone, or a system whose
 * kind of date changed, makes the two editions different bases.
 */
export function listingAgeBasis(e: ListingAgeEdition) {
  return {
    source: e.source,
    window: e.reading.ghost_stats?.open_window_days ?? null,
    systems: e.reading.date_coverage.map((r) => `${r.source}:${editionDateClass(e, r.source)}`).sort(),
  };
}

/** The earlier-editions block under edition `e` ("" when `e` has no earlier edition). */
export function listingAgeEditionsHtml(e: ListingAgeEdition, S: StudyStrings, opts: { site?: string; lang?: string; editions?: readonly ListingAgeEdition[] } = {}): string {
  const older = olderEditions(e, opts.editions ?? LISTING_AGE_EDITIONS);
  if (!older.length) return "";
  const site = opts.site ?? "https://resumebooster.work";
  const lang = opts.lang ?? "en-US";
  const { fmt, pct, signed } = studyFormat(lang);
  const prev = older[0];
  const prevName = listingAgeEditionName(prev, lang);
  const own = (x: ListingAgeEdition) => listingAgeClasses(x).find((c) => c.key === "employer")!;
  let changes: EditionChanges;
  if (sameBasis(listingAgeBasis(prev), listingAgeBasis(e))) {
    const a = own(prev), b = own(e);
    changes = {
      kind: "compared", heading: fill(S.changesHeading, { prev: prevName }), note: S.changesNote,
      lines: [
        fill(S.ageChangeShare, { from: pct(a.pct), to: pct(b.pct), delta: signed(pointsDelta(a.pct, b.pct)) }),
        fill(S.ageChangeTotal, { from: fmt(listingAgeOverall(prev).total), to: fmt(listingAgeOverall(e).total) }),
      ],
    };
  } else {
    changes = { kind: "basis_changed", heading: fill(S.changesHeading, { prev: prevName }), text: fill(S.basisChanged, { prev: prevName }) };
  }
  const stubs = older.map((x) => {
    const name = listingAgeEditionName(x, lang);
    return {
      anchor: listingAgeAnchor(x), edition: x.edition, citeKey: `listing-age-${x.edition}`, csvPath: listingAgeCsvPath(x), csvLabel: S.editionCsv,
      extras: (() => { const b = listingAgeBandsFor(x); return b ? [{ anchor: `bands-${b.edition}`, csvPath: listingAgeBandsCsvPath(b), label: S.ageBandsDownload }] : []; })(),
      headline: fill(S.ageEditionHeadline, { edition: name, measured: listingAgeMeasuredDay(x), pct: pct(own(x).pct), total: fmt(listingAgeOverall(x).total) }),
      cite: fill(S.ageCite, { edition: name, measured: listingAgeMeasuredDay(x), url: `${site}${LISTING_AGE_PATH}#${listingAgeAnchor(x)}` }),
    };
  });
  return editionsBlockHtml({ key: `listing-age-${e.edition}`, heading: S.editionsHeading, intro: S.editionsIntro, stubs, changes });
}

/** The edition as its own schema.org Dataset; every field is true of the CSV. */
export function listingAgeDatasetLd(e: ListingAgeEdition, site: string, orgId: string) {
  const day = listingAgeMeasuredDay(e);
  return {
    "@context": "https://schema.org",
    "@type": "Dataset",
    "@id": `${site}${LISTING_AGE_PATH}#${listingAgeAnchor(e)}`,
    name: `Resume Booster listing-age study, ${listingAgeEditionName(e)} edition`,
    description: "How many job postings still listed on employers' own boards carry a posting date from the employer's hiring system, and what kind of date it is (the employer's own, a days-ago count, a date that moves on edit or republish, or none), overall and by hiring system, on one dated reading. It states no verdict on any employer and counts no takedowns.",
    url: `${site}${LISTING_AGE_PATH}#${listingAgeAnchor(e)}`,
    isAccessibleForFree: true,
    creator: { "@id": orgId },
    license: LISTING_AGE_LICENCE,
    dateCreated: day,
    temporalCoverage: day,
    variableMeasured: ["still-listed postings", "postings with an employer date", "share of postings with an employer date", "postings by kind of employer date", "share of all postings by kind of employer date"],
    distribution: [{ "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: `${site}${listingAgeCsvPath(e)}` }],
  };
}
