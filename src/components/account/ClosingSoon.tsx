/**
 * APPLY BEFORE IT CLOSES, ON THE ACCOUNT PAGE (2026-12-19).
 *
 * Three pieces, one rule (lib/closing-window): an employer's usual window is
 * its fill median from the closure log, stated with its sample, and a
 * posting's age is the employer's own date.
 *
 *  - CloseWindowLine: one line under a Saved tracker row or a Jobs-for-you
 *    row, "Half of Acme's postings are taken down within 12 days ...", with
 *    the "Apply this week" marker when the posting is past or near it.
 *  - ClosingSoonStrip: at the top of the tracker, the Saved rows past or near
 *    their employer's window, most urgent first.
 *  - useFillCurves: one batched get_company_fill_curve read for tokens the
 *    page does not already hold (Jobs for you, followed companies), kept for
 *    this tab for 30 minutes, with a 15-second clock. A failed read prints no
 *    window and offers Try again (CurvesFailedLine).
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlarmClock, ExternalLink, Hourglass } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { withTimeout } from "@/lib/account-reads";
import { applyThisWeek, closeWindow, closingSoon, urgency, type ClosingRow, type CloseWindow, type WindowCurve } from "@/lib/closing-window";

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

/** "Half of Acme's postings ..." with its sample, and the coverage caveat where it applies. */
function windowSentence(t: ReturnType<typeof useTranslation>["t"], company: string, win: CloseWindow): string {
  const base = t("accountView.closeWindow", "Half of {{company}}'s postings are taken down, and not put back up, within {{count}} days: measured over {{m}} postings {{company}} dated itself.", { company, count: win.days, m: win.sample });
  return win.coverage === "qualified"
    ? `${base} ${t("accountView.closeWindowQualified", "Many of its postings carry no date, so this speaks for the ones that do.")}`
    : base;
}

export function ApplyThisWeekMarker() {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-warning/10 px-2 py-0.5 text-xs font-semibold text-warning whitespace-nowrap" data-apply-this-week>
      <AlarmClock className="w-3 h-3 shrink-0" />
      {t("accountView.applyThisWeek", "Apply this week")}
    </span>
  );
}

/**
 * The window line for one posting. `age` is whole days since the employer's
 * own posted date, or null when it gave none. Renders nothing without a
 * stated window.
 */
export function CloseWindowLine({ company, age, curve, sayUnstated = true }: { company: string; age: number | null; curve: WindowCurve | null | undefined; sayUnstated?: boolean }) {
  const { t } = useTranslation();
  const win = closeWindow(curve);
  if (!win) return null;
  const u = urgency(win, age);
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground" data-testid="close-window" data-urgency={u ?? "unknown"}>
      {applyThisWeek(u) && <ApplyThisWeekMarker />}
      <span className="inline-flex items-start gap-1">
        <Hourglass className="w-3 h-3 mt-0.5 shrink-0" />
        <span>
          {typeof age === "number"
            ? `${age === 0 ? t("accountView.closeAgeToday", "Posted today.") : t("accountView.closeAge", "Posted {{count}} days ago.", { count: age })} `
            : sayUnstated ? `${t("accountView.closeAgeUnstated", "The employer gives no posting date.")} ` : ""}
          {windowSentence(t, company, win)}
        </span>
      </span>
    </p>
  );
}

/** The Saved rows past or near their employer's window, most urgent first; nothing when none are. */
export function ClosingSoonStrip<R extends ClosingRow>({ rows, curveOf }: { rows: ReadonlyArray<R>; curveOf: (tok: string) => WindowCurve | null | undefined }) {
  const { t } = useTranslation();
  const entries = closingSoon(rows, curveOf);
  if (entries.length === 0) return null;
  return (
    <section className="rounded-xl border border-warning/30 bg-warning/5 p-3 mb-3" data-testid="closing-soon" aria-labelledby="closing-soon-title">
      <h3 id="closing-soon-title" className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
        <AlarmClock className="w-4 h-4 text-warning shrink-0" />
        {t("accountView.closingSoonTitle", "Closing soon at these employers")}
      </h3>
      <p className="text-xs text-muted-foreground mt-0.5 mb-2">
        {t("accountView.closingSoonSub", "Saved jobs as old as, or nearly as old as, the time this employer's postings usually stay up. From the postings we watched come down, aged by the employer's own date.")}
      </p>
      <ol className="space-y-2">
        {entries.map(({ row, age, win, urgency: u }) => (
          <li key={row.id} className="rounded-lg border border-border bg-card px-3 py-2" data-closing-row={row.id}>
            <div className="flex flex-wrap items-center gap-2">
              <p className="min-w-0 flex-1 text-sm font-medium text-foreground">
                {row.role ? t("accountView.closingSoonRow", "{{role}} at {{company}}", { role: row.role, company: row.company }) : row.company}
              </p>
              {row.apply_url && (
                <a href={row.apply_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90">
                  {t("accountPage.doApplyNow", "Apply now")} <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {u === "past"
                ? t("accountView.closingSoonPast", "Posted {{count}} days ago; half of {{company}}'s postings are down by day {{n}}.", { count: age, company: row.company, n: win.days })
                : t("accountView.closingSoonNear", "Posted {{age}} days ago; half of {{company}}'s postings are down by day {{n}}, {{count}} days from now.", { age, company: row.company, n: win.days, count: win.days - age })}
              {" "}
              {t("accountView.closingSoonSample", "From {{m}} postings it dated itself.", { m: win.sample })}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
