/**
 * THE BOARD'S FACTS BESIDE EACH TRACKER ROW (account, 2026-12-19).
 *
 * One compact line under a tracked application: when we checked its posting,
 * that the employer states no posting date (when it does, the lifecycle line
 * above already prints the age), "Actively hiring" when the board's own
 * verdict is positive, a layoff filing on record in the display window with
 * its source link, and the pay the saved posting states. What each fact is
 * and why it may print lives in lib/tracker-intel.
 *
 * READS. useTrackerIntel makes two batched reads per page load for every
 * employer on the tracker at once, never one per row: get_company_growth (kept
 * for this tab for 30 minutes, so a return to the page asks nothing) and
 * get_employer_layoff_filings (LayoffFilingLine's own hook). The fill curve
 * the verdict also needs is the one Account.tsx already reads for the row
 * chips, handed in. Every read is additive: a failed one prints nothing.
 */
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Activity, Clock, Coins, CalendarOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { dateTime as fmtDateTime } from "@/lib/format";
import { LayoffFilingChip, useEmployerLayoffFilings, type LayoffFiling } from "@/components/jobs/LayoffFilingLine";
import { hasIntel, rowIntel, trackerTokens, type HiringVerdictFn, type IntelRow } from "@/lib/tracker-intel";
import type { FillCurve } from "@/lib/board-job";

const GROWTH_CACHE_MS = 30 * 60 * 1000;
type GrowthAnswer = { verdict: string } | null;
/** Per tab, across mounts: token -> the growth verdict and when it was read. */
const growthCache = new Map<string, { at: number; row: GrowthAnswer }>();
export function clearTrackerIntelCache() { growthCache.clear(); }

type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<{ data?: unknown; error?: unknown } | undefined>;

/** The growth verdicts for these tokens: one batched read for the ones not cached. */
export function useGrowthVerdicts(tokens: string[]): (tok: string) => GrowthAnswer | undefined {
  const key = tokens.join("\n");
  const [, setTick] = useState(0);
  useEffect(() => {
    const now = Date.now();
    const ask = tokens.filter((tok) => {
      const hit = growthCache.get(tok);
      return !hit || now - hit.at > GROWTH_CACHE_MS;
    });
    if (ask.length === 0) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await (supabase as unknown as { rpc: Rpc }).rpc("get_company_growth", { p_tokens: ask });
        if (res?.error || !Array.isArray(res?.data)) return;
        const at = Date.now();
        // Every token asked is answered; one with no row is unknown, cached as such.
        for (const tok of ask) growthCache.set(tok, { at, row: null });
        for (const raw of res.data as Array<{ company_token?: unknown; verdict?: unknown }>) {
          if (typeof raw?.company_token === "string" && typeof raw.verdict === "string") {
            growthCache.set(raw.company_token, { at, row: { verdict: raw.verdict } });
          }
        }
        if (!cancelled) setTick((n) => n + 1);
      } catch { /* additive: nothing prints */ }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (tok) => growthCache.get(tok)?.row ?? undefined;
}

export interface TrackerIntel {
  curveOf: (tok: string) => Partial<FillCurve> | undefined;
  growthOf: (tok: string) => GrowthAnswer | undefined;
  layoffOf: (tok?: string | null) => LayoffFiling | null | undefined;
  /** The board page's verdict, handed in by the page (a component cannot import it). */
  verdict: HiringVerdictFn;
}

/** The page's one set of employer reads for the whole tracker. */
export function useTrackerIntel(
  rows: ReadonlyArray<Pick<IntelRow, "job_id">>,
  curves: Record<string, unknown>,
  verdict: HiringVerdictFn,
): TrackerIntel {
  const tokens = useMemo(() => trackerTokens(rows), [rows]);
  const growthOf = useGrowthVerdicts(tokens);
  const layoffOf = useEmployerLayoffFilings(tokens);
  const curveOf = (tok: string) => curves[tok] as Partial<FillCurve> | undefined;
  return { curveOf, growthOf, layoffOf, verdict };
}

export function TrackerRowIntel({ app, intel }: { app: IntelRow; intel: TrackerIntel }) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const info = rowIntel(app, intel.curveOf, (tok) => intel.growthOf(tok) ?? null, intel.verdict);
  const filing = info.token ? intel.layoffOf(info.token) : undefined;
  if (!hasIntel(info, !!filing)) return null;
  const item = "inline-flex items-center gap-1 whitespace-nowrap";
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground" data-testid="tracker-intel">
      {info.checkedAt && (
        <span
          className={item}
          data-intel="checked"
          title={t("accountView.intelCheckedTip", "When this page last asked our job board's records about this posting. The board itself re-reads each employer's hiring system through the day.")}
        >
          <Clock className="w-3 h-3 shrink-0" />
          {t("accountView.intelChecked", "Checked {{when}}", { when: fmtDateTime(info.checkedAt, { lng }) })}
        </span>
      )}
      {info.ageUnstated && (
        <span className={item} data-intel="age-unstated">
          <CalendarOff className="w-3 h-3 shrink-0" />
          {t("accountView.intelAgeUnstated", "Posting date not given by the employer")}
        </span>
      )}
      {info.activelyHiring && (
        <span
          className={`${item} font-medium text-success`}
          data-intel="actively-hiring"
          title={t("accountView.intelHiringTip", "From this employer's own job board, as our board reads it: roles we watched come down and stay down over the last 90 days, or more roles listed than a week earlier. A role coming down is not proof of a hire.")}
        >
          <Activity className="w-3 h-3 shrink-0" />
          {t("accountView.intelHiring", "Actively hiring")}
        </span>
      )}
      {filing && <span data-intel="layoff"><LayoffFilingChip row={filing} /></span>}
      {info.pay && (
        <span className={`${item} text-foreground`} data-intel="pay">
          <Coins className="w-3 h-3 shrink-0" />
          {t("accountView.intelPay", "Pay stated in the posting: {{pay}}", { pay: info.pay })}
        </span>
      )}
    </p>
  );
}
