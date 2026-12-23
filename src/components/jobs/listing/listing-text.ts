/**
 * The few sentences every listing component builds the same way, so the card,
 * the pane and the page cannot word one fact two ways. Pure functions over a
 * `t` — no hooks — so a test can call them directly.
 */
import type { TFunction } from "i18next";
import { possessive } from "@/lib/company-display";
import { ago as fmtAgo, date as fmtDate } from "@/lib/format";
import { listingAge, listingSource, readerTimeZone } from "@/lib/listing/age";
import { systemLabel } from "@/lib/listing/apply-url";
import type { ListingJob } from "@/lib/listing/types";
import type { PayBasisKey } from "@/lib/listing/pay";

/**
 * "46 min ago" / "just now", through the site's one formatter (format.ago),
 * or null for a stamp we cannot read or one in the future: a missing read
 * time is never dressed up as a weaker one.
 */
export function agoText(iso: string | null | undefined, lng: string, now?: Date): string | null {
  if (typeof iso !== "string") return null;
  const at = Date.parse(iso);
  const nowMs = (now ?? new Date()).getTime();
  if (!Number.isFinite(at) || at > nowMs) return null;
  return fmtAgo(iso, { lng, now: nowMs }) || null;
}

/** "/hr", "/yr" … the period suffix of our annual estimate and of a stated basis. */
export function periodSuffix(t: TFunction, period: PayBasisKey): string {
  const fallback: Record<PayBasisKey, string> = { hour: "/hr", day: "/day", week: "/wk", month: "/mo", year: "/yr" };
  return t(`listing.period.${period}`, fallback[period]);
}

/**
 * The card's age clause: only for an employer-stated date from a system that
 * does not move it. Counted in the reader's own day (NB-22): `timeZone` is the
 * reader's zone unless a caller names another, so a posting made this evening
 * does not read "1 day ago" to the person reading it this evening. null is no
 * zone at all: the UTC count.
 */
export function cardAgeText(t: TFunction, job: Pick<ListingJob, "id" | "source" | "postedAt">, now?: Date, timeZone: string | null = readerTimeZone() ?? null): string | null {
  const age = listingAge(job, now, timeZone ?? undefined);
  if (age.kind !== "dated") return null;
  return age.days === 0
    ? t("listing.card.postedToday", "posted today")
    : t("listing.card.postedDaysAgo", {
        count: age.days,
        defaultValue_one: "posted {{count}} day ago",
        defaultValue_other: "posted {{count}} days ago",
      });
}

/**
 * The pane's and page's Posted row: dated, re-dated (hedged) or undated — never
 * a first-seen date. The day is the one the card's age counts from (NB-22):
 * the reader's local date of a full timestamp, the employer's own calendar
 * date for a date-only stamp. null is no zone at all: the UTC day.
 */
export function postedFactText(t: TFunction, job: Pick<ListingJob, "id" | "source" | "postedAt" | "firstPostedAt">, lng: string, now?: Date, timeZone: string | null = readerTimeZone() ?? null): string {
  const age = listingAge(job, now, timeZone ?? undefined);
  if (age.kind === "undated") return t("listing.facts.postedUndated", "The employer's system states no posting date");
  const date = fmtDate(age.day, { lng });
  if (age.kind === "dated") return t("listing.facts.postedDated", { defaultValue: "{{date}}, as the employer's system states it", date });
  // A re-post (Paylocity, UKG): the posting page's own first date, beside the feed's newer one. The 30-day window still reads the feed's.
  const first = typeof job.firstPostedAt === "string" ? job.firstPostedAt.slice(0, 10) : "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(first) && first < age.day) {
    return t("ingestParsers.reposted.postedFact", { defaultValue: "First posted {{first}}, re-posted {{date}}, as the employer's system states them", first: fmtDate(first, { lng }), date });
  }
  const system = systemLabel(listingSource(job));
  return system
    ? t("listing.facts.postedRedated", { defaultValue: "Feed date {{date}}; {{system}} can move this date when a posting is edited, so it may be older", date, system })
    : t("listing.facts.postedRedatedPlain", { defaultValue: "Feed date {{date}}; this hiring system can move this date when a posting is edited, so it may be older", date });
}

/** "Apply on Acme's site" — the possessive is the shared helper's (Domino's stays Domino's). */
export function applyLabel(t: TFunction, employer: string): string {
  return employer
    ? t("listing.actions.apply", { defaultValue: "Apply on {{employerPossessive}} site", employer, employerPossessive: possessive(employer) })
    : t("listing.actions.applyPlain", "Apply on the employer's site");
}
