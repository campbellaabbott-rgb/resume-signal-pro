/**
 * "IS {X} HIRING?" ANSWERED NARROWLY, ONE SENTENCE FOR BOTH RUNTIMES
 * (SEO audit 2026-11-28, upgrade 7).
 *
 * The company lander answers the question a searcher types with what the page
 * already holds and nothing more:
 *
 *   - always, when the page has its dated count: "{X} lists N open roles on
 *     its own job board, counted <date>." -- the page's own count and the day
 *     it was counted, restated, never a new figure;
 *   - a growth sentence ONLY from get_company_growth's per-board verdict for
 *     the page's own token: "grew" prints the rise with both 7-day counts,
 *     "no-growth" prints the hiring record's own under-the-bar line (the
 *     bar it did not reach and both counts), and "unknown" -- any unknown_reason, a
 *     missing row, a failed or skipped read -- prints NOTHING about growth.
 *
 * A WRONG NEGATIVE ABOUT A NAMED EMPLOYER IS THE FAILURE THIS MAKES
 * IMPOSSIBLE. Unknown is silence, never "no growth"; the under-the-bar line
 * states the bar and both counts and is never "no rise"; and no output of
 * this module can contain the words "not hiring"
 * (src/test/we-could-not-observe-it-is-not-they-are-not-hiring.test.ts).
 *
 * THE GROWTH WORDS ARE THE HIRING RECORD'S OWN. The two growth sentences and
 * their label are the company shard's companyProfile.record.growthGrew /
 * growthNone / growthLabel, the strings HiringRecordCard prints, read from
 * the English shard here rather than typed a second time.
 *
 * ONE BOARD ONLY. The growth reading is one board's (company_token is the
 * vendor tenant, never summed across an employer). A page whose count pools
 * several of the employer's boards prints the count and no growth sentence,
 * so one board's reading never stands under the employer's pooled figure.
 *
 * Pure: the bake (scripts/prerender-seo.mjs, through its esbuild data entry)
 * and the React card (HiringRecordCard.tsx) call the same function, so the
 * two runtimes print the identical sentence for the identical inputs.
 */
import companyEn from "../../i18n/shards/company/en.json";
import { count as fmtCount, date as fmtDate } from "../format";

/**
 * GROWTH_MIN_RATE (src/pages/Jobs.tsx, pinned there to migration
 * 20260909227000's k CTE) as a whole percent, for the bake, which cannot
 * import the board page. A mirror: the guard holds it equal to
 * Math.round(GROWTH_MIN_RATE * 100). The React card passes its own
 * bars.growthMinRatePct, read from the constant itself.
 */
export const HIRING_LINE_GROWTH_MIN_RATE_PCT = 25;

/** The count sentence. English only for now: the bake is English, and the React card prints the line to English readers. */
export const HIRING_LINE_COPY = {
  countOne: "{{name}} lists {{n}} open role on its own job board, counted {{date}}.",
  countOther: "{{name}} lists {{n}} open roles on its own job board, counted {{date}}.",
  countPooled: "{{name}} lists {{n}} open roles across {{boards}} of its own job boards, counted {{date}}.",
} as const;

const RECORD = (companyEn as { companyProfile: { record: Record<string, string> } }).companyProfile.record;
/** The hiring record's own growth words (company shard, English). */
export const HIRING_LINE_GROWTH_COPY = {
  grew: RECORD.growthGrew,
  none: RECORD.growthNone,
  label: RECORD.growthLabel,
} as const;

/** One row of get_company_growth, as much of it as the line prints. Field names are the RPC's own. */
export interface HiringLineGrowthRow {
  company_token?: string | null;
  verdict?: string | null;
  baseline_day: string | null;
  baseline_served: number | string | null;
  latest_day: string | null;
  latest_served: number | string | null;
  rate: number | string | null;
}

export interface HiringLineInput {
  /** The employer's name as the page prints it; null or empty prints no line. */
  name: string | null | undefined;
  /** The page's own open-roles count. */
  openN: number | null | undefined;
  /** The count is a floor ("10,000+"). */
  floor?: boolean;
  /** The day (or moment) the page's count was counted, ISO. No date, no line. */
  countedOn: string | null | undefined;
  /** How many of the employer's boards the count pools; more than one prints no growth sentence. */
  boards?: number | null;
  /** The verdict for the page's OWN token, as growthVerdict reads it: anything else is unknown. */
  growth?: { verdict: string | null | undefined; row: HiringLineGrowthRow | null | undefined } | null;
  /** The bar as a whole percent, from GROWTH_MIN_RATE. */
  minRatePct?: number;
  lang?: string;
}

const num = (v: unknown): number => {
  if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
  if (typeof v === "string" && v.trim() !== "") { const n = Number(v); return Number.isFinite(n) ? n : NaN; }
  return NaN;
};
const fill = (template: string, vars: Record<string, string | number>) =>
  String(template).replace(/\{\{\s*(\w+)\s*\}\}/g, (all, k: string) => (k in vars ? String(vars[k]) : all));

/** The count sentence alone, or null when the page has no name, no positive count or no date. */
export function hiringCountSentence(input: HiringLineInput): string | null {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const n = num(input.openN);
  const lang = input.lang || "en";
  const date = input.countedOn ? fmtDate(input.countedOn, { lng: lang }) : "";
  if (!name || !(n > 0) || !date) return null;
  const nText = fmtCount(n, { lng: lang, floor: !!input.floor });
  const boards = num(input.boards);
  if (boards > 1) return fill(HIRING_LINE_COPY.countPooled, { name, n: nText, boards, date });
  return fill(n === 1 && !input.floor ? HIRING_LINE_COPY.countOne : HIRING_LINE_COPY.countOther, { name, n: nText, date });
}

/**
 * The growth sentence (with its label), or null. Null for unknown, for a row
 * missing either count or either day, and on a pooled page. Never a negative:
 * "no-growth" prints the bar it did not reach and both counts.
 */
export function hiringGrowthSentence(input: HiringLineInput): string | null {
  const g = input.growth;
  if (!g || !g.row) return null;
  if (num(input.boards) > 1) return null;
  const verdict = g.verdict === "grew" || g.verdict === "no-growth" ? g.verdict : "unknown";
  if (verdict === "unknown") return null;
  const r = g.row;
  const a = num(r.baseline_served);
  const b = num(r.latest_served);
  const lang = input.lang || "en";
  const d1 = r.baseline_day ? fmtDate(r.baseline_day, { lng: lang }) : "";
  const d2 = r.latest_day ? fmtDate(r.latest_day, { lng: lang }) : "";
  if (!Number.isFinite(a) || !Number.isFinite(b) || !d1 || !d2) return null;
  const figures = { a: fmtCount(a, { lng: lang }), b: fmtCount(b, { lng: lang }), d1, d2 };
  if (verdict === "grew") {
    const rate = num(r.rate);
    if (!Number.isFinite(rate)) return null;
    return `${fill(HIRING_LINE_GROWTH_COPY.grew, { ...figures, pct: Math.round(rate * 100) })} ${HIRING_LINE_GROWTH_COPY.label}`;
  }
  const minRate = Number.isFinite(num(input.minRatePct)) ? num(input.minRatePct) : HIRING_LINE_GROWTH_MIN_RATE_PCT;
  return `${fill(HIRING_LINE_GROWTH_COPY.none, { ...figures, minRate })} ${HIRING_LINE_GROWTH_COPY.label}`;
}

/** The whole answer: the count sentence, then the growth sentence when there is one. Null with no count sentence. */
export function hiringLine(input: HiringLineInput): string | null {
  const head = hiringCountSentence(input);
  if (!head) return null;
  const growth = hiringGrowthSentence(input);
  return growth ? `${head} ${growth}` : head;
}

/** get_company_growth's rows keyed by their OWN company_token, so a page reads only its token's row. */
export function growthRowsByToken(rows: unknown): Map<string, HiringLineGrowthRow> {
  const out = new Map<string, HiringLineGrowthRow>();
  if (!Array.isArray(rows)) return out;
  for (const r of rows as HiringLineGrowthRow[]) {
    if (r && typeof r.company_token === "string" && r.company_token) out.set(r.company_token, r);
  }
  return out;
}
