// PAY, AS THE POSTINGS STATE IT, COUNTED AND DATED.
//
// From the company intel reader: the median of the bottom of each stated pay
// range, over the postings in one currency that state one -- printed only
// when at least PAY_MEDIAN_MIN_POSTINGS postings carry it (the plan's module
// bar), and named in plain words ("Typical bottom of the stated pay range")
// rather than "median stated salary floor". "Pay stated on k of n" prints
// only when the page has both numbers measured; today's readers return no
// such pair, so that line waits for one. Money and counts are formatted in
// the reader's language, and the line carries the time it was read.
//
// WHOSE POSTINGS (S14X-195). The intel reader pools every career site an
// employer runs on one hiring system, so on one site's page "median across
// 285 USD postings" counted more postings than the page serves (PwC US, 282).
// When the company lander judges the reader's counts pooled
// (IntelScopeContext, pooled-scope.ts), the line says the median covers the
// employer's whole hiring system.
//
// PAY STATED ON K OF N, FROM THE NEWEST ROLES (companies round 15). The line
// waited for a measured pair; the directory's facts reader
// (get_company_directory_facts, the reading /companies' tiles print) has one:
// of this board's newest dated open roles (at most DIRECTORY_READ_MAX), how
// many state pay, and the median stated yearly minimum and maximum over the
// roles stating it in the most common currency. The share prints over at
// least TILE_MIN_READ roles read and the range over at least PAY_RANGE_MIN_N
// roles, the tiles' own floors; zero is a reading and is said. Each line
// carries its count and the time it was read. An employer's several boards
// add their counts; their ranges are not added (medians do not add), as on
// the tiles. One pay figure: when the range prints, the intel reader's
// "typical bottom", a second median over a different set of postings, does
// not.
import { useContext } from "react";
import { useTranslation } from "react-i18next";
import type { CompanyIntel } from "@/components/jobs/CompanyIntelPanel";
import { PAY_RANGE_MIN_N, TILE_MIN_READ, type BoardFacts } from "@/components/companies/directory-model";
import { ago as fmtAgo, count as fmtCount, date as fmtDate, money as fmtMoney, percent as fmtPercent } from "@/lib/format";
import { tPlural } from "@/lib/company/plural";
import { ProfileSection } from "./parts";
import { IntelScopeContext } from "./pooled-scope";

/** The plan's bar: a pay figure needs at least this many postings stating pay (plan section 8, D7). */
export const PAY_MEDIAN_MIN_POSTINGS = 5;

/** The posted pay range: the median stated yearly minimum and maximum over `n` roles in one currency. */
export interface PayRange { currency: string; n: number; lo: number; hi: number }

/** A measured "pay stated on k of n" (of the newest dated open roles), when the page has one. */
export interface PayStated {
  k: number; n: number; asOf: string | null; range?: PayRange | null;
  /** Summed over this many boards (each read to its own newest roles), when more than one. */
  boards?: number;
}

export interface PayFacts {
  stated: PayStated | null;
  range: PayRange | null;
  floor: { amount: number; currency: string; m: number } | null;
  asOf: string | null;
}

const goodRange = (r: PayRange | null | undefined, k: number): PayRange | null =>
  r && /^[A-Z]{3}$/.test(r.currency) && Number.isFinite(r.n) && r.n >= PAY_RANGE_MIN_N && r.n <= k
    && Number.isFinite(r.lo) && Number.isFinite(r.hi) && r.lo > 0 && r.hi >= r.lo ? r : null;

/** The facts reader's answer for the page's boards (summed: sumFacts), as a pay reading, or null. */
export function payStatedFromFacts(f: BoardFacts | null | undefined): PayStated | null {
  if (!f || !f.readAt || typeof f.pay !== "number" || !Number.isFinite(f.read) || f.read < TILE_MIN_READ || f.pay < 0 || f.pay > f.read) return null;
  return { k: f.pay, n: f.read, asOf: f.readAt, range: goodRange(f.payRange, f.pay) };
}

/** What the pay section may print, or null for nothing at all. */
export function payFacts(intel: CompanyIntel | null | undefined, readAt: string | null, stated?: PayStated | null): PayFacts | null {
  const s = stated && Number.isFinite(stated.k) && Number.isFinite(stated.n) && stated.n > 0 && stated.k >= 0 && stated.k <= stated.n ? stated : null;
  const range = s ? goodRange(s.range, s.k) : null;
  const m = intel?.usd_n ?? 0;
  const floor = !range && intel && intel.median_usd_floor != null && intel.median_usd_floor > 0 && m >= PAY_MEDIAN_MIN_POSTINGS
    ? { amount: intel.median_usd_floor, currency: "USD", m }
    : null;
  if (!s && !floor) return null;
  return { stated: s, range, floor, asOf: s?.asOf ?? readAt };
}

export function PaySummary({ facts, headingLevel = 2 }: { facts: PayFacts | null; headingLevel?: 2 | 3 }) {
  const { t, i18n } = useTranslation();
  const pooled = useContext(IntelScopeContext) === "pooled";
  if (!facts) return null;
  const lang = i18n.language || "en";
  const when = facts.asOf ? fmtDate(facts.asOf, { lng: lang }) : null;
  const st = facts.stated;
  const n = st ? fmtCount(st.n, { lng: lang }) : "";
  const ago = st?.asOf ? fmtAgo(st.asOf, { lng: lang }) : "";
  // The meter's width and the figure are one rounded percent, so they never
  // disagree; and never 0% beside a role that states pay, nor 100% beside one
  // that does not (review L3).
  const raw = st ? Math.round((st.k / st.n) * 100) : 0;
  const pct = st && st.k > 0 && raw === 0 ? 1 : st && st.k < st.n && raw === 100 ? 99 : raw;
  const range = facts.range;
  return (
    <ProfileSection title={t("companyProfile.pay.title", "Pay")} headingLevel={headingLevel} data-company-pay="">
      {st && (
        <div data-pay-share="">
          <p className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold leading-none tabular-nums text-foreground" data-pay-share-value="">{fmtPercent(pct / 100, { lng: lang })}</span>
            <span className="text-sm text-muted-foreground">{t("companyProfile.directory.statPay", "state pay")}</span>
          </p>
          {/* The sentence below says it in words; the bar is its picture. */}
          <div aria-hidden="true" className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted" data-pay-meter="">
            <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-meta text-muted-foreground" data-pay-stated="">
            {st.boards && st.boards > 1
              // Each board is read to its own newest roles: the sum is not the employer's n newest (review M1).
              ? t("companyProfile.pay.statedNewestBoards", "Pay stated on {{k}} of the {{n}} newest dated open roles across its {{boards}} boards, read {{ago}}.", { k: fmtCount(st.k, { lng: lang }), n, boards: fmtCount(st.boards, { lng: lang }), ago })
              : t("companyProfile.pay.statedNewest", "Pay stated on {{k}} of its {{n}} newest dated open roles, read {{ago}}.", { k: fmtCount(st.k, { lng: lang }), n, ago })}
          </p>
        </div>
      )}
      {st && range && (
        <div className="border-t border-border pt-2" data-pay-range="">
          <p className="font-medium text-foreground">
            {range.lo === range.hi
              ? t("companyProfile.directory.linePayOne", "Posted pay about {{lo}} a year", { lo: fmtMoney(range.lo, range.currency, { lng: lang, compact: true }) })
              : t("companyProfile.directory.linePay", "Posted pay {{lo}}–{{hi}} a year", { lo: fmtMoney(range.lo, range.currency, { lng: lang, compact: true }), hi: fmtMoney(range.hi, range.currency, { lng: lang, compact: true }) })}
          </p>
          <p className="mt-1 text-xs text-subtle-foreground">
            {t("companyProfile.directory.linePayBasis", "The median stated annual minimum and the median stated annual maximum of {{k}} roles stating pay in {{currency}}, among its {{n}} newest dated open roles, read {{ago}}. Not an offer and not a typical salary.", { k: fmtCount(range.n, { lng: lang }), currency: range.currency, n, ago })}
          </p>
        </div>
      )}
      {facts.floor && (
        <p className="text-foreground" data-pay-floor={pooled ? "pooled" : ""}>
          {pooled
            ? tPlural(t, "companyProfile.pay.floorPooled", facts.floor.m, {
              amount: fmtMoney(Math.round(facts.floor.amount), facts.floor.currency, { lng: lang }),
              m: fmtCount(facts.floor.m, { lng: lang }),
              currency: facts.floor.currency,
            },
            "Typical bottom of the stated pay range: {{amount}} · median across {{m}} {{currency}} posting on this employer's whole hiring system",
            "Typical bottom of the stated pay range: {{amount}} · median across {{m}} {{currency}} postings on this employer's whole hiring system")
            : tPlural(t, "companyProfile.pay.floor", facts.floor.m, {
              amount: fmtMoney(Math.round(facts.floor.amount), facts.floor.currency, { lng: lang }),
              m: fmtCount(facts.floor.m, { lng: lang }),
              currency: facts.floor.currency,
            },
            "Typical bottom of the stated pay range: {{amount}} · median across {{m}} {{currency}} posting",
            "Typical bottom of the stated pay range: {{amount}} · median across {{m}} {{currency}} postings")}
          {when && !facts.stated ? <> · {t("companyProfile.pay.read", "read {{date}}", { date: when })}</> : null}
        </p>
      )}
      <p className="text-xs text-subtle-foreground">
        {t("companyProfile.pay.basis", "Yearly figures from the pay ranges their open postings state; postings that state no pay are not counted.")}
      </p>
    </ProfileSection>
  );
}
