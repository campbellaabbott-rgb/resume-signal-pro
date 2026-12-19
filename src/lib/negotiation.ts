/**
 * KNOW YOUR NUMBER: THE PAY FACTS BEHIND AN OFFER, AS DATA (account, 2026-12-19).
 *
 * For a tracker row at Offer (and, as a preview, Interviewing):
 *
 *  - WHAT POSTINGS FOR THE SAME ROLE IN THE SAME PLACE STATE AS PAY. One board
 *    list call (lib/market-sample's listSample: at most 50 rows, 15 s, the
 *    board's allowance said with its reset and never retried by itself) for
 *    the row's role title and the row's place, else the résumé's place (read
 *    by job-fit's fit-terms, unmetered), else no place. Only the board's own
 *    annualised figures (salaryMinAnnual / salaryMaxAnnual), only rows stating
 *    one, only the currency most of them state; under MIN_STATED rows and no
 *    figure is printed but the count. Rows whose pay text the board could not
 *    put on a yearly scale (an hourly rate with no hours, a day rate) and rows
 *    in another currency are counted and left out, and the panel says so.
 *  - THE POSTING'S OWN STATED PAY: the saved posting text through the board's
 *    pay reader (extractSalary, as lib/tracker-intel does), then its
 *    structured parser for the yearly figures.
 *  - THE OFFER the person types: base, currency, period. Annualised with the
 *    board's own multipliers (hour 2080, month 12) and said so.
 *  - THE ASK: a deterministic figure from the range and the offer, rounded
 *    to a figure a person would say aloud. Never more than 20% over the
 *    offer, never less than 3% over it.
 *
 * Stated pay in public postings, not what anyone was paid. No AI call,
 * nothing written to the server, nothing sent to anyone.
 */
import { listSample, MIN_STATED, readResumeRole, statedPayDetail, type StatedPay } from "@/lib/market-sample";
import { statedPay as postingPayText } from "@/lib/tracker-intel";
import { parseSalaryStructured, PERIOD_MULTIPLIER } from "../../supabase/functions/_shared/salary-extract";
import type { JobSearchParams } from "@/lib/job-search-params";

export type OfferPeriod = "year" | "month" | "hour";
export const OFFER_PERIODS: readonly OfferPeriod[] = ["year", "month", "hour"];
export const OFFER_CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "NZD", "CHF", "INR", "PHP", "SGD", "BRL", "MXN", "SEK", "DKK", "NOK", "PLN"] as const;

/** The most the ask goes over the offer, and the least. */
export const ASK_CAP = 1.2;
export const ASK_FLOOR = 1.03;

export type RangePay = StatedPay & { median: number };

export interface RolePay {
  role: string;
  /** Where the place came from, and its label; null when the search had none. */
  place: { from: "row" | "resume"; label: string } | null;
  search: JobSearchParams;
  /** When the sample was read (ISO). */
  at: string;
  sampled: number;
  /** Rows stating any annual figure (all currencies). */
  stated: number;
  pay: RangePay | null;
  /** Stating rows in another currency than the majority's: left out. */
  otherCurrency: number;
  /** Rows with pay text the board could not annualise (hourly with no hours, a day rate): left out. */
  unannualised: number;
}

/** The row's own place as a board filter: a remote row searches remote roles; anything else is the place as written. */
export function rowPlace(location: string | null | undefined): { filter: Partial<JobSearchParams>; label: string } | null {
  const loc = (location ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!loc) return null;
  if (/^(?:fully\s+)?remote\b/i.test(loc) || /^anywhere$/i.test(loc)) return { filter: { workMode: "remote" }, label: loc };
  return { filter: { location: loc }, label: loc };
}

/**
 * The search for this row: its title, and its place or the résumé's.
 * Null with no title (nothing is read).
 */
export async function roleSearch(role: string | null | undefined, location: string | null | undefined, resumeText: string | null | undefined): Promise<{ search: JobSearchParams; place: RolePay["place"] } | null> {
  const q = (role ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!q) return null;
  const own = rowPlace(location);
  if (own) return { search: { q, ...own.filter }, place: { from: "row", label: own.label } };
  const read = (resumeText ?? "").trim().length >= 100 ? await readResumeRole(resumeText ?? "") : { role: "", place: null };
  if (read.place?.filter) return { search: { q, ...read.place.filter }, place: { from: "resume", label: read.place.label } };
  return { search: { q }, place: null };
}

/** Everything but the fetching: what the sample's rows state, as the panel prints it. */
export function summarizeRolePay(input: { role: string; place: RolePay["place"]; search: JobSearchParams; at: string; rows: Parameters<typeof statedPayDetail>[0]; raw: Array<Record<string, unknown>> }): RolePay {
  const d = statedPayDetail(input.rows, MIN_STATED);
  const unannualised = input.raw.filter((j) =>
    typeof j.salary === "string" && j.salary.trim() !== "" && !(typeof j.salaryMinAnnual === "number" && j.salaryMinAnnual > 0) && !(typeof j.salaryMaxAnnual === "number" && j.salaryMaxAnnual > 0)
  ).length;
  return {
    role: input.role,
    place: input.place,
    search: input.search,
    at: input.at,
    sampled: input.rows.length,
    stated: d.stated,
    pay: d.pay,
    otherCurrency: d.otherCurrency,
    unannualised,
  };
}

/**
 * Read and summarise the sample for this row. Null with no title (nothing is
 * read). Throws listSample's MarketError when the board does not answer,
 * refuses, or is too slow.
 */
export async function fetchRolePay(role: string | null | undefined, location: string | null | undefined, resumeText: string | null | undefined, now: () => Date = () => new Date()): Promise<RolePay | null> {
  const s = await roleSearch(role, location, resumeText);
  if (!s) return null;
  const { rows, raw } = await listSample(s.search);
  return summarizeRolePay({ role: s.search.q!, place: s.place, search: s.search, at: now().toISOString(), rows, raw });
}

export interface PostingPay {
  /** The pay as the posting states it. */
  text: string;
  /** Yearly figures, when the parser could put the statement on a yearly scale. */
  low: number | null;
  high: number | null;
  currency: string | null;
  /** The statement's own period, when it names one. */
  period: string | null;
}

/** The pay the saved posting states, or null. */
export function postingPay(posting: string | null | undefined): PostingPay | null {
  const text = postingPayText(posting);
  if (!text) return null;
  let p: ReturnType<typeof parseSalaryStructured> = null;
  try { p = parseSalaryStructured(text); } catch { p = null; }
  const low = p?.annualMin ?? null;
  const high = p?.annualMax ?? p?.annualMin ?? null;
  return { text, low, high: low !== null ? high : null, currency: p?.currency ?? null, period: p?.period ?? null };
}

/**
 * A typed amount as a number: "85,000", "85.000", "85 000", "85k", "$85,000",
 * "27.50", "12,00,000". Null for anything else, zero or negative.
 */
export function parseAmount(raw: string): number | null {
  let s = raw.replace(/[\s\u00a0\u202f]/g, "").replace(/[^\d.,kK]/g, "");
  if (!s) return null;
  let mult = 1;
  if (/[kK]$/.test(s)) { mult = 1000; s = s.slice(0, -1); }
  if (/[kK]/.test(s)) return null;
  let n: number;
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(s)) n = Number(s.replace(/[.,]/g, ""));
  else if (/^\d{1,2}(?:,\d{2})+,\d{3}$/.test(s)) n = Number(s.replace(/,/g, "")); // Indian grouping: 12,00,000
  else if (/^\d+(?:[.,]\d{1,2})?$/.test(s)) n = Number(s.replace(",", "."));
  else if (/^\d{1,3}(?:,\d{3})+\.\d{1,2}$/.test(s)) n = Number(s.replace(/,/g, ""));
  else if (/^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(s)) n = Number(s.replace(/\./g, "").replace(",", "."));
  else return null;
  n *= mult;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** The offer per year, with the board's own multipliers. */
export function annualOf(amount: number, period: OfferPeriod): number {
  return amount * PERIOD_MULTIPLIER[period];
}

export type Placement = "below" | "lower" | "middle" | "upper" | "above";

/** Where a yearly figure sits: under the lowest stated, the lower quarter, the middle half, the upper quarter, over the highest. */
export function placeIn(annual: number, pay: Pick<StatedPay, "low" | "high" | "midLow" | "midHigh">): Placement {
  if (annual < pay.low) return "below";
  if (annual > pay.high) return "above";
  if (annual < pay.midLow) return "lower";
  if (annual > pay.midHigh) return "upper";
  return "middle";
}

/** A yearly figure's position along lowest..highest, 0..1 (clamped). */
export function positionIn(annual: number, pay: Pick<StatedPay, "low" | "high">): number {
  if (pay.high <= pay.low) return 0.5;
  return Math.min(1, Math.max(0, (annual - pay.low) / (pay.high - pay.low)));
}

/** The step a figure in this period is rounded up to: one a person would say aloud. */
export function askStep(value: number, period: OfferPeriod): number {
  if (period === "hour") return value >= 100 ? 5 : 0.5;
  if (period === "month") return value >= 10_000 ? 500 : value >= 1_000 ? 50 : 10;
  return value >= 100_000 ? 5_000 : value >= 20_000 ? 1_000 : 100;
}

export function roundAsk(value: number, period: OfferPeriod): number {
  const step = askStep(value, period);
  return Math.round(Math.ceil(value / step - 1e-9) * step * 100) / 100;
}

export type AskBasis = "market" | "posting" | "none";

export interface CounterAsk {
  /** The ask in the offer's own period, rounded. */
  ask: number;
  /** The ask per year (unrounded basis for the placement). */
  annual: number;
  /** What the ask leans on. */
  basis: AskBasis;
}

/**
 * The ask, per year, from the offer and what the postings state:
 *  - under the median stated midpoint: the median;
 *  - under the top of the middle half: the top of the middle half;
 *  - otherwise: 5% over the offer.
 * The posting's own stated top, when it is over the offer and in the same
 * currency, is asked for if it is higher. Never more than ASK_CAP of the
 * offer, never less than ASK_FLOOR; rounded up in the offer's own period.
 */
export function counterAsk(
  offer: { amount: number; currency: string; period: OfferPeriod },
  pay: RangePay | null,
  posting: PostingPay | null,
): CounterAsk {
  const annualOffer = annualOf(offer.amount, offer.period);
  const market = pay && pay.currency === offer.currency ? pay : null;
  const own = posting && posting.high !== null && posting.currency === offer.currency && posting.high > annualOffer ? posting.high : null;
  let target = annualOffer * 1.05;
  let basis: AskBasis = "none";
  if (market) {
    basis = "market";
    if (annualOffer < market.median) target = market.median;
    else if (annualOffer < market.midHigh) target = market.midHigh;
  }
  if (own !== null && own > target) { target = own; basis = "posting"; }
  target = Math.min(annualOffer * ASK_CAP, Math.max(annualOffer * ASK_FLOOR, target));
  const mult = PERIOD_MULTIPLIER[offer.period];
  return { ask: roundAsk(target / mult, offer.period), annual: target, basis };
}

/** The browser key one person's offer for one tracker row is kept under. */
export const offerKey = (userId: string, rowId: string) => `rb:offer:${userId}:${rowId}`;

export interface SavedOffer {
  amount: string;
  currency: string;
  period: OfferPeriod;
  /** The counter-offer note as the person edited it; absent until they do. */
  note?: string;
}

export function readSavedOffer(userId: string, rowId: string): SavedOffer | null {
  if (!userId || !rowId) return null;
  try {
    const raw = localStorage.getItem(offerKey(userId, rowId));
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<SavedOffer> | null;
    if (!v || typeof v.amount !== "string" || typeof v.currency !== "string" || !OFFER_PERIODS.includes(v.period as OfferPeriod)) return null;
    return { amount: v.amount.slice(0, 40), currency: v.currency, period: v.period as OfferPeriod, ...(typeof v.note === "string" ? { note: v.note.slice(0, 4000) } : {}) };
  } catch { return null; }
}

/** Keep the offer in this browser; false when the browser refuses. */
export function writeSavedOffer(userId: string, rowId: string, offer: SavedOffer | null): boolean {
  if (!userId || !rowId) return false;
  try {
    if (offer === null) localStorage.removeItem(offerKey(userId, rowId));
    else localStorage.setItem(offerKey(userId, rowId), JSON.stringify(offer));
    return true;
  } catch { return false; }
}
