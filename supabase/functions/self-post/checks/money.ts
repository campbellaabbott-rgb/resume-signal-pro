/**
 * Money facts for the pay and budget rules (design §4 P1-P4, §12.3 PB1-PB2).
 * A static table, refreshed per release (FX_AS_OF). USD per one unit.
 * The annualiser is the board's own rule (§3.3): hour ×2080, day ×260, week ×52, month ×12.
 */
export const FX_AS_OF = "2026-12-01";

/** USD value of one unit of the currency (approximate, per release). */
export const USD_PER_UNIT: Readonly<Record<string, number>> = {
  USD: 1, CAD: 0.72, GBP: 1.26, EUR: 1.08, AUD: 0.65, NZD: 0.59, CHF: 1.13, SEK: 0.095, NOK: 0.092, DKK: 0.145,
  ISK: 0.0072, PLN: 0.25, CZK: 0.043, HUF: 0.0027, RON: 0.217, BGN: 0.55, JPY: 0.0066, CNY: 0.138, HKD: 0.128,
  SGD: 0.74, KRW: 0.00072, TWD: 0.031, INR: 0.0118, PKR: 0.0036, BDT: 0.0084, LKR: 0.0033, NPR: 0.0074,
  PHP: 0.0172, IDR: 0.000062, MYR: 0.22, THB: 0.029, VND: 0.000039, AED: 0.272, SAR: 0.267, QAR: 0.275, KWD: 3.25,
  BHD: 2.65, OMR: 2.6, ILS: 0.27, TRY: 0.029, EGP: 0.02, ZAR: 0.054, NGN: 0.00065, KES: 0.0077, GHS: 0.065,
  MAD: 0.1, MXN: 0.055, BRL: 0.18, ARS: 0.001, CLP: 0.00105, COP: 0.00024, PEN: 0.265, UYU: 0.024, CRC: 0.0019,
  DOP: 0.0165, JMD: 0.0064, TTD: 0.147, GTQ: 0.13, UAH: 0.024, GEL: 0.37, KZT: 0.002, RSD: 0.0092,
};

/** P4: a full-time annual floor in the currency's own units (below it → F). Unknown currency: USD-eq 2,000. */
export const ANNUAL_FLOOR_LOCAL: Readonly<Record<string, number>> = {
  USD: 12_000, CAD: 20_000, GBP: 12_000, EUR: 10_000, AUD: 30_000, NZD: 30_000, CHF: 30_000, SGD: 15_000,
  INR: 90_000, PHP: 90_000, PKR: 250_000, BDT: 90_000, MXN: 60_000, BRL: 15_000, ZAR: 40_000, NGN: 600_000,
  KES: 120_000, AED: 18_000, SAR: 18_000, JPY: 1_500_000, KRW: 18_000_000, IDR: 25_000_000, MYR: 18_000,
};

export type PayPeriod = "hour" | "day" | "week" | "month" | "year";
export const PERIOD_FACTOR: Readonly<Record<PayPeriod, number>> = { hour: 2080, day: 260, week: 52, month: 12, year: 1 };

export function knownCurrency(c: unknown): c is string {
  return typeof c === "string" && Object.prototype.hasOwnProperty.call(USD_PER_UNIT, c);
}

export function toUsd(amount: number, currency: string): number | null {
  const r = USD_PER_UNIT[currency];
  return typeof r === "number" && Number.isFinite(amount) ? amount * r : null;
}

export function annualise(amount: number, period: PayPeriod): number {
  return amount * PERIOD_FACTOR[period];
}

export function annualFloorUsd(currency: string): number {
  const local = ANNUAL_FLOOR_LOCAL[currency];
  if (typeof local === "number") return local * (USD_PER_UNIT[currency] ?? 0);
  return 2_000;
}

/** A money figure as written in text: `$2,000`, `₹1,20,000`, `3.100 EUR`, `5k`. Separators followed by 2-3 digits are grouping. */
export function parseAmount(raw: string, kSuffix = false): number | null {
  // `,000` / `.000` (three digits then the end) and the lakh `,20,` (two digits then another group) are grouping;
  // `.50` is a decimal.
  const s = raw.replace(/[,.'\u00a0 ](?=\d{3}(?:\D|$)|\d{2}[,.'\u00a0 ]\d)/g, "").replace(/,/g, ".");
  const n = Number.parseFloat(s);
  if (!Number.isFinite(n)) return null;
  return kSuffix ? n * 1000 : n;
}

const SYMBOL_CCY: Array<[RegExp, string]> = [
  [/^(?:us\$|\$|usd)$/, "USD"], [/^(?:€|eur|euro|euros)$/, "EUR"], [/^(?:£|gbp)$/, "GBP"], [/^(?:₹|inr|rs\.?|rupees?|रुपये|रु\.?)$/, "INR"],
  [/^(?:₱|php|pesos?)$/, "PHP"], [/^(?:c\$|cad)$/, "CAD"], [/^(?:a\$|aud)$/, "AUD"], [/^(?:r\$|brl|reais)$/, "BRL"], [/^(?:mxn)$/, "MXN"],
  [/^(?:aed|dhs?)$/, "AED"], [/^(?:sar)$/, "SAR"], [/^(?:usdt)$/, "USD"],
];
export function currencyOfToken(t: string): string | null {
  const k = t.trim().toLowerCase();
  for (const [re, c] of SYMBOL_CCY) if (re.test(k)) return c;
  return null;
}

/** Amounts with a period stated in folded text: "$500 per day", "earn €3.000 weekly", "₹5,000 daily". USD-eq per period. */
export interface TextPay { usd: number; period: PayPeriod; phrase: string }
const CCY = String.raw`(?:us\$|c\$|a\$|r\$|\$|€|£|₹|₱|usdt|usd|eur|gbp|inr|php|cad|aud|rs\.?|rupees?|pesos?|euros?|aed)`;
const N = String.raw`\d[\d,.'\u00a0]*\d|\d`;
const PERIOD = String.raw`hour|hr|h|day|daily|night|nightly|dia|tag|jour|dag|araw|din|दिन|week|weekly|wk|semana|woche|semaine|linggo|हफ्ते|month|monthly|mes|monat|mois|maand|buwan|महीने`;
/** `$200-$1,000 daily`, `€3.000 per week`, `5k/month`, `30 USD a day`. Groups: ccy, lo, k, hi, k2, ccy2, period. */
const TEXT_PAY_RE = new RegExp(
  String.raw`(?:(?<c1>${CCY})\s?(?<lo>${N})(?<k1>\s?k)?|(?<lo2>${N})(?<k3>\s?k)?\s?(?<c2>${CCY}))` +
  String.raw`(?:\s*(?:-|to|or|and|a|hasta|bis|tot|ate|hanggang)\s*(?:${CCY}\s?)?(?<hi>${N})(?<k2>\s?k)?(?:\s?${CCY})?)?` +
  String.raw`\s*\+?\s*(?:/|per|a|an|each|every|por|pro|par|kada|bawat|प्रति|al|im|in de|ng)?\s*(?<per>${PERIOD})\b`,
  "giu",
);

function periodOf(w: string): PayPeriod {
  if (/^(hour|hr|h)$/.test(w)) return "hour";
  if (/^(day|daily|night|nightly|dia|tag|jour|dag|araw|din|दिन)$/.test(w)) return "day";
  if (/^(week|weekly|wk|semana|woche|semaine|linggo|हफ्ते)$/.test(w)) return "week";
  return "month";
}

export function payInText(folded: string): TextPay[] {
  const out: TextPay[] = [];
  for (const m of folded.matchAll(TEXT_PAY_RE)) {
    const g = m.groups ?? {};
    const ccy = currencyOfToken(g.c1 ?? g.c2 ?? "");
    const lo = parseAmount(g.lo ?? g.lo2 ?? "", Boolean(g.k1 ?? g.k3));
    const hi = g.hi ? parseAmount(g.hi, Boolean(g.k2 ?? g.k1 ?? g.k3)) : null;
    const amt = hi !== null && lo !== null && hi > lo ? hi : lo;
    if (!ccy || amt === null || !g.per) continue;
    const usd = toUsd(amt, ccy);
    if (usd === null) continue;
    out.push({ usd, period: periodOf(g.per.toLowerCase()), phrase: m[0].trim() });
  }
  return out;
}
