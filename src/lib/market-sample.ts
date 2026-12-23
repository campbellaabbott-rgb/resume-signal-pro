/**
 * YOUR MARKET: WHAT THE LIVE POSTINGS FOR THIS RÉSUMÉ SAY, AS DATA (account, 2026-12-19).
 *
 * For the occupation and the place the matching résumé names (job-fit's
 * fit-terms, the same read Jobs for you starts from), ONE board list call of
 * at most MARKET_SAMPLE rows is the sample. From it, and only from what the
 * rows themselves state:
 *
 *  - how many live postings the board counts for that search (its own total,
 *    "at least" when it gives only a floor, else the sample's own size);
 *  - the employers with the most rows in the sample;
 *  - the pay range the rows STATE: only rows carrying a stated figure, in the
 *    currency most of them state, with how many stated one, read only from
 *    rows whose title states the résumé's level or no level (lib/title-level,
 *    from the years fit-terms reads; audit 2026-12-19). Fewer than
 *    PAY_MIN_STATED and nothing is printed but that count;
 *  - the work-mode split from rows that state a mode (never inferred from the
 *    `remote` boolean every row carries), skipped when the search itself was
 *    filtered to remote;
 *  - the TOP_TERMS requirement terms most often named across the sample, read
 *    by job-fit's fit-batch (the board's own deterministic scorer, no AI):
 *    each posting's matched and missing terms, so a term the résumé names is
 *    marked as such. fit-batch returns at most six matched and four missing
 *    terms per posting, so a count is a floor ("in at least N").
 *
 * Costs: one fit-terms call (pure CPU, unmetered), one counted list call, and
 * at most ceil(MARKET_SAMPLE / FIT_BATCH) fit-batch calls on the reader's
 * existing hourly fit allowance. A refused scorer leaves the terms out and
 * says why; it never blanks the rest. Nothing is written anywhere.
 */
import { supabase } from "@/integrations/supabase/client";
import { invokeJobBoard } from "@/lib/invoke-job-board";
import { readBoardBudgetRefusal } from "@/lib/board-budget";
import { rolesForIndustry } from "@/data/roles";
import { SCAN_INDUSTRY_TO_CATEGORY } from "@/lib/job-board-categories";
import { cardPlaceFrom, metroOf, THIN_POOL, type CardPlace, type Metro } from "@/lib/card-place";
import type { JobSearchParams } from "@/lib/job-search-params";
import { atLevel, resumeLevel, type TitleLevel } from "@/lib/title-level";
import { isNoiseTerm } from "@/lib/term-noise";

/** Rows in the one list call. */
export const MARKET_SAMPLE = 50;
/** job-fit's FIT_BATCH_MAX. */
export const FIT_BATCH = 20;
/** Fewer rows stating a figure (pay, mode) or readable postings (terms) than this, and the figure is not printed. */
export const MIN_STATED = 5;
/**
 * Fewer rows at the person's level stating pay than this, and no pay range
 * is printed (audit 2026-12-19: a range over five or six postings moved by
 * one posting from end to end).
 */
export const PAY_MIN_STATED = 8;
/** A term is listed only when at least this share of the readable postings name it (and at least MIN_TERM_POSTINGS). */
export const TERM_MIN_SHARE = 0.2;
export const MIN_TERM_POSTINGS = 3;
export const TOP_EMPLOYERS = 5;
export const TOP_TERMS = 8;

/** No server read the account tools make waits longer than this. */
export const READ_TIMEOUT_MS = 15_000;

export class ReadTimeout extends Error {
  constructor() { super("timeout"); this.name = "ReadTimeout"; }
}

/** The promise, or a ReadTimeout after `ms`. The late answer is dropped. */
export function withTimeout<T>(p: Promise<T>, ms = READ_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new ReadTimeout()), ms);
    p.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

/**
 * Why the sample could not be read, as the card says it: the board's reading
 * allowance (with its reset, never retried by itself), a read that took too
 * long, or no answer.
 */
export class MarketError extends Error {
  constructor(readonly kind: "budget" | "timeout" | "failed", readonly resetAt: string | null = null) {
    super(kind);
    this.name = "MarketError";
  }
}

export type WorkMode = "remote" | "hybrid" | "onsite";

/** The list row fields this module reads. */
export interface MarketRow {
  id: string;
  company: string;
  /** The posting's title, as the board lists it ("" when absent). */
  title?: string;
  workMode: WorkMode | null;
  salaryMinAnnual: number | null;
  salaryMaxAnnual: number | null;
  salaryCurrency: string | null;
}

export interface StatedPay {
  currency: string;
  /** Rows stating a figure in this currency. */
  stated: number;
  /** Lowest and highest stated figure. */
  low: number;
  high: number;
  /** The middle half of the stated midpoints. */
  midLow: number;
  midHigh: number;
}

export interface ModeSplit { stated: number; remote: number; hybrid: number; onsite: number }

export interface MarketTerm { term: string; postings: number; inResume: boolean }

export interface MarketTerms {
  /** Postings the scorer could read (a stored description). */
  read: number;
  /** Terms, most named first; empty when fewer than MIN_STATED postings could be read. */
  top: MarketTerm[];
}

export type MarketRetrieval =
  | { by: "resume"; role: string; place?: { kind: "near" | "remote"; label: string; widenedFrom?: string } }
  | { by: "industry"; readRole?: string };

export interface MarketSummary {
  retrieval: MarketRetrieval;
  search: JobSearchParams | null;
  /** When the sample was read (ISO). */
  at: string;
  sampled: number;
  /** The board's count for the search; atLeast when it is a floor. Null with no rows. */
  live: { n: number; atLeast: boolean } | null;
  employers: Array<{ company: string; n: number }>;
  /** Rows that stated any pay figure (all currencies). */
  payStated: number;
  pay: StatedPay | null;
  /**
   * The level pay was read at, and the stating rows left out because their
   * title states another level. Null level: the résumé's years are unknown,
   * nothing was filtered.
   */
  payLevel?: { level: TitleLevel | null; leftOut: number; min: number };
  /** Rows that stated a work mode. */
  modeStated: number;
  modes: ModeSplit | null;
  /** True when the search was itself filtered to remote, so no split is shown. */
  modeFiltered: boolean;
  terms: MarketTerms | null;
  /** Why terms are null: the fit allowance is spent, or the scorer did not answer. */
  termsUnavailable: "limit" | "failed" | null;
  /** The fit allowance's window when it was spent: when it comes back. */
  fitWindow?: "1h" | "24h" | null;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);

/** A raw board list row as this module reads it; null for a row with no id. */
export function marketRowOf(raw: Record<string, unknown>): MarketRow | null {
  const id = typeof raw.id === "string" ? raw.id : null;
  if (!id) return null;
  const wm = raw.workMode;
  const cur = typeof raw.salaryCurrency === "string" && /^[A-Z]{3}$/.test(raw.salaryCurrency) ? raw.salaryCurrency : null;
  return {
    id,
    company: typeof raw.company === "string" ? raw.company.trim() : "",
    title: typeof raw.title === "string" ? raw.title.trim() : "",
    workMode: wm === "remote" || wm === "hybrid" || wm === "onsite" ? wm : null,
    salaryMinAnnual: num(raw.salaryMinAnnual),
    salaryMaxAnnual: num(raw.salaryMaxAnnual),
    salaryCurrency: cur,
  };
}

/** Linear-interpolated quantile of sorted values. */
function quantile(sorted: number[], q: number): number {
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Employers with the most rows; ties by name. One-row employers count only when nobody has two. */
export function topEmployers(rows: MarketRow[], top = TOP_EMPLOYERS): Array<{ company: string; n: number }> {
  const by = new Map<string, { company: string; n: number }>();
  for (const r of rows) {
    if (!r.company) continue;
    const k = r.company.toLocaleLowerCase();
    const cur = by.get(k);
    if (cur) cur.n++;
    else by.set(k, { company: r.company, n: 1 });
  }
  return [...by.values()].sort((a, b) => b.n - a.n || a.company.localeCompare(b.company)).slice(0, top);
}

/** Rows stating any annual figure, grouped by currency, the most-stated currency first (ties by code). */
function payGroups(rows: MarketRow[]): { withPay: MarketRow[]; groups: Array<[string, MarketRow[]]> } {
  const withPay = rows.filter((r) => r.salaryCurrency && (r.salaryMinAnnual !== null || r.salaryMaxAnnual !== null));
  const byCur = new Map<string, MarketRow[]>();
  for (const r of withPay) byCur.set(r.salaryCurrency!, [...(byCur.get(r.salaryCurrency!) ?? []), r]);
  return { withPay, groups: [...byCur.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])) };
}

/** Each row's stated low, high and midpoint (a one-sided figure is both ends). */
function payEnds(rs: MarketRow[]): { lows: number[]; highs: number[]; mids: number[] } {
  const lows = rs.map((r) => Math.min(r.salaryMinAnnual ?? r.salaryMaxAnnual!, r.salaryMaxAnnual ?? r.salaryMinAnnual!));
  const highs = rs.map((r) => Math.max(r.salaryMinAnnual ?? r.salaryMaxAnnual!, r.salaryMaxAnnual ?? r.salaryMinAnnual!));
  const mids = rs.map((_, i) => (lows[i] + highs[i]) / 2).sort((a, b) => a - b);
  return { lows, highs, mids };
}

/** The pay the rows state, in the currency most of them state; null below MIN_STATED. */
export function statedPay(rows: MarketRow[], min = MIN_STATED): { stated: number; pay: StatedPay | null } {
  const { withPay, groups } = payGroups(rows);
  if (withPay.length === 0) return { stated: 0, pay: null };
  const [currency, rs] = groups[0];
  if (rs.length < min) return { stated: withPay.length, pay: null };
  const { lows, highs, mids } = payEnds(rs);
  return {
    stated: withPay.length,
    pay: {
      currency,
      stated: rs.length,
      low: Math.min(...lows),
      high: Math.max(...highs),
      midLow: Math.round(quantile(mids, 0.25)),
      midHigh: Math.round(quantile(mids, 0.75)),
    },
  };
}

/** statedPay plus the median stated midpoint, and how many stating rows another currency held. */
export function statedPayDetail(rows: MarketRow[], min = MIN_STATED): {
  stated: number;
  pay: (StatedPay & { median: number }) | null;
  /** Rows stating pay in a currency other than the majority's (left out of every figure). */
  otherCurrency: number;
} {
  const base = statedPay(rows, min);
  const { groups } = payGroups(rows);
  const otherCurrency = groups.slice(1).reduce((n, [, rs]) => n + rs.length, 0);
  if (!base.pay) return { stated: base.stated, pay: null, otherCurrency };
  const { mids } = payEnds(groups[0][1]);
  return { stated: base.stated, pay: { ...base.pay, median: Math.round(quantile(mids, 0.5)) }, otherCurrency };
}

/** The work-mode split of rows that state one; null below MIN_STATED. */
export function modeSplit(rows: MarketRow[], min = MIN_STATED): { stated: number; modes: ModeSplit | null } {
  const s: ModeSplit = { stated: 0, remote: 0, hybrid: 0, onsite: 0 };
  for (const r of rows) if (r.workMode) { s[r.workMode]++; s.stated++; }
  return { stated: s.stated, modes: s.stated >= min ? s : null };
}

/** fit-batch's per-posting term lists, as job-fit answers them. */
export interface FitTermsPayload {
  matched?: Record<string, string[]>;
  missing?: Record<string, string[]>;
}

/**
 * The terms most often named across the postings the scorer read. The
 * searched title itself ("data analyst" in every data-analyst posting) is
 * left out: it is how the rows were found, not something they ask for. So
 * are lib/term-noise's generic words ("education", "requirements"), and any
 * term fewer than TERM_MIN_SHARE of the readable postings name.
 */
export function topTerms(payloads: FitTermsPayload[], top = TOP_TERMS, min = MIN_STATED, searched = ""): MarketTerms {
  const role = searched.trim().toLowerCase();
  const postings = new Map<string, number>();
  const inResume = new Set<string>();
  const readIds = new Set<string>();
  for (const p of payloads) {
    const ids = new Set([...Object.keys(p.matched ?? {}), ...Object.keys(p.missing ?? {})]);
    for (const id of ids) {
      if (readIds.has(id)) continue;
      readIds.add(id);
      const m = (p.matched?.[id] ?? []).map((t) => t.toLowerCase());
      const x = (p.missing?.[id] ?? []).map((t) => t.toLowerCase());
      for (const t of m) inResume.add(t);
      for (const t of new Set([...m, ...x])) if (!isNoiseTerm(t, role)) postings.set(t, (postings.get(t) ?? 0) + 1);
    }
  }
  const read = readIds.size;
  if (read < min) return { read, top: [] };
  // A term a fifth of the postings name is a pattern; one named by two of
  // fifty is an accident of the sample.
  const floor = Math.max(MIN_TERM_POSTINGS, Math.ceil(read * TERM_MIN_SHARE));
  return {
    read,
    top: [...postings.entries()]
      .filter(([, n]) => n >= floor)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, top)
      .map(([term, n]) => ({ term, postings: n, inResume: inResume.has(term) })),
  };
}

/** The board's count for the search: its total, else its floor, else the sample. */
export function liveCount(res: unknown, sampled: number): { n: number; atLeast: boolean } | null {
  const r = (res ?? {}) as { total?: unknown; totalAtLeast?: unknown; hasMore?: unknown };
  if (typeof r.total === "number" && r.total > 0) return { n: r.total, atLeast: false };
  if (typeof r.totalAtLeast === "number" && r.totalAtLeast > 0) return { n: Math.max(r.totalAtLeast, sampled), atLeast: true };
  if (sampled === 0) return null;
  return { n: sampled, atLeast: r.hasMore === true };
}

/** Everything but the fetching: a pure function of the rows and the scorer's answers. */
export function summarizeMarket(input: {
  rows: MarketRow[];
  res: unknown;
  retrieval: MarketRetrieval;
  search: JobSearchParams | null;
  at: string;
  fit: FitTermsPayload[];
  fitUnavailable: "limit" | "failed" | null;
  fitWindow?: "1h" | "24h" | null;
  /** The résumé's years (fit-terms), for the level pay is read at. */
  years?: number | null;
}): MarketSummary {
  const { rows } = input;
  const level = resumeLevel(input.years);
  const role = input.search?.q ?? "";
  const lv = atLevel(rows, (r) => r.title ?? "", level, role);
  const pay = statedPay(lv.kept, PAY_MIN_STATED);
  const leftOutStating = rows.filter((r) => !lv.kept.includes(r) && r.salaryCurrency && (r.salaryMinAnnual !== null || r.salaryMaxAnnual !== null)).length;
  const modeFiltered = input.search?.workMode === "remote";
  const modes = modeSplit(rows);
  const terms = input.fitUnavailable && input.fit.length === 0 ? null : topTerms(input.fit, TOP_TERMS, MIN_STATED, input.search?.q ?? "");
  return {
    retrieval: input.retrieval,
    search: input.search,
    at: input.at,
    sampled: rows.length,
    live: liveCount(input.res, rows.length),
    employers: topEmployers(rows),
    payStated: pay.stated,
    pay: pay.pay,
    payLevel: { level, leftOut: leftOutStating, min: PAY_MIN_STATED },
    modeStated: modes.stated,
    modes: modeFiltered ? null : modes.modes,
    modeFiltered,
    terms,
    termsUnavailable: input.fitUnavailable,
    fitWindow: input.fitUnavailable === "limit" ? (input.fitWindow ?? "1h") : null,
  };
}

/** The occupation, place (its state, and its own city when it names one) and years fit-terms reads from the résumé. */
export async function readResumeRole(resumeText: string): Promise<{ role: string; place: CardPlace | null; metro?: Metro | null; years?: number | null }> {
  if (resumeText.trim().length < 100) return { role: "", place: null };
  try {
    const { data } = await withTimeout(supabase.functions.invoke("job-fit", { body: { action: "fit-terms", resumeText } }));
    const terms = ((data as { terms?: unknown[] } | null)?.terms ?? []).filter((x): x is string => typeof x === "string" && x.length > 0);
    const years = (data as { years?: unknown } | null)?.years;
    const place = cardPlaceFrom((data as { placeSearch?: unknown } | null)?.placeSearch);
    return {
      role: terms[0] ?? "",
      place,
      metro: metroOf((data as { place?: unknown } | null)?.place, place),
      years: typeof years === "number" && Number.isFinite(years) ? years : null,
    };
  } catch {
    return { role: "", place: null };
  }
}

async function refusalOf(error: unknown): Promise<{ status: number | null; window: "1h" | "24h" }> {
  const ctx = (error as { context?: { status?: unknown; clone?: () => { json?: () => Promise<unknown> }; json?: () => Promise<unknown> } } | null)?.context;
  const status = typeof ctx?.status === "number" ? ctx.status : null;
  let window: "1h" | "24h" = "1h";
  try {
    const r = typeof ctx?.clone === "function" ? ctx.clone() : ctx;
    const b = r && typeof r.json === "function" ? await r.json() as { window?: unknown } | null : null;
    if (b?.window === "24h") window = "24h";
  } catch { /* not JSON */ }
  return { status, window };
}

/**
 * The one counted board list call every account sample makes: at most
 * MARKET_SAMPLE rows for the search, kept to the rows found by title when the
 * search has a title, within READ_TIMEOUT_MS. Throws a MarketError when the
 * board does not answer, refuses (its allowance, with the reset; never asked
 * again by itself) or is too slow. `raw` is the kept rows as the board sent
 * them, for fields MarketRow does not carry.
 */
export async function listSample(search: JobSearchParams): Promise<{ data: unknown; rows: MarketRow[]; raw: Array<Record<string, unknown>> }> {
  let data: unknown;
  let error: unknown;
  try {
    ({ data, error } = await withTimeout(invokeJobBoard({ body: { action: "list", limit: MARKET_SAMPLE, ...search } })));
  } catch (e) {
    throw new MarketError(e instanceof ReadTimeout ? "timeout" : "failed");
  }
  if (error && !data) {
    const budget = await readBoardBudgetRefusal(error);
    throw budget ? new MarketError("budget", budget.resetAt) : new MarketError("failed");
  }
  let raw = ((data as { jobs?: Array<Record<string, unknown>> } | null)?.jobs ?? []);
  // A title search keeps the rows found by title, as Jobs for you does.
  if (search.q && raw.some((j) => j.matchScope !== "description")) raw = raw.filter((j) => j.matchScope !== "description");
  raw = raw.slice(0, MARKET_SAMPLE);
  const kept: Array<Record<string, unknown>> = [];
  const rows: MarketRow[] = [];
  for (const j of raw) {
    const r = marketRowOf(j);
    if (r) { rows.push(r); kept.push(j); }
  }
  return { data, rows, raw: kept };
}

/**
 * Read the sample and summarise it. Throws a MarketError only when the board
 * does not answer the list call, refuses it, or takes longer than
 * READ_TIMEOUT_MS (the card shows that state with its own Try again).
 */
export async function fetchMarket(resumeText: string, industry: string | null | undefined, now: () => Date = () => new Date()): Promise<MarketSummary> {
  const read = await readResumeRole(resumeText);
  const ind = industry ?? "";
  const topRole = ind ? rolesForIndustry(ind)[0]?.title : undefined;
  const category = ind ? SCAN_INDUSTRY_TO_CATEGORY[ind] : undefined;
  const q = read.role || topRole || "";
  let place: { kind: "near" | "remote"; label: string; filter: CardPlace["filter"]; wider: CardPlace["wider"] } | null = read.place;
  let widenedFrom: string | undefined;
  const retrievalNow = (): MarketRetrieval => read.role
    ? { by: "resume", role: read.role, ...(place ? { place: { kind: place.kind, label: place.label, ...(widenedFrom && place.kind === "near" ? { widenedFrom } : {}) } } : {}) }
    : { by: "industry" };
  const at = now().toISOString();
  if (!q && !category) {
    return summarizeMarket({ rows: [], res: null, retrieval: retrievalNow(), search: null, at, fit: [], fitUnavailable: null });
  }
  // THE SAME PLACE JOBS FOR YOU SEARCHES (lib/resume-matches): the résumé's
  // city first, its state when the city is thin, remote in the country when
  // the state is thin too. This card asked for the state alone, so a Columbus
  // résumé read "near Ohio" beside a card saying "near Columbus, OH".
  const searchIn = (filter: CardPlace["filter"] | undefined): JobSearchParams => (q ? { q, ...filter } : { category, ...filter });
  const countOf = (s: { data: unknown; rows: MarketRow[] }): number => {
    const n = (s.data as { total?: unknown } | null)?.total;
    return typeof n === "number" ? n : s.rows.length;
  };
  let sample: Awaited<ReturnType<typeof listSample>> | null = null;
  if (q && place && read.metro) {
    const { label, filter } = read.metro;
    try {
      const city = await listSample(searchIn(filter));
      if (city.rows.length > 0 && countOf(city) >= THIN_POOL) {
        sample = city;
        place = { kind: "near", label, filter, wider: place.wider };
      } else widenedFrom = label;
    } catch (e) {
      // A spent allowance refuses the state too; any other failure is not "thin".
      if (e instanceof MarketError && e.kind === "budget") throw e;
    }
  }
  sample ??= await listSample(searchIn(place?.filter));
  if (q && place?.wider && countOf(sample) < THIN_POOL) {
    const wider = place.wider;
    const remote = await listSample(searchIn(wider.filter)).catch(() => null);
    if (remote && remote.rows.length > 0 && countOf(remote) > countOf(sample)) {
      sample = remote;
      place = { kind: "remote", label: wider.label, filter: wider.filter, wider: null };
      widenedFrom = undefined;
    }
  }
  const search = searchIn(place?.filter);
  const { data, rows } = sample;

  const fit: FitTermsPayload[] = [];
  let fitUnavailable: "limit" | "failed" | null = null;
  let fitWindow: "1h" | "24h" | null = null;
  if (resumeText.trim().length >= 100) {
    for (let i = 0; i < rows.length; i += FIT_BATCH) {
      const ids = rows.slice(i, i + FIT_BATCH).map((r) => r.id);
      try {
        const { data: fd, error: fe } = await withTimeout(supabase.functions.invoke("job-fit", { body: { action: "fit-batch", resumeText, ids } }));
        const p = fd as FitTermsPayload & { fits?: unknown } | null;
        if (fe || !p?.fits) {
          // A spent allowance is said with its window and never asked again by itself.
          const r = await refusalOf(fe);
          if (r.status === 429) { fitUnavailable = "limit"; fitWindow = r.window; } else fitUnavailable = "failed";
          break;
        }
        fit.push({ matched: p.matched ?? {}, missing: p.missing ?? {} });
      } catch {
        fitUnavailable = "failed";
        break;
      }
    }
  }
  return summarizeMarket({ rows, res: data, retrieval: retrievalNow(), search, at, fit, fitUnavailable, fitWindow, years: read.years ?? null });
}
