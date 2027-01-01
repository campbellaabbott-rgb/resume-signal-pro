// The served /hiring-trends strings (indexes round 4): what the bake's caller
// hands the figure builder as P.trendsCopy. Bake guards that slice the builder
// out of scripts/prerender-seo.mjs pass it, as the real caller does, so they
// read the English page a crawler gets.
import en from "@/i18n/locales/en.json";

export const TRENDS_EN = (en as unknown as { hiringTrends: Record<string, string> }).hiringTrends;
/** A builder payload with the served English copy, unless the payload names its own. */
export const withTrendsCopy = <P,>(p: P): P => (p && typeof p === "object" && !("trendsCopy" in (p as object)) ? { trendsCopy: TRENDS_EN, ...(p as object) } as P : p);
