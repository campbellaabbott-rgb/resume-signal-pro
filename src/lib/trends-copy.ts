/**
 * HOW /hiring-trends WRITES ITS NUMBERS AND DATES IN THE READER'S LANGUAGE
 * (indexes round 4, 2027-01-01). The owner asked for the page to be fully
 * translated; numbers, percentages and day names follow the reader's locale,
 * while every week stays a UTC week (Monday to Sunday, UTC).
 *
 * The bake's figure builder (scripts/prerender-seo.mjs) cannot import this
 * module (its guards evaluate the builder alone), so it carries a mirror of
 * each function; src/test/indexes-r04-0101 holds the two equal in all nine
 * locales.
 */

/** The Intl locale for an interface language. Bare "en" is US English, as the page always printed. */
export function trendsIntlLocale(lng: string | null | undefined): string {
  const l = typeof lng === "string" && lng.trim() ? lng.trim() : "en";
  return l === "en" ? "en-US" : l;
}

/** A count in the reader's locale; a dash when it is not a number. */
export function trendsNumber(n: unknown, locale: string): string {
  return typeof n === "number" && Number.isFinite(n) ? n.toLocaleString(locale) : "—";
}

/** A whole percentage in the reader's locale ("41%", "41 %"). Signed: "+2%", "−41%" (a true minus). */
export function trendsPercent(n: number, locale: string, signed = false): string {
  const s = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0, ...(signed ? { signDisplay: "exceptZero" as const } : {}) }).format(n / 100);
  return s.replace(/-/g, "\u2212");
}

/** A UTC day as the reader's locale writes a short date: "Dec 21", "21. Dez.", "21 dic". */
export function trendsUtcDay(ms: number, locale: string, withYear = false): string {
  return new Date(ms).toLocaleDateString(locale, { month: "short", day: "numeric", timeZone: "UTC", ...(withYear ? { year: "numeric" as const } : {}) });
}
