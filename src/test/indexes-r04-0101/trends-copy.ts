// The served /hiring-trends strings (indexes round 4): what the bake's caller
// hands the figure builder as P.trendsCopy. Bake guards that slice the builder
// out of scripts/prerender-seo.mjs pass it, as the real caller does, so they
// read the English page a crawler gets.
//
// Indexes round 5: the same for /ghost-job-index and /entry-level-index --
// P.indexCopy (the English bundle), P.indexLocale, and the sources line, the
// systems summary and the re-check hours the caller hands in.
import en from "@/i18n/locales/en.json";
import { SERVING_SOURCE_LIST, servingSourceSummary } from "@/config/ats-vendors";
import { VERIFY_ON_VIEW_AFTER_HOURS } from "@/lib/seo/source-copy";

export const TRENDS_EN = (en as unknown as { hiringTrends: Record<string, string> }).hiringTrends;
/** The caller's served-English inputs for the two index pages (indexes round 5). */
export const INDEX_EN = {
  indexCopy: en as unknown as Record<string, unknown>,
  indexLocale: "en-US",
  sourceList: SERVING_SOURCE_LIST,
  sourceSummary: servingSourceSummary(),
  recheckHours: VERIFY_ON_VIEW_AFTER_HOURS,
};
/** A builder payload with the served English copy, unless the payload names its own. */
export const withTrendsCopy = <P,>(p: P): P => {
  if (!p || typeof p !== "object") return p;
  const o = p as Record<string, unknown>;
  return { ...("trendsCopy" in o ? {} : { trendsCopy: TRENDS_EN }), ...("indexCopy" in o ? {} : INDEX_EN), ...o } as P;
};
