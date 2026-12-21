// Rationale: docs/job-board-index-notes.md#n1858-const-k-_000

const K = 1_000;

// "$120,000", "$120k", "€50.000", "£45,000", "$55.50"
const MONEY = String.raw`[$€£]\s?\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?\s?[kK]?`;
// dash/to between two figures
const RANGE_SEP = String.raw`\s*(?:-|–|—|to|through)\s*`;
// pay-period wording that ties a figure to compensation
const PERIOD = String.raw`(?:per\s+(?:hour|year|annum|month|week)|an?\s+(?:hour|year)|hourly|annually|yearly|monthly|\/\s?(?:hr|hour|yr|year|mo|month|wk|week))`;

// Rationale: docs/job-board-index-notes.md#n1859-const-range_re-new-regexp-money-s
const RANGE_RE = new RegExp(`(${MONEY})(?:\\s*${PERIOD})?${RANGE_SEP}(${MONEY})(\\s*${PERIOD})?`, "i");
const RANGE_FIRST_PERIOD = new RegExp(`^${MONEY}\\s*(${PERIOD})`, "i");
// "Up to $38/hr" is a ceiling: the qualifier is kept in the mined text, and
// the structured parser reads a ceiling as no floor (L7-06).
const CEILING_WORDS = String.raw`(?:up\s+to|as\s+much\s+as|maximum\s+of|max(?:imum)?\.?)`;
const SINGLE_RE = new RegExp(`(?:${CEILING_WORDS}\\s*)?(${MONEY})(\\s*${PERIOD})`, "i");

// Rationale: docs/job-board-index-notes.md#n1860-const-not_pay-bonus-sign-on-stipend
const NOT_PAY = /bonus|sign[- ]?on|stipend|reimburse|referral|allowance|credit|deposit|discount|401|gift|donat\w*|charit\w*|quota|revenue|bookings|funding|raised|valuation|in sales|sales target|budget\w*|grant\w*|scholarship|prize|fundrais\w*/i;

function parseMoney(raw: string): number | null {
  const k = /k\s*$/i.test(raw.trim());
  const digits = raw.replace(/[^0-9.,]/g, "");
  // Disambiguate thousand vs decimal separators: a trailing group of 1-2 digits
  // after . or , is decimal; groups of 3 are thousands ("50.000" = 50000).
  let normalized = digits;
  const m = digits.match(/^(\d{1,3}(?:[.,]\d{3})*)(?:[.,](\d{1,2}))?$/);
  if (m) normalized = m[1].replace(/[.,]/g, "") + (m[2] ? `.${m[2]}` : "");
  else normalized = digits.replace(/,/g, "");
  const n = Number(normalized);
  if (!Number.isFinite(n)) return null;
  return k ? n * K : n;
}

function plausible(lo: number, hi: number, hourly: boolean): boolean {
  if (lo <= 0 || hi < lo) return false;
  if (hi / Math.max(lo, 1) > 5) return false; // absurd spread = not a pay range
  if (hourly) return lo >= 7 && hi <= 500;
  // annual/monthly/unlabeled magnitudes: a real salary figure
  return lo >= 10_000 && hi <= 2_000_000;
}

// PAY PER SOMETHING THAT IS NOT AN HOUR (.114): "$70-$85 per point", "Visit/Unit Rate $59 - $82", "$100 - $110 per day".
// After a figure any unit counts; before it only the units no schedule is written in ("8 hours per shift Pay: $22").
const UNIT_AFTER = String.raw`\+?\s*(?:usd\s*)?(?:per[\s-]+|\/\s*|an?\s+(?=day))(?:\d+[\s-]min(?:ute)?s?\s+)?((?:visit|point|unit|session|case|mile|shift|treatment|evaluation|delivery|stop|load|piece|class(?!\s[a-c]\b)|lesson|order|game|appointment|(?:day|night)(?![\s-]*(?:shift|time)))(?:\s?\/\s?(?:visit|unit))?)\b`;
const UNIT_FOLLOWS = new RegExp(`^${UNIT_AFTER}`, "i");
const UNIT_IN_TEXT = new RegExp(String.raw`\d` + UNIT_AFTER, "i");
const UNIT_LEADS = /\b(?:per[\s-]+((?:visit|point|session|treatment|evaluation)(?:\s?\/\s?unit)?)|(visit\s?\/\s?unit))\b[^$\d.!?;|]{0,24}$/i;
const DAY_LEADS = /\b(?:daily|day)\s+rate\b[^$\d.!?;|]{0,24}$/i;
/** The unit a figure at [at, end) is paid per, or null. */
export function payUnit(hay: string, at: number, end: number): string | null {
  const pre = hay.slice(Math.max(0, at - 60), at);
  const m = UNIT_FOLLOWS.exec(hay.slice(end, end + 40)) ?? UNIT_LEADS.exec(pre);
  return m ? (m[1] ?? m[2]).toLowerCase().replace(/\s/g, "") : DAY_LEADS.test(pre) ? "day" : null;
}
const payProse = (t: string) => decodeLegacyEntities(t.slice(0, 12_000)).replace(/\s+/g, " ");
function paidPerUnit(s: string, description: string | null | undefined): string | null {
  const m = UNIT_IN_TEXT.exec(s);
  if (m) return m[1].toLowerCase();
  if (!description) return null;
  const hay = payProse(description), text = s.trim(), i = hay.indexOf(text);
  return i >= 0 ? payUnit(hay, i, i + text.length) : null;
}

// Rationale: docs/job-board-index-notes.md#n1861-export-interface-parsedsalary

export interface ParsedSalary {
  min: number;
  max: number | null;
  period: "hour" | "day" | "week" | "month" | "year" | null;
  /** The posting names no period; "hour" was read off the figures' size (.114). */
  periodInferred?: true;
  /** Paid per visit, point, session...: no period and no yearly figure (.114). */
  perUnit?: true;
  /** Annualized lower bound, null when the period can't be honestly determined. */
  annualMin: number | null;
  /** Annualized upper bound — only when a real range parsed AND the spread is
      plausible (max ≤ 6× min); otherwise null, never a guess. */
  annualMax: number | null;
  // Rationale: docs/job-board-index-notes.md#n1862-currency-string-null
  currency: string | null;
  // Rationale: docs/job-board-index-notes.md#n1863-annualmultiplier-number-null
  annualMultiplier: number | null;
  // Rationale: docs/job-board-index-notes.md#n1864-parttimesignal-string-null
  partTimeSignal: string | null;
}

// Rationale: docs/job-board-index-notes.md#n1865-const-p_iso-b-usd-eur-gbp
const P_ISO = /\b(USD|EUR|GBP|CAD|AUD|NZD|CHF|SEK|DKK|NOK|PLN|INR|SGD|JPY|BRL|MXN|PHP|HKD|TWD|ARS|CLP|COP|DOP|UYU)\b/i;
const P_CAD = /C(?:A)?\$/;
const P_AUD = /A(?:U)?\$/;
// Rationale: docs/job-board-index-notes.md#n1866-const-bare_dollar_by_country-record-stri
const BARE_DOLLAR_BY_COUNTRY: Record<string, string> = {
  CA: "CAD", AU: "AUD", NZ: "NZD", MX: "MXN", SG: "SGD", HK: "HKD",
  // L13-19: "NT$2,000,000 per year" in Taiwan was stored as USD 2,000,000.
  TW: "TWD",
};
// Rationale: docs/job-board-index-notes.md#n1867-const-bare_dollar_peso-record-string-str
const BARE_DOLLAR_PESO: Record<string, string> = {
  AR: "ARS", CL: "CLP", CO: "COP", DO: "DOP", UY: "UYU",
};
const PESO_READING_ANNUAL = 1_000_000;

function detectCurrency(s: string, country?: string | null): string | null {
  const iso = s.match(P_ISO);
  if (iso) return iso[1].toUpperCase();
  if (/(?<![A-Za-z])US\$/i.test(s)) return "USD";
  if (P_CAD.test(s)) return "CAD";
  if (P_AUD.test(s)) return "AUD";
  if (/(?<![A-Za-z])NZ\$/i.test(s)) return "NZD";
  if (/(?<![A-Za-z])MX\$/i.test(s)) return "MXN";
  if (/(?<![A-Za-z])HK\$/i.test(s)) return "HKD";
  if (/(?<![A-Za-z])R\$/i.test(s)) return "BRL";
  if (/(?<![A-Za-z])S\$/i.test(s)) return "SGD";
  if (/(?<![A-Za-z])NT\$/i.test(s)) return "TWD";
  if (/(?<![A-Za-z])AR\$/i.test(s)) return "ARS";
  if (/(?<![A-Za-z])CL\$/i.test(s)) return "CLP";
  if (/(?<![A-Za-z])COL?\$/i.test(s)) return "COP";
  if (/(?<![A-Za-z])RD\$/i.test(s)) return "DOP";
  if (/(?<![A-Za-z])\$U\b|(?<![A-Za-z])UY\$/i.test(s)) return "UYU";
  if (s.includes("€")) return "EUR";
  if (s.includes("£")) return "GBP";
  if (s.includes("₹")) return "INR";
  if (s.includes("₱")) return "PHP";
  if (/zł/i.test(s)) return "PLN";
  // ¥ stays unmapped: JPY vs CNY is a ~20x difference and guessing wrong
  // would misrank those postings badly — unlabeled is honest, mislabeled isn't.
  if (s.includes("$")) return BARE_DOLLAR_BY_COUNTRY[String(country ?? "").toUpperCase()] ?? "USD";
  return null;
}

// Rationale: docs/job-board-index-notes.md#n1868-const-parity_currencies-new-set-usd-eur
const PARITY_CURRENCIES = new Set(["USD", "EUR", "GBP", "CAD", "AUD", "NZD", "CHF", "SGD"]);
const PARITY_MONTHLY_MAX = 35_000;

// Rationale: docs/job-board-index-notes.md#n1869-const-p_money-s-d-d-d
const P_MONEY = /[$€£]?\s?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:\.\d{1,2}|,\d{2}(?![\d,])(?!\.\d))?)\s?([kK])?/;
const P_RANGE = new RegExp(
  P_MONEY.source
  // "$17.00/hr - $38.00/hr": the first figure's own period (L7-07), never captured.
  + String.raw`(?:\s*(?:\/\s?(?:hr|hour|yr|year|mo|month|wk|week|day)\b|per\s+(?:hour|year|annum|month|week|day)|an?\s+(?:hour|year)))?`
  + String.raw`\s*(?:-|–|—|to|through)\s*` + P_MONEY.source,
);
// A figure stated in millions or billions is a company figure or a typo, never
// a wage: "$80.3M" was annualised as an hourly rate to 167,024 (L13-19).
const P_MILLIONS = /\d(?:[.,]\d+)?\s?(?:mm?|mn|million|bn|billion)\b/i;
// A ceiling with no floor ("Up to 95000.00 (USD) Annually", "Up to $38/hr") is
// not a pay floor; it was stored as one (L7-06).
const P_CEILING_ONLY = /^\W*(?:pay(?:\s+range)?\s*:?\s*)?(?:up\s+to|as\s+much\s+as|maximum\s+of|max(?:imum)?\.?)\s/i;
// Rationale: docs/job-board-index-notes.md#n1870-const-p_hour-per-s-hour-s
const P_HOUR = /per[\s-]?hour|\/\s?hr\b|\/\s?hour|hourly|hour-?wage|\ban?\s+hour\b/i;
const P_WEEK = /per[\s-]?week|\/\s?wk\b|\/\s?week|weekly|\ba\s+week\b/i;
const P_MONTH = /per[\s-]?month|\/\s?mo\b|\/\s?month|monthly|\ba\s+month\b/i;
const P_YEAR = /per[\s-]?(?:year|annum)|\/\s?yr\b|\/\s?year|annual|yearly|year-?salary|\ba\s+year\b/i;
// Rationale: docs/job-board-index-notes.md#n1871-const-p_day-per-s-day-s
const P_DAY = /per[\s-]?day|\/\s?day\b|\bdaily\b|day-?rate|day-?wage|\ba\s+day\b|\bdiem\s+rate\b/i;

// Rationale: docs/job-board-index-notes.md#n1872-const-dot3-d-d-d-d
const DOT3 = /(?<![\d.,])(\d{1,3})\.(\d{3})(?![\d.,])/g;
const COMMA_THOUSANDS = /(?<![\d.,])\d{1,3},\d{3}(?![\d])/;
// Rationale: docs/job-board-index-notes.md#n1873-const-p_year_or_month-per-s-year-annum
const P_YEAR_OR_MONTH = /per[\s-]?(?:year|annum|month)|\/\s?(?:yr|year|mo|month)\b|annual|yearly|monthly|year-?salary|\ba\s+(?:year|month)\b/i;
// Rationale: docs/job-board-index-notes.md#n1874-const-dot_decimal_currencies-new-set-usd
const DOT_DECIMAL_CURRENCIES = new Set(["USD", "CAD", "GBP", "AUD", "NZD", "SGD", "HKD", "INR", "PHP", "MXN", "JPY"]);
const DOT_DECIMAL_COUNTRIES = new Set(["US", "CA", "GB", "AU", "NZ", "IE", "SG", "HK", "IN", "PH", "MX", "JP", "MY", "TH", "KR", "IL", "CN"]);

// Rationale: docs/job-board-index-notes.md#n1875-export-function-readsdotthreeasrate
export function readsDotThreeAsRate(
  s: string,
  currency: string | null,
  country?: string | null,
): boolean {
  const groups = [...s.matchAll(DOT3)];
  if (!groups.length) return false;
  if (COMMA_THOUSANDS.test(s)) return false;
  if (P_YEAR_OR_MONTH.test(s)) return false;
  const figures = [...s.matchAll(new RegExp(P_MONEY.source, "g"))];
  if (figures.length !== groups.length) return false;
  if (figures.some((f) => f[2])) return false; // a k suffix means thousands outright
  if (groups.every((g) => Number(g[2]) % 100 === 0)) return false;
  if (!groups.every((g) => { const v = Number(`${g[1]}.${g[2]}`); return v >= 7 && v < 200; })) return false;
  const cur = String(currency ?? "").toUpperCase();
  if (cur) return DOT_DECIMAL_CURRENCIES.has(cur);
  const cty = String(country ?? "").toUpperCase();
  return cty ? DOT_DECIMAL_COUNTRIES.has(cty) : false;
}

// Rationale: docs/job-board-index-notes.md#n1876-export-const-period_multiplier-hour-day
export const PERIOD_MULTIPLIER = { hour: 2080, day: 260, week: 52, month: 12, year: 1 } as const;

// Rationale: docs/job-board-index-notes.md#n1877-export-const-load_dependent_periods-new
export const LOAD_DEPENDENT_PERIODS = new Set<string>(["hour", "day", "week"]);

// Rationale: docs/job-board-index-notes.md#n1878-export-interface-salarycontext

export interface SalaryContext {
  /** Posting title. Titles are declarations, not prose — "Substitute Teacher",
   *  "... - Part Time", "Infusion Nurse Practitioner (PRN)". */
  title?: string | null;
  /** Posting description. Prose, so only unambiguous compounds are matched and
   *  every hit must survive the boilerplate window check. */
  description?: string | null;
  /** A vendor employment-type field where one is carried ("Part Time",
   *  "Casual", "Temporary") — iCIMS/Pinpoint expose one. Treated like a title. */
  employmentType?: string | null;
}

// Rationale: docs/job-board-index-notes.md#n1879-const-pt_short-regexp
const PT_SHORT: RegExp[] = [
  /\bpart[\s_-]?time\b/i,
  /\bfull[\s_-]?or[\s_-]?part[\s_-]?time\b/i,
  // "Casual Dining" / "business casual" are cuisine and dress codes, not a
  // contract type — the only forms of the word that are NOT an employment type.
  /\bcasual\b(?!\s*(?:dining|dress|attire|wear|friday))/i,
  /\bsessional\b/i,
  /\bzero[\s-]?hours?\b/i,
  /\bper[\s-]?diem\b/i,
  /\bprn\b/i,
  /\bsubstitute\b/i,
  /\bsupply\s+(?:teacher|staff|work)/i,
  /\bas[\s-]?needed\b|\bas\s+and\s+when\b|\bwhen\s+needed\b/i,
  /\bon[\s-]?call\b/i,
  /\bad[\s-]?hoc\b/i,
  /\bterm[\s-]?time\s+only\b/i,
  /\bbank\s+(?:staff|nurse|worker|shifts?|hours?|contract)\b|\bnhs\s+bank\b/i,
  /\brelief\s+(?:staff|work(?:er)?s?|shifts?|cover|basis|pool)\b/i,
];

// Rationale: docs/job-board-index-notes.md#n1880-const-pt_prose-regexp
const PT_PROSE: RegExp[] = [
  /\bpart[\s-]?time\b/i,
  /\bcasual\s+(?:hours?|basis|contract|work(?:ers?)?|staff|shifts?|position|role|employment|vacanc)/i,
  /\bzero[\s-]?hours?\s+contract\b/i,
  /\bsessional\b/i,
  /\bterm[\s-]?time\s+only\b/i,
  /\bbank\s+(?:staff|nurse|worker|shifts?|hours?|contract)\b|\bnhs\s+bank\b/i,
  /\brelief\s+(?:staff|work(?:er)?s?|shifts?|cover|basis|pool)\b/i,
];

// Rationale: docs/job-board-index-notes.md#n1881-const-pt_boilerplate-eligib-benefits-s-p
const PT_BOILERPLATE = /eligib|benefits?\s+(?:package|plan|program|are|also\s+apply|apply|extend|include)|401\(?k|equal\s+opportunit|discriminat|regardless\s+of|reasonable\s+accommodat|paid\s+time\s+off|\bPTO\b|health\s+insurance|pro[\s-]?rate|employees?\s+(?:are|have|has|may|will|receive|also|with|and)/i;

// Rationale: docs/job-board-index-notes.md#n1882-const-weekly_hours-d-s-to-s
const WEEKLY_HOURS = /(\d{1,2})(?:\s*(?:-|–|—|to)\s*(\d{1,2}))?\s*(?:hours?|hrs?)\s*(?:per|a|each|\/)\s*week/gi;
const FULL_TIME_WEEKLY_HOURS = 30;

function scanShort(s: string): string | null {
  for (const re of PT_SHORT) { const m = s.match(re); if (m) return m[0].toLowerCase(); }
  return null;
}

function scanProse(s: string): string | null {
  for (const re of PT_PROSE) {
    // Walk every occurrence: the first may be boilerplate while a later one is
    // the posting's actual schedule statement.
    const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
    for (const m of s.matchAll(g)) {
      const i = m.index ?? 0;
      const ctx = s.slice(Math.max(0, i - 80), i + m[0].length + 80);
      if (!PT_BOILERPLATE.test(ctx)) return m[0].toLowerCase();
    }
  }
  let maxHours = 0;
  for (const m of s.matchAll(WEEKLY_HOURS)) {
    maxHours = Math.max(maxHours, Number(m[2] ?? m[1]) || 0, Number(m[1]) || 0);
  }
  if (maxHours > 0 && maxHours < FULL_TIME_WEEKLY_HOURS) return `${maxHours} hours per week`;
  return null;
}

// Rationale: docs/job-board-index-notes.md#n1883-const-ft_declared-bfull-s-time-b
const FT_DECLARED = /\bfull[\s-]?time\b/i;

// Rationale: docs/job-board-index-notes.md#n1884-export-function-detectparttime-ctx-salar
export function detectPartTime(ctx: SalaryContext | null | undefined): string | null {
  if (!ctx) return null;
  const short = `${ctx.title ?? ""}\n${ctx.employmentType ?? ""}`;
  // A short-field signal wins outright, including over a full-time word in the
  // same field: "Full Time / Part Time Barista" states both and is ambiguous.
  const stated = scanShort(short);
  if (stated) return stated;
  if (FT_DECLARED.test(short)) return null;
  return scanProse(String(ctx.description ?? "").slice(0, 20_000));
}

export function parseSalaryStructured(
  text: string | null | undefined,
  country?: string | null,
  context?: SalaryContext | null,
): ParsedSalary | null {
  if (!text) return null;
  const s = decodeLegacyEntities(String(text).slice(0, 300));
  if (P_MILLIONS.test(s)) return null;
  // Rationale: docs/job-board-index-notes.md#n1885-let-currency-detectcurrency-s-country
  let currency = detectCurrency(s, country);
  const dotThreeIsRate = readsDotThreeAsRate(s, currency, country);
  const num = (raw: string, k?: string): number | null => {
    // Rationale: docs/job-board-index-notes.md#n1886-if-dotthreeisrate-d-d-test-raw
    if (dotThreeIsRate && /^\d{1,3}\.\d{3}$/.test(raw)) {
      const rate = Number(raw);
      if (!Number.isFinite(rate)) return null;
      return k ? rate * 1000 : rate;
    }
    // Rationale: docs/job-board-index-notes.md#n1887-const-m-raw-match-d-d
    const m = raw.match(/^(\d{1,3}(?:[.,]\d{3})*|\d+)(?:[.,](\d{1,2}))?$/);
    const base = m ? Number(m[1].replace(/[.,]/g, "") + (m[2] ? `.${m[2]}` : "")) : Number(raw.replace(/,/g, ""));
    if (!Number.isFinite(base)) return null;
    return k ? base * 1000 : base;
  };
  let period: ParsedSalary["period"] =
    P_HOUR.test(s) ? "hour" : P_WEEK.test(s) ? "week" : P_MONTH.test(s) ? "month"
    : P_YEAR.test(s) ? "year" : P_DAY.test(s) ? "day" : null;

  let min: number | null = null;
  let max: number | null = null;
  const r = s.match(P_RANGE);
  if (r) {
    min = num(r[1], r[2]);
    max = num(r[3], r[4]);
    // "136k–227k" style: the k often marks only one side — normalize magnitude.
    if (min !== null && max !== null && max < min && r[2] && !r[4]) max *= 1000;
    if (min !== null && max !== null && min < max / 900 && !r[2] && r[4]) min *= 1000;
  } else {
    // Rationale: docs/job-board-index-notes.md#n1888-if-p_ceiling_only-test-s-return-null
    if (P_CEILING_ONLY.test(s)) return null;
    const m1 = s.match(P_MONEY);
    if (m1 && m1[1]) min = num(m1[1], m1[2]);
  }
  if (min === null || min <= 0) return null;

  const MULT = PERIOD_MULTIPLIER;
  const peso = BARE_DOLLAR_PESO[String(country ?? "").toUpperCase()];
  if (peso && currency === "USD" && !P_ISO.test(s) && !/(?<![A-Za-z])US\$/i.test(s)) {
    const top = Math.max(min, max ?? min);
    if ((period ? top * MULT[period] : top) >= PESO_READING_ANNUAL) currency = peso;
  }
  // `mult` and `annualMin` move together and are never assigned apart, so the
  // returned annualMin cannot drift from the multiplier that produced it.
  let annualMin: number | null = null;
  let mult: number | null = null;
  // Rationale: docs/job-board-index-notes.md#n1889-let-basis-string-null-period
  let basis: string | null = period;
  let inferred = false, perUnit = false;
  if (period) {
    mult = MULT[period];
    annualMin = min * mult;
    // magnitude sanity per period — a "$5/hour" or "$9,000/hour" is bad data
    const lo = period === "hour" ? 7 : period === "day" ? 40 : period === "week" ? 200 : period === "month" ? 800 : 10_000;
    const hi =
      period === "hour" ? 500
      : period === "day" ? 5_000
      : period === "week" ? 20_000
      : period === "month" ? (currency && PARITY_CURRENCIES.has(currency) ? PARITY_MONTHLY_MAX : 90_000)
      : 2_000_000;
    if (min < lo || min > hi) { annualMin = null; mult = null; basis = null; }
  } else if (min >= 20_000 && min <= 2_000_000) {
    annualMin = min; // unlabeled but unambiguously annual
    mult = 1;
    basis = "year";
  } else if (
    // Rationale: docs/job-board-index-notes.md#n1890-currency-null-parity_currencies-has-curr
    currency !== null && PARITY_CURRENCIES.has(currency) &&
    min >= 7 && (max ?? min) < 200 && (max === null || max >= min)
  ) {
    const unit = paidPerUnit(s, context?.description);
    if (unit === "day" && min >= 40) {
      period = basis = "day";
      mult = MULT.day;
      annualMin = min * mult;
    } else if (unit) perUnit = true;
    else {
      mult = MULT.hour;
      annualMin = min * mult;
      basis = "hour";
      // US dollars only: the corpus the size rule was checked on (641 of 641) is US postings.
      if (currency === "USD") { period = "hour"; inferred = true; }
    }
  }

  // Rationale: docs/job-board-index-notes.md#n1891-const-parttimesignal-detectparttime-cont
  const partTimeSignal = detectPartTime(context);
  if (partTimeSignal && basis !== null && LOAD_DEPENDENT_PERIODS.has(basis)) {
    annualMin = null;
    mult = null;
  }
  // Rationale: docs/job-board-index-notes.md#n1892-let-annualmax-number-null-null
  let annualMax: number | null = null;
  if (annualMin !== null && mult !== null && max !== null && max >= min) {
    // Rationale: docs/job-board-index-notes.md#n1893-const-am-max-mult
    const am = max * mult;
    if (max / Math.max(min, 1) <= 6 && am <= 4_000_000) annualMax = am;
  }
  // Whole dollars: 92.24 * 2080 is 191,859.199…, and a stored float tail is
  // noise everywhere the number is displayed or compared.
  if (annualMin !== null) annualMin = Math.round(annualMin);
  if (annualMax !== null) annualMax = Math.round(annualMax);
  return {
    min, max, period, annualMin, annualMax, currency, annualMultiplier: mult, partTimeSignal,
    ...(inferred ? { periodInferred: true as const } : {}), ...(perUnit ? { perUnit: true as const } : {}),
  };
}

/** Extract the posting's own pay text, or null when nothing clearly stated. */
// Rationale: docs/job-board-index-notes.md#n1894-const-decodelegacyentities-s-string
const decodeLegacyEntities = (s: string) =>
  s.replace(/&mdash;/gi, "\u2014").replace(/&ndash;/gi, "\u2013").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&");

// A figure's own clause (job-board .103): NOT_PAY reads the same -40/+20 window, but the text before
// the figure starts at its own sentence, so "eligible for bonus, equity and Employee Travel Credits.
// Pay Range $168,000 - $203,000" no longer loses the pay to the sentence before it. The 20 after are
// read whole: cut there, "Average deal size $30,000 - $60,000. Sign-on bonus: ..." read the deal as
// pay. A range a pay label names ("Annual base salary range (excluding equity and bonus): $166,345 -
// $195,700") is the pay whatever follows the label, unless the label is a bonus's ("bonus pay range")
// or a word that is not pay stands between it and the figure. A range refused for the words around it
// no longer ends the search: the next range is read. A range refused for its figures still ends it, since
// the next one is then another place's band or an earnings claim (Gusto's Denver posting, Andersen's 1099).
// Rationale: docs/job-board-index-notes.md#n1601-the-figures-own-clause
const RANGE_ALL = new RegExp(RANGE_RE.source, "gi");
const CLAUSE_STOP = /[.!?](?=\s)|[;•|·]/g;
const PAY_LABEL = /\b(?:base\s+(?:salary|pay)(?:\s+range)?|(?:pay|salary)\s+range)\b(?:\s*\([^)]{0,80}\))?/gi;

/** The text before a figure, from the start of its clause. */
function clauseBefore(hay: string, at: number, reach: number): string {
  const pre = hay.slice(Math.max(0, at - reach), at);
  let cut = 0;
  for (const m of pre.matchAll(CLAUSE_STOP)) cut = m.index! + m[0].length;
  return pre.slice(cut);
}
/** A pay label stands in the figure's clause: not a bonus's label, and nothing that is not pay between it and the figure. */
function labelledPay(hay: string, at: number): boolean {
  const pre = clauseBefore(hay, at, 150);
  let label: RegExpExecArray | null = null;
  for (const m of pre.matchAll(PAY_LABEL)) label = m;
  if (!label) return false;
  const twoWordsBefore = pre.slice(0, label.index).match(/(?:\S+\s+){0,2}$/)?.[0] ?? "";
  return !NOT_PAY.test(twoWordsBefore) && !NOT_PAY.test(pre.slice(label.index + label[0].length));
}
const notPayNear = (hay: string, at: number, end: number) =>
  NOT_PAY.test(`${clauseBefore(hay, at, 40)}${hay.slice(at, end + 20)}`);

export function extractSalary(text: string | null | undefined): string | null {
  if (!text) return null;
  const hay = payProse(text);

  let sawRange = false;
  for (const range of hay.matchAll(RANGE_ALL)) {
    sawRange = true;
    const at = range.index!;
    const end = at + range[0].length;
    if (notPayNear(hay, at, end) && !labelledPay(hay, at)) continue;
    const lo = parseMoney(range[1]);
    const hi = parseMoney(range[2]);
    const firstPeriod = RANGE_FIRST_PERIOD.exec(range[0])?.[1] ?? "";
    const hourly = /hour|hr|hourly/i.test(`${range[3] ?? ""} ${firstPeriod}`) ||
      (lo !== null && hi !== null && lo < 1_000 && hi < 1_000 && !/[kK]\s*$/.test(range[1] + range[2]));
    // "€32 — €33" with no hour word near it is a salary written 32.000 that lost its thousands, not a wage.
    const euroLost = /€/.test(range[0]) && Number.isInteger(lo) && Number.isInteger(hi) && lo! < 100 && hi! < 100 &&
      !/hour|\bhr\b|\/\s?h\b|stunde|heure|\bora\b|\buur\b/i.test(`${clauseBefore(hay, at, 40)}${hay.slice(at, end + 20)}`);
    if (lo !== null && hi !== null && !euroLost && plausible(lo, hi, hourly)) {
      // The unit is part of the pay: "$59.00 - $82.00" alone reads as a wage (.114); a day is read at the parse.
      const unit = hourly && !range[3] && !firstPeriod ? payUnit(hay, at, end) : null;
      return `${range[0].trim()}${unit && unit !== "day" ? ` per ${unit}` : ""}`.slice(0, 200);
    }
    break;
  }
  // Rationale: docs/job-board-index-notes.md#n1895-if-sawrange-return-null
  if (sawRange) return null;

  // Single figure only when explicitly tied to a pay period ("$95,000 per year").
  const single = hay.match(SINGLE_RE);
  if (single && single.index !== undefined) {
    const ctx = hay.slice(Math.max(0, single.index - 40), single.index + single[0].length + 20);
    if (!NOT_PAY.test(ctx)) {
      const v = parseMoney(single[1]);
      const hourly = /hour|hr|hourly/i.test(single[2]);
      if (v !== null && plausible(v, v, hourly)) {
        return single[0].replace(/\s+/g, " ").trim().slice(0, 200);
      }
    }
  }
  return null;
}
