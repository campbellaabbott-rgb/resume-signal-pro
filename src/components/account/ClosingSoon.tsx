/**
 * HOW FAST THIS EMPLOYER MOVES, ON THE ACCOUNT PAGE (2026-12-19).
 *
 *  - CloseWindowLine: one line under a Saved tracker row or a Jobs-for-you
 *    row, from lib/closing-window's employerPace: "Toast takes down about 1 in
 *    4 of its postings within 14 days — this one is 6 days old." or "Most of
 *    Stripe's postings stay up past a month — no rush, but don't wait for it.",
 *    with its basis in the line's title. Nothing otherwise.
 *  - useFillCurves: one batched get_company_fill_curve read for tokens the
 *    page does not already hold (Jobs for you, followed companies), kept for
 *    this tab for 30 minutes, with a 15-second clock. A failed read prints
 *    nothing and offers Try again (CurvesFailedLine).
 *
 * The median window line, the "Apply this week" marker and the Closing soon
 * strip are gone: the median was censored for 46 of 47 employers read.
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Hourglass } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { withTimeout } from "@/lib/account-reads";
import { employerPace, type WindowCurve } from "@/lib/closing-window";

const CURVE_CACHE_MS = 30 * 60 * 1000;
/** The fill-curve read's own cap on tokens per call. */
const CURVE_TOKEN_CAP = 50;
const curveCache = new Map<string, { at: number; row: WindowCurve | null }>();
export function clearFillCurveCache() { curveCache.clear(); }

type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<{ data?: unknown; error?: unknown } | undefined>;

export interface FillCurves {
  /** undefined until answered; null when the employer has no curve. */
  curveOf: (tok: string) => WindowCurve | null | undefined;
  /** The last read failed or timed out; nothing is printed from it. */
  failed: boolean;
  /** Asks again for the tokens not yet answered. Never called on its own. */
  retry: () => void;
}

/**
 * Fill curves for these tokens: one batched read for those not cached, with a
 * 15-second clock. A failed read prints nothing and offers Try again; it is
 * never retried on its own. An answer that lands after the tokens changed, or
 * after the card left the page, is still cached (it is true of those
 * employers) but sets no state.
 */
export function useFillCurves(tokens: ReadonlyArray<string>): FillCurves {
  const uniq = [...new Set(tokens.filter((x) => typeof x === "string" && x.length > 0))].slice(0, CURVE_TOKEN_CAP);
  const key = uniq.join("\n");
  const [, setTick] = useState(0);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const now = Date.now();
    const ask = uniq.filter((tok) => {
      const hit = curveCache.get(tok);
      return !hit || now - hit.at > CURVE_CACHE_MS;
    });
    setFailed(false);
    if (ask.length === 0) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await withTimeout((supabase as unknown as { rpc: Rpc }).rpc("get_company_fill_curve", { p_tokens: ask }));
        if (res?.error || !Array.isArray(res?.data)) { if (!cancelled) setFailed(true); return; }
        const at = Date.now();
        for (const tok of ask) curveCache.set(tok, { at, row: null });
        for (const raw of res.data as Array<WindowCurve & { company_token?: unknown }>) {
          if (typeof raw?.company_token === "string") curveCache.set(raw.company_token, { at, row: raw });
        }
        if (!cancelled) setTick((n) => n + 1);
      } catch { if (!cancelled) setFailed(true); }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);
  return { curveOf: (tok) => curveCache.get(tok)?.row, failed, retry: () => setAttempt((n) => n + 1) };
}

/** The line a card shows when the closing windows could not be read: says so, with Try again. */
export function CurvesFailedLine({ onRetry, what = "windows" }: { onRetry: () => void; what?: "windows" | "hiring" }) {
  const { t } = useTranslation();
  return (
    <p className="mt-2 text-xs text-muted-foreground" role="status" data-curves-failed>
      {what === "hiring"
        ? t("accountView.curvesFailedHiring", "We couldn't read these employers' hiring records just now.")
        : t("accountView.curvesFailed", "We couldn't read how long these employers' postings usually stay up.")}{" "}
      <button type="button" onClick={onRetry} className="font-semibold text-primary hover:underline">{t("accountView.jfyRetry", "Try again")}</button>
    </p>
  );
}

/**
 * The employer's pace for one posting. `age` is whole days since the
 * employer's own posted date, or null when it gave none. Renders nothing when
 * the record does not support a line.
 */
export function CloseWindowLine({ company, age, curve }: { company: string; age: number | null; curve: WindowCurve | null | undefined }) {
  const { t } = useTranslation();
  const pace = employerPace(curve, age);
  if (!pace) return null;
  const basis = t("accountView.paceBasis", "Over {{m}} postings {{company}} dated itself, last {{days}} days.", { m: pace.sample, company, days: pace.days });
  const line = pace.kind === "fast"
    ? (pace.age === 0
      ? t("accountView.paceFastToday", "{{company}} takes down about 1 in {{n}} of its postings within 14 days — this one was posted today.", { company, n: pace.oneIn })
      : t("accountView.paceFast", "{{company}} takes down about 1 in {{n}} of its postings within 14 days — this one is {{count}} days old.", { company, n: pace.oneIn, count: pace.age }))
    : t("accountView.paceSlow", "Most of {{company}}'s postings stay up past a month — no rush, but don't wait for it.", { company });
  return (
    <p className="mt-1 flex items-start gap-1 text-xs text-muted-foreground" data-testid="close-window" data-pace={pace.kind} title={basis}>
      <Hourglass className="w-3 h-3 mt-0.5 shrink-0" />
      <span>{line} <span className="sr-only">{basis}</span></span>
    </p>
  );
}
