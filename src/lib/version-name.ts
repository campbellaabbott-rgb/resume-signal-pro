/**
 * A SAVED SCAN'S NAME AS A RÉSUMÉ VERSION (account round 3, 2026-12-19).
 *
 * Its own label, or its field and date in the page's language ("Salud · 12
 * dic 2026"). It fell back to the English word "resume", printed the field's
 * raw slug ("data_science" as "data science") and an English date on every
 * page.
 */
import { date as fmtDate } from "@/lib/format";

type TFn = (key: string, fallback: string) => string;

/** The scan's field in the page's language (the scan report's own labels), or null without one. */
export const industryName = (industry: string | null | undefined, t: TFn): string | null =>
  industry ? t(`analysisResults.enum.industry.${industry}`, industry.replace(/_/g, " ")) : null;

export const versionName = (s: { label: string | null; industry: string | null; created_at: string }, t: TFn, lng: string): string =>
  s.label ?? `${industryName(s.industry, t) ?? t("accountPage.matchingScan", "scan")} · ${fmtDate(s.created_at, { lng })}`;
