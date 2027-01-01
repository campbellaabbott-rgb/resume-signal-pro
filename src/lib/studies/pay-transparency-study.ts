// THE PAY TRANSPARENCY STUDY, ONE DATED EDITION AT A TIME (get found, round 21).
//
// The live tables on /pay-transparency move every hour; a journalist cannot
// cite a number that is gone tomorrow. An edition is a STORED READING: the
// verbatim answer of get_transparency_cache, captured once into
// src/data/studies/pay-transparency-<edition>.json and never recomputed. Every
// figure this module prints comes from that file: nothing is typed here, and a
// finding (the highest field, the range across systems) is picked from the
// rows by code, so the words cannot drift from the numbers.
//
// One builder for both places the section appears: the bake prints
// payStudyHtml(...) with the English strings, and the React page prints the
// same function with the reader's strings, so the crawler and the person get
// the same section. Charts are inline SVG with a table view beside each, so a
// reader without JS, a crawler and a screen reader all get every value.
//
// Pure: no DOM, no network, no import.meta.
import { PAY_TRANSPARENCY_FILES } from "@/data/studies/editions";
import { foldToBoardCategories } from "@/lib/board-category-labels";
import { publicSourceLabel } from "@/lib/public-source-label";
import { editionsBlockHtml, fieldMoves, olderEditions, pointsDelta, sameBasis, signedFormat, type EditionChanges } from "@/lib/studies/study-editions";

export interface PayStudyEdition {
  edition: string;
  source: string;
  captured_at: string;
  reading: {
    computed_at: string;
    stale_parts?: unknown[];
    pay: { overall: { total: number; pay_pct: number }; categories: Array<{ category: string; total: number; pay_pct: number }> };
    coverage: {
      overall: { total: number; pay_n: number; pay_pct: number; mode_n: number; mode_pct: number };
      by_source: Array<{ source: string; total: number; pay_n: number; pay_pct: number; mode_n: number; mode_pct: number }>;
    };
  };
}

/**
 * The editions, newest first. A new month is a new JSON file stored by
 * scripts/data-study-capture.mjs, which regenerates the registry this reads
 * (src/data/studies/editions.ts, round 25): no edition is typed here.
 */
export const PAY_STUDY_EDITIONS: readonly PayStudyEdition[] = PAY_TRANSPARENCY_FILES as readonly PayStudyEdition[];
export const PAY_STUDY_LATEST: PayStudyEdition = PAY_STUDY_EDITIONS[0];

/** The page the study lives on, and the CSV's path under public/. */
export const PAY_STUDY_PATH = "/pay-transparency";
export const payStudyAnchor = (e: PayStudyEdition) => `study-${e.edition}`;
export const payStudyCsvPath = (e: PayStudyEdition) => `/data/pay-transparency-${e.edition}.csv`;

/**
 * The licence the data pages' figures carry (owner decision SEO-F24,
 * 2026-11-18: CC BY 4.0, the bake's DATA_LICENSE, which covers "the aggregate
 * figures the five data pages publish"). The CSV is those figures as a file.
 */
export const PAY_STUDY_LICENCE = "https://creativecommons.org/licenses/by/4.0/";
// (Held equal to scripts/prerender-seo.mjs's DATA_LICENSE by the round-21 test.)

/** Systems below this many postings are in the CSV and the table, not the chart. */
export const PAY_STUDY_CHART_MIN = 1000;
/** A finding names only systems with at least this many postings. */
export const PAY_STUDY_FINDING_MIN = 5000;

export interface StudyRow { key: string; label: string; total: number; payPct: number; payN: number | null; modePct: number | null; modeN: number | null }

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** "2026-12-31 00:37 UTC", the way the bake prints a measurement time. */
export function payStudyMeasured(e: PayStudyEdition): string {
  const d = new Date(e.reading.computed_at);
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)} UTC`;
}
export const payStudyMeasuredDay = (e: PayStudyEdition) => new Date(e.reading.computed_at).toISOString().slice(0, 10);

/** "December 2026" in the reader's language (UTC, the edition's own month). */
export function payStudyEditionName(e: PayStudyEdition, lang = "en-US"): string {
  const [y, m] = e.edition.split("-").map(Number);
  return new Intl.DateTimeFormat(lang, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 15)));
}

export function payStudyOverall(e: PayStudyEdition): StudyRow {
  const o = e.reading.coverage.overall;
  return { key: "all", label: "All postings", total: o.total, payPct: o.pay_pct, payN: isNum(o.pay_n) ? o.pay_n : null, modePct: isNum(o.mode_pct) ? o.mode_pct : null, modeN: isNum(o.mode_n) ? o.mode_n : null };
}

/** Fields by stated-pay share, highest first, Other last (the board's names). */
export function payStudyFields(e: PayStudyEdition): StudyRow[] {
  const rows = foldToBoardCategories(e.reading.pay.categories)
    .filter((c) => isNum(c.total) && isNum(c.pay_pct))
    .map((c) => ({ key: c.category, label: c.label, total: c.total, payPct: c.pay_pct, payN: null, modePct: null, modeN: null }));
  const named = rows.filter((r) => r.key !== "other").sort((a, b) => b.payPct - a.payPct || b.total - a.total);
  return [...named, ...rows.filter((r) => r.key === "other")];
}

/** Hiring systems by stated-pay share, highest first. */
export function payStudySystems(e: PayStudyEdition): StudyRow[] {
  return e.reading.coverage.by_source
    .filter((r) => typeof r.source === "string" && isNum(r.total) && isNum(r.pay_pct))
    .map((r) => ({
      key: r.source, label: publicSourceLabel(r.source) ?? r.source, total: r.total, payPct: r.pay_pct,
      payN: isNum(r.pay_n) ? r.pay_n : null, modePct: isNum(r.mode_pct) ? r.mode_pct : null, modeN: isNum(r.mode_n) ? r.mode_n : null,
    }))
    .sort((a, b) => b.payPct - a.payPct || b.total - a.total);
}

// ---- CSV ----
const csvCell = (v: string | number | null) => {
  if (v === null) return "";
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const PAY_STUDY_CSV_HEADER = ["edition", "measured_at", "dimension", "key", "label", "postings", "pay_stated_postings", "pay_stated_pct", "mode_stated_postings", "mode_stated_pct", "source_url", "licence"];

/** The edition as CSV: one line for the whole board, one per field, one per hiring system. Blank = not in the reading. */
export function payStudyCsv(e: PayStudyEdition, site = "https://resumebooster.work"): string {
  const at = new Date(e.reading.computed_at).toISOString().replace(/\.\d{3}Z$/, "Z");
  const url = `${site}${PAY_STUDY_PATH}#${payStudyAnchor(e)}`;
  const line = (dim: string, r: StudyRow) => [e.edition, at, dim, r.key, r.label, r.total, r.payN, r.payPct, r.modeN, r.modePct, url, PAY_STUDY_LICENCE].map(csvCell).join(",");
  return [
    PAY_STUDY_CSV_HEADER.join(","),
    line("all", payStudyOverall(e)),
    ...payStudyFields(e).map((r) => line("field", r)),
    ...payStudySystems(e).map((r) => line("hiring_system", r)),
  ].join("\n") + "\n";
}

// ---- Strings (the data-study shard; the bake passes the English file) ----
export type StudyStrings = Record<string, string>;
const fill = (s: string | undefined, vars: Record<string, string | number>) =>
  String(s ?? "").replace(/\{\{(\w+)\}\}/g, (_, k) => String(vars[k] ?? ""));

const esc = (s: unknown) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/**
 * Numbers in the reader's convention (review M1: "794,783" reads as a decimal
 * in German and French). The bake passes en-US. `fmt` a count, `pct` a share
 * with its sign ("32.9%", "32,9 %"), `num` a share's number alone, for the
 * sentences whose translation places the % itself.
 */
export function studyFormat(lang = "en-US") {
  const safe = (() => { try { return new Intl.NumberFormat(lang).resolvedOptions().locale; } catch { return "en-US"; } })();
  const count = new Intl.NumberFormat(safe);
  const share = new Intl.NumberFormat(safe, { style: "percent", maximumFractionDigits: 1 });
  const one = new Intl.NumberFormat(safe, { maximumFractionDigits: 1 });
  return { fmt: (n: number) => count.format(n), pct: (n: number) => share.format(n / 100), num: (n: number) => one.format(n), signed: signedFormat(safe) };
}

// ---- The chart: horizontal bars on a fixed scale from 0 (0-100% unless a study names a lower end) ----
// Single series (one hue, the reference palette's blue, validated light and
// dark), 16px bars with a 4px rounded data-end and a square baseline, the
// value at the tip, a dashed reference line at the all-postings share, and a
// recessive 25% grid. Each row carries a <title> (the hover tooltip, no JS)
// over a full-row hit target. The axis never starts above zero: a share chart
// that did would make 22% look like nothing.
const W = 680, LABEL_W = 210, PLOT_W = 400, ROW = 26, BAR = 16, TOP = 28, BOTTOM = 26;

/** The axis ends a study chart may use (round 24): always from zero, four even steps to the end. */
export const STUDY_AXIS_MAXES = [20, 40, 100] as const;
/** The smallest allowed axis end that holds every bar (a share chart never starts above zero). */
export const studyAxisMax = (pcts: number[]) => STUDY_AXIS_MAXES.find((m) => pcts.every((p) => p <= m)) ?? 100;

export function payStudyChartSvg(id: string, rows: StudyRow[], overallPct: number | null, title: string, desc: string, S: StudyStrings, lang = "en-US", axisMax: number = 100): string {
  const { fmt, pct, num } = studyFormat(lang);
  const h = TOP + rows.length * ROW + BOTTOM;
  const top = (STUDY_AXIS_MAXES as readonly number[]).includes(axisMax) ? axisMax : 100;
  const x = (p: number) => LABEL_W + (Math.max(0, Math.min(top, p)) / top) * PLOT_W;
  const grid = [0, 1, 2, 3, 4].map((q) => (q * top) / 4).map((g) =>
    `<line x1="${x(g)}" x2="${x(g)}" y1="${TOP - 6}" y2="${h - BOTTOM}" stroke="currentColor" stroke-opacity="${g === 0 ? 0.45 : 0.12}" stroke-width="1"/>` +
    `<text x="${x(g)}" y="${h - BOTTOM + 16}" text-anchor="middle" font-size="11" fill="currentColor" fill-opacity="0.7">${esc(pct(g))}</text>`).join("");
  const bars = rows.map((r, i) => {
    const y = TOP + i * ROW + (ROW - BAR) / 2;
    const x0 = x(0), x1 = x(r.payPct), w = Math.max(0, x1 - x0), rad = Math.min(4, w);
    const path = w > 0
      ? `<path class="rb-study-bar" d="M${x0},${y}H${x1 - rad}Q${x1},${y} ${x1},${y + rad}V${y + BAR - rad}Q${x1},${y + BAR} ${x1 - rad},${y + BAR}H${x0}Z"/>`
      : "";
    const tip = fill(S.barTitle, { label: r.label, pct: num(r.payPct), n: fmt(r.total), k: r.payN === null ? "" : fmt(r.payN) });
    return `<g><title>${esc(tip)}</title><rect x="0" y="${TOP + i * ROW}" width="${W}" height="${ROW}" fill="transparent"/>` +
      `<text x="${LABEL_W - 10}" y="${y + BAR / 2 + 4}" text-anchor="end" font-size="12" fill="currentColor">${esc(r.label)}</text>${path}</g>`;
  }).join("");
  // Values last, over the reference line, each with a halo in the page's own
  // background so the dashed line never runs through a number.
  const values = rows.map((r, i) => {
    const y = TOP + i * ROW + (ROW - BAR) / 2;
    return `<text x="${x(r.payPct) + 6}" y="${y + BAR / 2 + 4}" font-size="12" fill="currentColor" stroke="#ffffff" stroke-width="4" stroke-linejoin="round" paint-order="stroke" style="stroke:hsl(var(--background,0 0% 100%))">${esc(pct(r.payPct))}</text>`;
  }).join("");
  // A part-to-whole chart (round 23's date classes) has no reference share: null draws no line.
  const rx = overallPct === null ? 0 : x(overallPct);
  const ref = overallPct === null ? "" : `<line x1="${rx}" x2="${rx}" y1="${TOP - 6}" y2="${h - BOTTOM}" stroke="currentColor" stroke-opacity="0.7" stroke-width="1.5" stroke-dasharray="6 4"/>` +
    `<text x="${rx}" y="${TOP - 10}" text-anchor="middle" font-size="11" fill="currentColor" fill-opacity="0.8">${esc(fill(S.refLabel, { pct: num(overallPct) }))}</text>`;
  // On a narrow screen the chart scrolls sideways instead of shrinking its
  // 12px labels to 6px (review L6); the table under it carries every value.
  return `<div class="overflow-x-auto"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${h}" width="100%" role="img" aria-labelledby="${id}-t ${id}-d" style="min-width:520px;max-width:${W}px;height:auto">` +
    `<title id="${id}-t">${esc(title)}</title><desc id="${id}-d">${esc(desc)}</desc>` +
    `<style>.rb-study-bar{fill:#257de0}@media (prefers-color-scheme:dark){.rb-study-bar{fill:#338ced}}[data-theme=light] .rb-study-bar{fill:#257de0}[data-theme=dark] .rb-study-bar{fill:#338ced}</style>` +
    `${grid}${bars}${ref}${values}</svg></div>`;
}

function valuesTable(rows: StudyRow[], firstCol: string, S: StudyStrings, withMode: boolean, lang: string): string {
  const { fmt, pct } = studyFormat(lang);
  const head = [firstCol, S.colStatePay, S.colPostings, ...(withMode ? [S.colStateMode] : [])];
  const body = rows.map((r) => `<tr><td class="py-1 pr-4">${esc(r.label)}</td><td class="py-1 pr-4 text-right tabular-nums">${esc(pct(r.payPct))}</td><td class="py-1 pr-4 text-right tabular-nums">${esc(fmt(r.total))}</td>${withMode ? `<td class="py-1 text-right tabular-nums">${r.modePct === null ? "—" : esc(pct(r.modePct))}</td>` : ""}</tr>`).join("");
  return `<details class="mt-2"><summary class="text-sm cursor-pointer">${esc(S.tableSummary)}</summary><div class="overflow-x-auto" tabindex="0" role="region" aria-label="${esc(S.tableRegionLabel)}"><table class="w-full text-sm mt-2"><thead><tr>${head.map((h, i) => `<th scope="col" class="py-1 pr-4 font-medium ${i ? "text-right" : "text-left"}">${esc(h)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div></details>`;
}

/**
 * The study section, as HTML. `S` is the data-study shard's "dataStudy"
 * object; `lang` names the edition's month. Returns "" when the edition lacks
 * the figures the section is made of (it prints nothing rather than a gap).
 */
export function payStudyHtml(e: PayStudyEdition, S: StudyStrings, opts: { site?: string; lang?: string; editions?: readonly PayStudyEdition[] } = {}): string {
  const site = opts.site ?? "https://resumebooster.work";
  const all = payStudyOverall(e);
  const fields = payStudyFields(e);
  const systems = payStudySystems(e);
  if (!isNum(all.total) || !isNum(all.payPct) || fields.length < 2 || systems.length < 2) return "";
  const lang = opts.lang ?? "en-US";
  const { fmt, pct, num } = studyFormat(lang);
  const edName = payStudyEditionName(e, lang);
  const measured = payStudyMeasured(e);
  const anchor = payStudyAnchor(e);
  const pageUrl = `${site}${PAY_STUDY_PATH}#${anchor}`;
  const csv = payStudyCsvPath(e);

  // A field is named in a finding only above the same floor as a system (review L2).
  const named = fields.filter((r) => r.key !== "other" && r.total >= PAY_STUDY_FINDING_MIN);
  const fHi = named[0], fLo = named[named.length - 1];
  const big = systems.filter((r) => r.total >= PAY_STUDY_FINDING_MIN);
  const sHi = big[0], sLo = big[big.length - 1];
  const charted = systems.filter((r) => r.total >= PAY_STUDY_CHART_MIN);
  const left = systems.length - charted.length;
  const other = fields.find((r) => r.key === "other");

  const p = (k: string, v: Record<string, string | number> = {}, cls = "text-sm text-muted-foreground mb-2") => `<p class="${cls}">${esc(fill(S[k], v))}</p>`;
  const li = (k: string, v: Record<string, string | number> = {}) => `<li>${esc(fill(S[k], v))}</li>`;

  const fig1 = payStudyChartSvg(`${anchor}-field`, fields, all.payPct, S.fig1Title, fill(S.fig1Desc, { pct: num(all.payPct), measured }), S, lang);
  const fig2 = payStudyChartSvg(`${anchor}-system`, charted, all.payPct, S.fig2Title, fill(S.fig2Desc, { pct: num(all.payPct), measured, min: fmt(PAY_STUDY_CHART_MIN) }), S, lang);

  return `<section id="${esc(anchor)}" class="py-12 border-t border-border" data-study="${esc(e.edition)}">
<div class="container max-w-4xl">
<h2 class="text-2xl font-bold mb-2">${esc(fill(S.heading, { edition: edName }))}</h2>
${p("intro", { measured, total: fmt(all.total) })}
<div class="grid sm:grid-cols-2 gap-4 my-4">
<p class="rounded-xl border border-border p-4"><strong class="block text-3xl">${esc(pct(all.payPct))}</strong><span class="text-sm">${esc(fill(all.payN !== null ? S.statPay : S.statPayNoCount, { total: fmt(all.total), n: all.payN !== null ? fmt(all.payN) : "" }))}</span></p>
${all.modePct !== null && all.modeN !== null ? `<p class="rounded-xl border border-border p-4"><strong class="block text-3xl">${esc(pct(all.modePct))}</strong><span class="text-sm">${esc(fill(S.statMode, { total: fmt(all.total), n: fmt(all.modeN) }))}</span></p>` : ""}
</div>
<h3 class="text-lg font-semibold mt-6 mb-2">${esc(S.findingsHeading)}</h3>
<ul class="list-disc pl-5 text-sm space-y-1">
${fHi && fLo && fHi !== fLo ? li("findingField", { min: fmt(PAY_STUDY_FINDING_MIN), hiLabel: fHi.label, hiPct: num(fHi.payPct), hiN: fmt(fHi.total), loLabel: fLo.label, loPct: num(fLo.payPct), loN: fmt(fLo.total) }) : ""}
${sHi && sLo && sHi !== sLo ? li("findingSystem", { min: fmt(PAY_STUDY_FINDING_MIN), hiLabel: sHi.label, hiPct: num(sHi.payPct), hiN: fmt(sHi.total), loLabel: sLo.label, loPct: num(sLo.payPct), loN: fmt(sLo.total) }) : ""}
${li("findingSystemCaveat")}
</ul>
<figure class="mt-6">
<figcaption class="text-base font-semibold mb-2">${esc(S.fig1Title)}</figcaption>
${fig1}
${other ? p("otherNote", { n: fmt(other.total) }, "text-xs text-muted-foreground mt-1") : ""}
${valuesTable(fields, S.colField, S, false, lang)}
</figure>
<figure class="mt-6">
<figcaption class="text-base font-semibold mb-2">${esc(S.fig2Title)}</figcaption>
${fig2}
${left > 0 ? p(left === 1 ? "smallSystemsOne" : "smallSystemsMany", { count: left, min: fmt(PAY_STUDY_CHART_MIN) }, "text-xs text-muted-foreground mt-1") : ""}
${valuesTable(systems, S.colSystem, S, true, lang)}
</figure>
<h3 class="text-lg font-semibold mt-6 mb-2">${esc(S.methodHeading)}</h3>
<ul class="list-disc pl-5 text-sm space-y-1">
${li("m1")}${li("m2", { total: fmt(all.total), measured })}${li("m3")}${li("m4")}${li("m5")}
</ul>
<h3 class="text-lg font-semibold mt-6 mb-2">${esc(S.limitsHeading)}</h3>
<ul class="list-disc pl-5 text-sm space-y-1">
${li("l1")}${li("l2")}${li("l3")}${li("l4")}${li("l5")}
</ul>
<h3 class="text-lg font-semibold mt-6 mb-2">${esc(S.datasetHeading)}</h3>
<p class="text-sm mb-2"><a href="${esc(csv)}" download class="text-primary underline font-semibold">${esc(fill(S.download, { edition: edName }))}</a> <span class="text-muted-foreground">(CSV, ${esc(fill(S.rows, { n: fmt(1 + fields.length + systems.length) }))})</span></p>
<p class="text-sm text-muted-foreground mb-2">${esc(S.datasetNote)} <a href="${PAY_STUDY_LICENCE}" rel="license" class="text-primary underline">CC BY 4.0</a>.</p>
<h3 class="text-lg font-semibold mt-6 mb-2">${esc(S.citeHeading)}</h3>
<p class="text-sm" data-cite="${esc(e.edition)}">${esc(fill(S.cite, { edition: edName, measured: payStudyMeasuredDay(e), url: pageUrl }))}</p>${payStudyEditionsHtml(e, S, { site, lang, editions: opts.editions })}
</div>
</section>`;
}

// ---- Earlier editions (round 25) ----
/**
 * What an edition's figures are counted over. Two editions are compared only
 * when these are equal: the same source, and the same fields and hiring
 * systems making up the total (a system added or gone changes the
 * denominator, so a share's move would not be a change in employers).
 */
export function payStudyBasis(e: PayStudyEdition) {
  return {
    source: e.source,
    fields: e.reading.pay.categories.map((c) => c.category).sort(),
    systems: e.reading.coverage.by_source.map((r) => r.source).sort(),
  };
}

/** The earlier-editions block under edition `e` ("" when `e` has no earlier edition). */
export function payStudyEditionsHtml(e: PayStudyEdition, S: StudyStrings, opts: { site?: string; lang?: string; editions?: readonly PayStudyEdition[] } = {}): string {
  const older = olderEditions(e, opts.editions ?? PAY_STUDY_EDITIONS);
  if (!older.length) return "";
  const site = opts.site ?? "https://resumebooster.work";
  const lang = opts.lang ?? "en-US";
  const { fmt, pct, signed } = studyFormat(lang);
  const prev = older[0];
  const prevName = payStudyEditionName(prev, lang);
  let changes: EditionChanges;
  if (sameBasis(payStudyBasis(prev), payStudyBasis(e))) {
    const a = payStudyOverall(prev), b = payStudyOverall(e);
    const rows = (x: PayStudyEdition) => payStudyFields(x).filter((r) => r.key !== "other").map((r) => ({ key: r.key, label: r.label, pct: r.payPct, n: r.total }));
    const mv = fieldMoves(rows(prev), rows(e), PAY_STUDY_FINDING_MIN);
    const lines = [
      fill(S.payChangeShare, { from: pct(a.payPct), to: pct(b.payPct), delta: signed(pointsDelta(a.payPct, b.payPct)) }),
      fill(S.payChangeTotal, { from: fmt(a.total), to: fmt(b.total) }),
      ...(mv.up ? [fill(S.changeFieldUp, { min: fmt(PAY_STUDY_FINDING_MIN), label: mv.up.label, from: pct(mv.up.from), to: pct(mv.up.to), delta: signed(mv.up.delta) })] : []),
      ...(mv.down ? [fill(S.changeFieldDown, { min: fmt(PAY_STUDY_FINDING_MIN), label: mv.down.label, from: pct(mv.down.from), to: pct(mv.down.to), delta: signed(mv.down.delta) })] : []),
    ];
    changes = { kind: "compared", heading: fill(S.changesHeading, { prev: prevName }), lines, note: S.changesNote };
  } else {
    changes = { kind: "basis_changed", heading: fill(S.changesHeading, { prev: prevName }), text: fill(S.basisChanged, { prev: prevName }) };
  }
  const stubs = older.map((x) => {
    const o = payStudyOverall(x);
    const name = payStudyEditionName(x, lang);
    return {
      anchor: payStudyAnchor(x), edition: x.edition, citeKey: x.edition, csvPath: payStudyCsvPath(x), csvLabel: S.editionCsv,
      headline: fill(S.payEditionHeadline, { edition: name, measured: payStudyMeasuredDay(x), pct: pct(o.payPct), total: fmt(o.total) }),
      cite: fill(S.cite, { edition: name, measured: payStudyMeasuredDay(x), url: `${site}${PAY_STUDY_PATH}#${payStudyAnchor(x)}` }),
    };
  });
  return editionsBlockHtml({ key: `pay-${e.edition}`, heading: S.editionsHeading, intro: S.editionsIntro, stubs, changes });
}

/**
 * The edition as its own schema.org Dataset (the page's live Dataset keeps
 * its hourly date; this one is fixed). Every field is true of the file: the
 * download is free, CSV, and dated by the reading it was made from.
 */
export function payStudyDatasetLd(e: PayStudyEdition, site: string, orgId: string) {
  const day = payStudyMeasuredDay(e);
  return {
    "@context": "https://schema.org",
    "@type": "Dataset",
    "@id": `${site}${PAY_STUDY_PATH}#${payStudyAnchor(e)}`,
    name: `Resume Booster Pay Transparency Index, ${payStudyEditionName(e)} edition`,
    description: "The share of job postings that state pay, overall, by field and by hiring system, counted from employers' own posting text and applicant-tracking fields on one dated reading; nothing estimated or modelled.",
    url: `${site}${PAY_STUDY_PATH}#${payStudyAnchor(e)}`,
    isAccessibleForFree: true,
    creator: { "@id": orgId },
    license: PAY_STUDY_LICENCE,
    dateCreated: day,
    temporalCoverage: day,
    variableMeasured: ["postings", "postings that state pay", "share of postings that state pay", "postings that state a work mode", "share of postings that state a work mode"],
    distribution: [{ "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: `${site}${payStudyCsvPath(e)}` }],
  };
}
