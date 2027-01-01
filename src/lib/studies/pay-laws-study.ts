// PAY-TRANSPARENCY LAWS, AND (ONCE A READING EXISTS) PAY STATED BY PLACE
// (get found, round 22).
//
// Two stored records, never live reads:
//  1. src/data/studies/pay-laws-<edition>.json: one row per jurisdiction whose
//     posting-pay rule we READ on an official government page, with the page,
//     its title and the day it was read. The summary is plain words of what
//     that page says, not legal advice; a row whose start date no official
//     page we could read confirms carries in_force_from: null and says so.
//  2. src/data/studies/pay-by-place-<YYYY-MM>.json: the owner's read-only SQL
//     answer (get-found-1230/round22.md), pay stated by US state, Canadian
//     province and country. NONE IS STORED YET, so PAY_PLACE_READINGS is
//     empty and the place charts print nothing: the page never shows a split
//     it has not measured.
//
// Every number this module prints comes from one of those files (or is a
// count of their rows): nothing is typed here. Pure: no DOM, no network.
import { PAY_BY_PLACE_FILES, PAY_LAWS_FILES } from "@/data/studies/editions";
import { editionsBlockHtml, olderEditions } from "@/lib/studies/study-editions";
// The place readings are aggregate figures: the study's licence default (SEO-F24).
import {
  PAY_STUDY_LICENCE, PAY_STUDY_PATH, payStudyChartSvg, studyFormat,
  type StudyRow, type StudyStrings,
} from "@/lib/studies/pay-transparency-study";

export type LawType = "posting" | "on_request" | "before_interview";
export type LawStatus = "in_force" | "enacted_not_in_force" | "transposition_deadline";
export interface PayLawSource { url: string; title: string; read: string }
export interface PayLawRow {
  id: string; jurisdiction: string; country: string; region: string | null;
  type: LawType; status: LawStatus; law: string; requires: string;
  in_force_from: string | null; date_note: string | null; sources: PayLawSource[];
}
export interface PayLawsEdition {
  edition: string; as_of: string; read_on: string; note: string;
  /** Places whose rule we could not read: never counted as having no law. */
  not_listed: Array<{ jurisdiction: string; region?: string; why: string }>;
  laws: PayLawRow[];
}

/** A stored answer of the owner's read-only SQL (round22.md). Counts only; the share is the reading's own. */
export interface PayPlaceReading {
  edition: string;
  /** The laws edition this reading is judged against (the one current on computed_at), so a later laws table never rewrites it. */
  laws_edition: string;
  computed_at: string;
  min_postings: number;
  regions: Array<{ region_code: string; total: number; pay_n: number; pay_pct: number }>;
  countries: Array<{ country: string; total: number; pay_n: number; pay_pct: number }>;
  coverage: { total: number; pay_n: number; pay_pct: number; us_total: number; us_with_region: number; ca_total: number; ca_with_region: number };
}

/** The laws tables, newest first, from the generated registry (round 25): each month's re-read is a stored file. */
export const PAY_LAWS_EDITIONS: readonly PayLawsEdition[] = PAY_LAWS_FILES as readonly PayLawsEdition[];
export const PAY_LAWS_LATEST: PayLawsEdition = PAY_LAWS_EDITIONS[0];
/**
 * The place readings, newest first. Empty until the owner runs round 22's SQL
 * and its answer is stored as src/data/studies/pay-by-place-<YYYY-MM>.json
 * and imported here.
 */
export const PAY_PLACE_READINGS: readonly PayPlaceReading[] = PAY_BY_PLACE_FILES as readonly PayPlaceReading[];
/** The place reading judged against this laws table, if any (the capture stores at most one per table). */
export const payPlaceFor = (e: { edition: string }, all: readonly PayPlaceReading[] = PAY_PLACE_READINGS) => all.find((r) => r.laws_edition === e.edition) ?? null;

/**
 * The laws table's reuse licence: NOT SET. Owner decision SEO-F24 (CC BY 4.0)
 * covers the data pages' aggregate figures; this table is written summaries,
 * so it waits for the owner (round 22 review, H1). While null the page says no
 * licence is set, the CSV's licence cells are blank and the Dataset names none.
 * Setting it means also rewording dataStudy.lawsDatasetNote in 9 languages.
 */
export const PAY_LAWS_LICENCE: string | null = null;

/** The laws edition a place reading names, if this build carries it. */
export const lawsFor = (r: PayPlaceReading): PayLawsEdition | undefined => PAY_LAWS_EDITIONS.find((e) => e.edition === r.laws_edition);

export const payLawsAnchor = (e: PayLawsEdition) => `laws-${e.edition}`;
export const payLawsCsvPath = (e: PayLawsEdition) => `/data/pay-transparency-laws-${e.edition}.csv`;
export const payPlaceCsvPath = (r: PayPlaceReading) => `/data/pay-transparency-by-place-${r.edition}.csv`;
export const payPlaceAnchor = (r: PayPlaceReading) => `place-${r.edition}`;

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const esc = (s: unknown) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fill = (s: string | undefined, vars: Record<string, string | number>) =>
  String(s ?? "").replace(/\{\{(\w+)\}\}/g, (_, k) => String(vars[k] ?? ""));
const validIso = (iso: unknown): iso is string => typeof iso === "string" && Number.isFinite(Date.parse(iso));
const day = (iso: string) => (validIso(iso) ? new Date(iso).toISOString().slice(0, 10) : "");

/** Names for the region codes a reading can carry (ISO 3166-2), so a chart never prints "US-TX". */
const REGION_NAMES: Record<string, string> = {
  "US-AL": "Alabama", "US-AK": "Alaska", "US-AZ": "Arizona", "US-AR": "Arkansas", "US-CA": "California", "US-CO": "Colorado",
  "US-CT": "Connecticut", "US-DE": "Delaware", "US-DC": "District of Columbia", "US-FL": "Florida", "US-GA": "Georgia",
  "US-HI": "Hawaii", "US-ID": "Idaho", "US-IL": "Illinois", "US-IN": "Indiana", "US-IA": "Iowa", "US-KS": "Kansas",
  "US-KY": "Kentucky", "US-LA": "Louisiana", "US-ME": "Maine", "US-MD": "Maryland", "US-MA": "Massachusetts",
  "US-MI": "Michigan", "US-MN": "Minnesota", "US-MS": "Mississippi", "US-MO": "Missouri", "US-MT": "Montana",
  "US-NE": "Nebraska", "US-NV": "Nevada", "US-NH": "New Hampshire", "US-NJ": "New Jersey", "US-NM": "New Mexico",
  "US-NY": "New York State", "US-NC": "North Carolina", "US-ND": "North Dakota", "US-OH": "Ohio", "US-OK": "Oklahoma",
  "US-OR": "Oregon", "US-PA": "Pennsylvania", "US-RI": "Rhode Island", "US-SC": "South Carolina", "US-SD": "South Dakota",
  "US-TN": "Tennessee", "US-TX": "Texas", "US-UT": "Utah", "US-VT": "Vermont", "US-VA": "Virginia", "US-WA": "Washington",
  "US-WV": "West Virginia", "US-WI": "Wisconsin", "US-WY": "Wyoming", "US-PR": "Puerto Rico",
  "CA-AB": "Alberta", "CA-BC": "British Columbia", "CA-MB": "Manitoba", "CA-NB": "New Brunswick", "CA-NL": "Newfoundland and Labrador",
  "CA-NS": "Nova Scotia", "CA-NT": "Northwest Territories", "CA-NU": "Nunavut", "CA-ON": "Ontario", "CA-PE": "Prince Edward Island",
  "CA-QC": "Quebec", "CA-SK": "Saskatchewan", "CA-YT": "Yukon",
};
export const regionName = (code: string) => REGION_NAMES[code] ?? code;
const countryName = (code: string, lang: string) => {
  try { return new Intl.DisplayNames([lang], { type: "region" }).of(code) ?? code; } catch { return code; }
};

/**
 * True when the row's rule applied on `on` (YYYY-MM-DD). A row with no
 * confirmed start date is known to apply only from the day its present-tense
 * official page was read, never earlier (review L13).
 */
export function lawAppliesOn(l: PayLawRow, on: string): boolean {
  if (l.status !== "in_force" || !on) return false;
  if (l.in_force_from !== null) return l.in_force_from <= on;
  const firstRead = l.sources.map((s) => s.read).sort()[0];
  return !!firstRead && firstRead <= on;
}

/** Rows in table order: country (US, CA, then the rest), then jurisdiction name. */
export function payLawRows(e: PayLawsEdition): PayLawRow[] {
  const rank = (c: string) => (c === "US" ? 0 : c === "CA" ? 1 : 2);
  return [...e.laws].sort((a, b) => rank(a.country) - rank(b.country) || a.jurisdiction.localeCompare(b.jurisdiction, "en"));
}

/** The counts the summary sentence prints, from the rows (never typed). */
export function payLawCounts(e: PayLawsEdition) {
  const rows = e.laws;
  const posting = rows.filter((l) => l.type === "posting" && lawAppliesOn(l, e.as_of));
  return {
    postingInForce: posting.length,
    postingUs: posting.filter((l) => l.country === "US").length,
    postingCa: posting.filter((l) => l.country === "CA").length,
    notYet: rows.filter((l) => l.status === "enacted_not_in_force").length,
    onRequest: rows.filter((l) => l.type === "on_request" && lawAppliesOn(l, e.as_of)).length,
  };
}

const dateText = (iso: string, lang: string) => {
  try {
    return new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
  } catch { return iso; }
};

// ---- CSV ----
const csvCell = (v: string | number | null) => {
  if (v === null) return "";
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const PAY_LAWS_CSV_HEADER = ["edition", "as_of", "jurisdiction", "country", "region", "law", "requirement_type", "status", "in_force_from", "date_note", "requires", "source_urls", "read_on", "page_url", "licence"];

export function payLawsCsv(e: PayLawsEdition, site = "https://resumebooster.work"): string {
  const url = `${site}${PAY_STUDY_PATH}#${payLawsAnchor(e)}`;
  return [
    PAY_LAWS_CSV_HEADER.join(","),
    ...payLawRows(e).map((l) => [
      e.edition, e.as_of, l.jurisdiction, l.country, l.region, l.law, l.type, l.status, l.in_force_from, l.date_note, l.requires,
      l.sources.map((s) => s.url).join(" "), [...new Set(l.sources.map((s) => s.read))].join(" "), url, PAY_LAWS_LICENCE,
    ].map(csvCell).join(",")),
  ].join("\n") + "\n";
}

export const PAY_PLACE_CSV_HEADER = ["edition", "measured_at", "dimension", "key", "postings", "pay_stated_postings", "pay_stated_pct", "posting_law_in_force", "source_url", "licence"];

export function payPlaceCsv(r: PayPlaceReading, laws: PayLawsEdition, site = "https://resumebooster.work"): string {
  const at = new Date(r.computed_at).toISOString().replace(/\.\d{3}Z$/, "Z");
  const url = `${site}${PAY_STUDY_PATH}#${payPlaceAnchor(r)}`;
  const on = day(r.computed_at);
  return [
    PAY_PLACE_CSV_HEADER.join(","),
    ...r.countries.map((c) => [r.edition, at, "country", c.country, c.total, c.pay_n, c.pay_pct, null, url, PAY_STUDY_LICENCE].map(csvCell).join(",")),
    ...r.regions.map((g) => [r.edition, at, "region", g.region_code, g.total, g.pay_n, g.pay_pct, lawStateOf(g.region_code, laws, on), url, PAY_STUDY_LICENCE].map(csvCell).join(",")),
  ].join("\n") + "\n";
}

/**
 * "yes": a posting-pay row of the laws table applied on the day. "no": the
 * place is a US state or Canadian province the table covers with no such rule
 * in force. "not_assessed": a place the table lists as unread (review M3).
 */
export function lawStateOf(code: string, laws: PayLawsEdition, on: string): "yes" | "no" | "not_assessed" {
  // Only the US states, DC and the Canadian provinces are in the table's scope (review 2, L2).
  if (!IN_SCOPE.test(code) || laws.not_listed.some((x) => x.region === code)) return "not_assessed";
  const rows = laws.laws.filter((l) => l.region === code && l.type === "posting");
  if (rows.some((l) => lawAppliesOn(l, on))) return "yes";
  // An in-force row with no confirmed start, measured before its page was read: unknown, not "no" (review 2, M1).
  if (rows.some((l) => l.status === "in_force" && l.in_force_from === null)) return "not_assessed";
  return "no";
}
const IN_SCOPE = /^(US-(?!PR$)[A-Z]{2}|CA-(AB|BC|MB|NB|NL|NS|ON|PE|QC|SK))$/;

// ---- The place charts (only when a reading is stored) ----
export interface PlaceSplit { measuredDay: string; withLaw: StudyRow[]; without: StudyRow[]; us: StudyRow | null; pooledWith: number | null; pooledWithout: number | null }

/** US states split by whether a posting-pay rule applied on the measured day; shares are the reading's own. */
export function payPlaceSplit(r: PayPlaceReading, laws: PayLawsEdition): PlaceSplit {
  const on = day(r.computed_at);
  const toRow = (g: PayPlaceReading["regions"][number]): StudyRow => ({ key: g.region_code, label: regionName(g.region_code), total: g.total, payPct: g.pay_pct, payN: g.pay_n, modePct: null, modeN: null });
  const us = r.regions.filter((g) => g.region_code.startsWith("US-") && isNum(g.total) && isNum(g.pay_pct) && g.total >= r.min_postings);
  const sort = (a: StudyRow, b: StudyRow) => b.payPct - a.payPct || b.total - a.total;
  // A state the table could not read (not_listed) is in neither group.
  const withLaw = us.filter((g) => lawStateOf(g.region_code, laws, on) === "yes").map(toRow).sort(sort);
  const without = us.filter((g) => lawStateOf(g.region_code, laws, on) === "no").map(toRow).sort(sort);
  const pool = (rows: StudyRow[]) => {
    const t = rows.reduce((s, x) => s + x.total, 0), p = rows.reduce((s, x) => s + (x.payN ?? 0), 0);
    return t > 0 && rows.every((x) => x.payN !== null) ? Math.round((1000 * p) / t) / 10 : null;
  };
  const c = r.countries.find((x) => x.country === "US");
  return {
    measuredDay: on, withLaw, without,
    us: c ? { key: "US", label: "US", total: c.total, payPct: c.pay_pct, payN: c.pay_n, modePct: null, modeN: null } : null,
    pooledWith: pool(withLaw), pooledWithout: pool(without),
  };
}

export function payPlaceHtml(r: PayPlaceReading, laws: PayLawsEdition, S: StudyStrings, opts: { lang?: string } = {}): string {
  const lang = opts.lang ?? "en-US";
  const { fmt, pct, num } = studyFormat(lang);
  if (!validIso(r.computed_at)) return "";
  const sp = payPlaceSplit(r, laws);
  if (!sp.us || sp.withLaw.length < 1 || sp.without.length < 1) return "";
  const anchor = payPlaceAnchor(r);
  const measured = `${sp.measuredDay} ${new Date(r.computed_at).toISOString().slice(11, 16)} UTC`;
  const countries = r.countries.filter((c) => isNum(c.total) && isNum(c.pay_pct) && c.total >= r.min_postings)
    .map((c): StudyRow => ({ key: c.country, label: countryName(c.country, lang), total: c.total, payPct: c.pay_pct, payN: c.pay_n, modePct: null, modeN: null }))
    .sort((a, b) => b.total - a.total);
  // The state charts' reference is the all-US share; the country chart's is all postings (review L6).
  const cov = r.coverage;
  const fig = (id: string, rows: StudyRow[], title: string, ref: number, desc: string, refLabel: string) =>
    `<figure class="mt-6"><figcaption class="text-base font-semibold mb-2">${esc(title)}</figcaption>` +
    payStudyChartSvg(`${anchor}-${id}`, rows, ref, title, fill(desc, { pct: num(ref), measured, min: fmt(r.min_postings) }), { ...S, refLabel }, lang) +
    `</figure>`;
  const usFig = (id: string, rows: StudyRow[], title: string) => fig(id, rows, title, sp.us!.payPct, S.placeFigDesc, S.placeRefLabel);
  const group = (rows: StudyRow[], g: string) => rows.map((x) => `<tr><td class="py-1 pr-4">${esc(x.label)}</td><td class="py-1 pr-4">${esc(g)}</td><td class="py-1 pr-4 text-right tabular-nums">${esc(pct(x.payPct))}</td><td class="py-1 pr-4 text-right tabular-nums">${esc(fmt(x.total))}</td></tr>`).join("");
  const table = `<details class="mt-2"><summary class="text-sm cursor-pointer">${esc(S.tableSummary)}</summary><div class="overflow-x-auto" tabindex="0" role="region" aria-label="${esc(S.tableRegionLabel)}"><table class="w-full text-sm mt-2"><caption class="sr-only">${esc(fill(S.placeTableCaption, { measured }))}</caption><thead><tr>` +
    [S.placeColPlace, S.placeColGroup, S.colStatePay, S.colPostings].map((h, i) => `<th scope="col" class="py-1 pr-4 font-medium ${i > 1 ? "text-right" : "text-left"}">${esc(h)}</th>`).join("") +
    `</tr></thead><tbody>${group(sp.withLaw, S.placeGroupLaw)}${group(sp.without, S.placeGroupNoLaw)}${group(countries, S.placeGroupCountry)}</tbody></table></div></details>`;
  return `<div id="${esc(anchor)}" data-place="${esc(r.edition)}">
<h3 class="text-lg font-semibold mt-8 mb-2">${esc(S.placeHeading)}</h3>
<p class="text-sm text-muted-foreground mb-2">${esc(fill(S.placeIntro, { measured, min: fmt(r.min_postings), us: fmt(cov.us_total), withRegion: fmt(cov.us_with_region) }))}</p>
${sp.pooledWith !== null && sp.pooledWithout !== null ? `<p class="text-sm mb-2">${esc(fill(S.placeFinding, { min: fmt(r.min_postings), withPct: num(sp.pooledWith), withN: fmt(sp.withLaw.length), withoutPct: num(sp.pooledWithout), withoutN: fmt(sp.without.length) }))}</p>` : ""}
<p class="text-sm text-muted-foreground mb-2">${esc(S.placeCaveat)}</p>
${usFig("law", sp.withLaw, S.placeFigLaw)}
${usFig("nolaw", sp.without, S.placeFigNoLaw)}
${countries.length >= 2 && isNum(cov.pay_pct) ? fig("country", countries, S.placeFigCountry, cov.pay_pct, S.placeFigCountryDesc, S.placeRefAll) : ""}
${table}
<p class="text-sm mt-2"><a href="${esc(payPlaceCsvPath(r))}" download class="text-primary underline">${esc(S.placeDownload)}</a></p>
</div>`;
}

// ---- The laws section ----
/**
 * The laws table, as HTML: every row with its official page and the day it
 * was read. `place` is the newest stored place reading, if any; without one
 * the section says the split is not measured rather than drawing anything.
 */
export function payLawsHtml(e: PayLawsEdition, S: StudyStrings, opts: { site?: string; lang?: string; place?: PayPlaceReading | null; editions?: readonly PayLawsEdition[] } = {}): string {
  const rows = payLawRows(e);
  if (rows.length < 1 || !S.lawsHeading) return "";
  const site = opts.site ?? "https://resumebooster.work";
  const lang = opts.lang ?? "en-US";
  const { fmt } = studyFormat(lang);
  const anchor = payLawsAnchor(e);
  const n = payLawCounts(e);
  const asOf = dateText(e.as_of, lang);
  const typeLabel = (t: LawType) => S[t === "posting" ? "lawTypePosting" : t === "on_request" ? "lawTypeOnRequest" : "lawTypeBeforeInterview"];
  const when = (l: PayLawRow) => {
    const status = l.status === "enacted_not_in_force" ? S.lawStatusNotYet : l.status === "transposition_deadline" ? S.lawStatusDeadline : "";
    const date = l.in_force_from ? dateText(l.in_force_from, lang) : S.lawDateUnconfirmed;
    return `${status ? `<strong>${esc(status)}</strong><br>` : ""}${l.in_force_from || !status ? esc(date) : ""}${l.date_note ? `<br><span class="text-xs text-muted-foreground" lang="en">${esc(l.date_note)}</span>` : ""}`;
  };
  const body = rows.map((l) => `<tr class="align-top border-t border-border">` +
    `<th scope="row" class="py-2 pr-3 text-left font-medium">${esc(l.jurisdiction)}<br><span class="text-xs text-muted-foreground font-normal" lang="en">${esc(l.law)}</span></th>` +
    `<td class="py-2 pr-3">${esc(typeLabel(l.type))}</td>` +
    `<td class="py-2 pr-3" lang="en">${esc(l.requires)}</td>` +
    `<td class="py-2 pr-3">${when(l)}</td>` +
    `<td class="py-2">${l.sources.map((s) => `<a href="${esc(s.url)}" class="text-primary underline" lang="en">${esc(s.title)}</a> <span class="text-xs text-muted-foreground">(${esc(fill(S.lawRead, { date: dateText(s.read, lang) }))})</span>`).join("<br>")}</td></tr>`).join("");
  const notListed = e.not_listed.map((x) => x.jurisdiction).join(", ");
  // A place reading is judged against the laws edition it names, and printed only beside that edition.
  const placeR = opts.place === undefined ? payPlaceFor(e) : opts.place;
  const place = placeR && placeR.laws_edition === e.edition ? payPlaceHtml(placeR, e, S, { lang }) : "";
  return `<section id="${esc(anchor)}" class="py-12 border-t border-border" data-laws="${esc(e.edition)}">
<div class="container max-w-5xl">
<h2 class="text-2xl font-bold mb-2">${esc(S.lawsHeading)}</h2>
<p class="text-sm text-muted-foreground mb-2">${esc(fill(S.lawsIntro, { asOf, rows: fmt(rows.length) }))}</p>
<p class="text-sm mb-2">${esc(fill(S.lawsSummary, { asOf, n: fmt(n.postingInForce), us: fmt(n.postingUs), ca: fmt(n.postingCa), notYet: fmt(n.notYet), onRequest: fmt(n.onRequest) }))}</p>
<p class="text-sm rounded-lg border border-border p-3 my-3"><strong>${esc(S.lawsNotAdviceLead)}</strong> ${esc(S.lawsNotAdvice)}</p>
<p class="text-xs text-muted-foreground mb-2">${esc(S.lawsLanguageNote)}</p>
<div class="overflow-x-auto" tabindex="0" role="region" aria-label="${esc(S.tableRegionLabel)}"><table class="w-full text-sm mt-2" style="min-width:720px">
<caption class="text-left text-sm text-muted-foreground mb-2">${esc(fill(S.lawsCaption, { asOf }))}</caption>
<thead><tr>${[S.lawColPlace, S.lawColType, S.lawColRequires, S.lawColInForce, S.lawColSource].map((h) => `<th scope="col" class="py-1 pr-3 text-left font-medium">${esc(h)}</th>`).join("")}</tr></thead>
<tbody>${body}</tbody></table></div>
${notListed ? `<p class="text-xs text-muted-foreground mt-2">${esc(fill(S.lawsNotListed, { list: notListed }))}</p>` : ""}
<h3 class="text-lg font-semibold mt-6 mb-2">${esc(S.lawsMethodHeading)}</h3>
<ul class="list-disc pl-5 text-sm space-y-1">
<li>${esc(S.lm1)}</li><li>${esc(S.lm2)}</li><li>${esc(S.lm3)}</li>
</ul>
<h3 class="text-lg font-semibold mt-6 mb-2">${esc(S.lawsLimitsHeading)}</h3>
<ul class="list-disc pl-5 text-sm space-y-1">
<li>${esc(S.ll1)}</li><li>${esc(S.ll2)}</li>${place ? "" : `<li>${esc(S.ll3)}</li>`}<li>${esc(S.ll4)}</li>
</ul>
${place}
<h3 class="text-lg font-semibold mt-6 mb-2">${esc(S.datasetHeading)}</h3>
<p class="text-sm mb-2"><a href="${esc(payLawsCsvPath(e))}" download class="text-primary underline font-semibold">${esc(S.lawsDownload)}</a> <span class="text-muted-foreground">(CSV, ${esc(fill(S.rows, { n: fmt(rows.length) }))})</span></p>
<p class="text-sm text-muted-foreground mb-2">${esc(S.lawsDatasetNote)}</p>
<h3 class="text-lg font-semibold mt-6 mb-2">${esc(S.citeHeading)}</h3>
<p class="text-sm" data-cite="laws-${esc(e.edition)}">${esc(fill(S.lawsCite, { asOf: e.as_of, url: `${site}${PAY_STUDY_PATH}#${anchor}` }))}</p>${payLawsEditionsHtml(e, S, { site, lang, editions: opts.editions })}
</div>
</section>`;
}

// ---- Earlier tables (round 25) ----
/** A row's status as the change list compares it: its type, status and start date. */
const lawKey = (l: PayLawRow) => `${l.type}|${l.status}|${l.in_force_from ?? ""}`;

/** Rows added, gone, and changed (type, status or start date) since `prev`, by jurisdiction name. */
export function payLawsChanges(prev: PayLawsEdition, e: PayLawsEdition): { added: string[]; removed: string[]; changed: string[] } {
  const before = new Map(prev.laws.map((l) => [l.id, l]));
  const now = new Map(e.laws.map((l) => [l.id, l]));
  const name = (l: PayLawRow) => l.jurisdiction;
  return {
    added: payLawRows(e).filter((l) => !before.has(l.id)).map(name),
    removed: payLawRows(prev).filter((l) => !now.has(l.id)).map(name),
    changed: payLawRows(e).filter((l) => before.has(l.id) && lawKey(before.get(l.id)!) !== lawKey(l)).map(name),
  };
}

/** The earlier-tables block under table `e` ("" when it has none). A list of rows is always comparable: nothing is a share. */
export function payLawsEditionsHtml(e: PayLawsEdition, S: StudyStrings, opts: { site?: string; lang?: string; editions?: readonly PayLawsEdition[] } = {}): string {
  const older = olderEditions(e, opts.editions ?? PAY_LAWS_EDITIONS);
  if (!older.length) return "";
  const site = opts.site ?? "https://resumebooster.work";
  const lang = opts.lang ?? "en-US";
  const { fmt } = studyFormat(lang);
  const prev = older[0];
  const prevAsOf = dateText(prev.as_of, lang);
  const c = payLawsChanges(prev, e);
  const lines = [
    ...(c.added.length ? [fill(S.lawsChangeAdded, { list: c.added.join(", ") })] : []),
    ...(c.removed.length ? [fill(S.lawsChangeRemoved, { list: c.removed.join(", ") })] : []),
    ...(c.changed.length ? [fill(S.lawsChangeStatus, { list: c.changed.join(", ") })] : []),
  ];
  const stubs = older.map((x) => ({
    anchor: payLawsAnchor(x), edition: x.edition, citeKey: `laws-${x.edition}`, csvPath: payLawsCsvPath(x), csvLabel: S.editionCsv,
    extras: (() => { const r = payPlaceFor(x); return r ? [{ anchor: payPlaceAnchor(r), csvPath: payPlaceCsvPath(r), label: S.placeDownload }] : []; })(),
    headline: fill(S.lawsEditionHeadline, { asOf: dateText(x.as_of, lang), n: fmt(x.laws.length), inForce: fmt(payLawCounts(x).postingInForce) }),
    cite: fill(S.lawsCite, { asOf: x.as_of, url: `${site}${PAY_STUDY_PATH}#${payLawsAnchor(x)}` }),
  }));
  return editionsBlockHtml({
    key: `laws-${e.edition}`, heading: S.lawsEditionsHeading, intro: S.editionsIntro, stubs,
    changes: { kind: "compared", heading: fill(S.lawsChangesHeading, { prev: prevAsOf }), lines: lines.length ? lines : [S.lawsChangeNone], note: S.lawsChangesNote },
  });
}

/** The laws table as its own schema.org Dataset (fixed to its as-of day). */
export function payLawsDatasetLd(e: PayLawsEdition, site: string, orgId: string) {
  return {
    "@context": "https://schema.org",
    "@type": "Dataset",
    "@id": `${site}${PAY_STUDY_PATH}#${payLawsAnchor(e)}`,
    name: `Resume Booster pay-transparency laws table, as of ${e.as_of}`,
    description: "Jurisdictions whose law asks employers to state pay in job postings (or on request, or before the interview), each summarised in plain words from an official government page with the date it was read. Not legal advice.",
    url: `${site}${PAY_STUDY_PATH}#${payLawsAnchor(e)}`,
    isAccessibleForFree: true,
    creator: { "@id": orgId },
    ...(PAY_LAWS_LICENCE ? { license: PAY_LAWS_LICENCE } : {}),
    dateCreated: e.read_on,
    temporalCoverage: e.as_of,
    variableMeasured: ["jurisdiction", "requirement type", "status", "date in force or deadline", "official source"],
    distribution: [{ "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: `${site}${payLawsCsvPath(e)}` }],
  };
}
