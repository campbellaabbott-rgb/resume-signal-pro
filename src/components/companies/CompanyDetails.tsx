/**
 * "MORE ABOUT <COMPANY>": the per-employer reads the company page makes,
 * asked only when a reader opens one card (its own lazy chunk), so the
 * directory never pays for them in bulk.
 *
 *   How fast roles come down   get_company_fill_curve for the one board,
 *                              through hiringRecordGate, the gate every
 *                              surface that prints the record uses: the
 *                              median prints only where the gate allows it,
 *                              and "fewer than half within 30 days" only where
 *                              its own gate does. Anything else prints one
 *                              plain "we don't state a pace" line.
 *   Public records             the newest qualifying layoff filing the card
 *                              already holds, in the board's own sentence.
 *   H-1B wages                 the employer's filed LCA wages (US Department
 *                              of Labor), or nothing.
 *   Perks                      the perk reader's audited rows, or nothing.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { hiringRecordGate, type HiringRecordRow } from "@/lib/hiring-record-gate";
import { count as fmtCount } from "@/lib/format";
import { useCompanyProfileLink } from "@/lib/seo/lander-manifest";
import { LayoffFilingLine, type LayoffFiling } from "@/components/jobs/LayoffFilingLine";
import { EmployerLcaFiledWagesLine } from "@/components/jobs/LcaFiledWagesLine";
import { CompanyPerks } from "@/components/jobs/CompanyPerks";
import { Skeleton } from "@/components/ui/skeleton";

type Rpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data?: unknown; error?: unknown } | undefined>;
const rpc: Rpc = (fn, args) => (supabase as unknown as { rpc: Rpc }).rpc(fn, args);

/** The curve's cohort: roles the employer dated in the trailing 90 days (get_company_fill_curve). */
export const PACE_COHORT_DAYS = 90;
/** The thirty-day horizon the "fewer than half" bound is read at. */
export const PACE_HORIZON_DAYS = 30;
/** A median at or under two weeks is said as "apply soon". */
export const APPLY_SOON_DAYS = 14;

export type Pace =
  | { kind: "median"; days: number }
  | { kind: "slow" }
  | { kind: "none" };

/** What the card may say about pace, from one curve row, through the gate. */
export function paceOf(row: (HiringRecordRow & { median_days_to_fill?: unknown }) | null | undefined): Pace {
  if (!row) return { kind: "none" };
  const gate = hiringRecordGate(row);
  const median = typeof row.median_days_to_fill === "number" ? row.median_days_to_fill : Number(row.median_days_to_fill);
  if (gate.median.ok && row.median_censored !== true && Number.isFinite(median) && median > 0) return { kind: "median", days: Math.round(median) };
  if (gate.neverHalf.ok) return { kind: "slow" };
  return { kind: "none" };
}

function usePace(token: string): Pace | undefined {
  const [pace, setPace] = useState<Pace | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    setPace(undefined);
    (async () => {
      try {
        const res = await rpc("get_company_fill_curve", { p_tokens: [token] });
        if (cancelled) return;
        const rows = !res || res.error || !Array.isArray(res.data) ? [] : (res.data as Array<HiringRecordRow & { company_token?: string }>);
        setPace(paceOf(rows.find((r) => r?.company_token === token) ?? null));
      } catch {
        if (!cancelled) setPace({ kind: "none" });
      }
    })();
    return () => { cancelled = true; };
  }, [token]);
  return pace;
}

export default function CompanyDetails({ token, name, layoff }: { token: string; name: string; layoff: LayoffFiling | null }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";
  const pace = usePace(token);
  const profile = useCompanyProfileLink();
  const page = profile(token);

  return (
    <div className="space-y-4 text-sm" data-directory-details={token}>
      <section aria-label={t("companyProfile.directory.paceTitle", "How fast roles come down")}>
        <h4 className="text-meta font-semibold text-foreground">{t("companyProfile.directory.paceTitle", "How fast roles come down")}</h4>
        {pace === undefined ? (
          <Skeleton className="mt-1 h-4 w-2/3" />
        ) : pace.kind === "median" ? (
          <>
            <p className="mt-1 text-foreground" data-directory-pace="median">
              {t("companyProfile.directory.paceMedian", "Half of the roles we watched here were taken down by day {{n}}.", { n: fmtCount(pace.days, { lng: lang }) })}
              {pace.days <= APPLY_SOON_DAYS ? ` ${t("companyProfile.directory.paceSoon", "Roles here come down quickly, so apply soon.")}` : ""}
            </p>
            <p className="mt-0.5 text-xs text-subtle-foreground">
              {t("companyProfile.directory.paceBasis", "From roles the employer dated in the last {{days}} days, by its own post dates. A role taken down is not always a hire.", { days: fmtCount(PACE_COHORT_DAYS, { lng: lang }) })}
            </p>
          </>
        ) : pace.kind === "slow" ? (
          <>
            <p className="mt-1 text-foreground" data-directory-pace="slow">
              {t("companyProfile.directory.paceSlow", "Fewer than half of its roles come down within {{days}} days.", { days: fmtCount(PACE_HORIZON_DAYS, { lng: lang }) })}
            </p>
            <p className="mt-0.5 text-xs text-subtle-foreground">
              {t("companyProfile.directory.paceBasis", "From roles the employer dated in the last {{days}} days, by its own post dates. A role taken down is not always a hire.", { days: fmtCount(PACE_COHORT_DAYS, { lng: lang }) })}
            </p>
          </>
        ) : (
          <p className="mt-1 text-muted-foreground" data-directory-pace="none">
            {t("companyProfile.directory.paceNone", "We don't state a pace for this board yet.")}
          </p>
        )}
      </section>

      {layoff ? (
        <section aria-label={t("companyProfile.records.title", "Public records")}>
          <h4 className="mb-3 text-meta font-semibold text-foreground">{t("companyProfile.records.title", "Public records")}</h4>
          <LayoffFilingLine row={layoff} country={null} />
        </section>
      ) : null}

      <EmployerLcaFiledWagesLine companyToken={token} companyName={name} />
      <CompanyPerks companyToken={token} />

      <p>
        <Link to={page.href} rel={page.rel} className="font-medium text-primary underline decoration-primary/50 underline-offset-2 hover:decoration-primary">
          {t("companyProfile.directory.fullProfile", "Open the full company page")}
        </Link>
      </p>
    </div>
  );
}
