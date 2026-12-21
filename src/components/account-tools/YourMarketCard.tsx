/**
 * YOUR MARKET (account, 2026-12-19: "a platform that helps people get jobs").
 *
 * What the live postings for the matching résumé's occupation and place say,
 * from one sample of the board (lib/market-sample): how many match, who is
 * hiring most for it, the pay the postings STATE, the remote / hybrid /
 * on-site split of the postings that say, and the requirement terms they name
 * most, marked when the résumé already names one and hinted "add this if it's
 * true" when it does not. Every figure says what it was counted from; a figure
 * from too few rows is replaced by that count, never printed.
 *
 * Kept for this tab for 30 minutes per résumé, like Jobs for you, so a reload
 * reads nothing again. No AI call and nothing written.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BarChart3, Check, Loader2, Plus } from "lucide-react";
import { fetchMarket, MarketError, type MarketSummary } from "@/lib/market-sample";
import { ToolBoundary } from "@/components/account-tools/ToolBoundary";
import { resumeFingerprint } from "@/lib/gap-report";
import { searchToQuery } from "@/lib/job-search-params";
import { count as fmtCount, dateTime as fmtDateTime, money as fmtMoney, percent as fmtPercent } from "@/lib/format";

export const MARKET_CACHE_MS = 30 * 60 * 1000;
const cacheKey = (text: string) => `rb:your-market:${resumeFingerprint(text)}`;

export function readMarketCache(text: string, now = Date.now()): MarketSummary | null {
  try {
    const raw = sessionStorage.getItem(cacheKey(text));
    if (!raw) return null;
    const v = JSON.parse(raw) as { at: number; summary: MarketSummary };
    if (!v || typeof v.at !== "number" || now - v.at > MARKET_CACHE_MS) return null;
    return v.summary;
  } catch { return null; }
}
function writeMarketCache(text: string, summary: MarketSummary) {
  // A sample whose terms could not be read is not kept: Try again must ask again.
  if (summary.termsUnavailable === "failed") return;
  try { sessionStorage.setItem(cacheKey(text), JSON.stringify({ at: Date.now(), summary })); } catch { /* full or private */ }
}

export interface YourMarketCardProps {
  /** The résumé matching uses (pasted, pinned or latest scan); null when the account has none. */
  resumeText: string | null;
  /** The scan's industry, for the field fallback when no occupation can be read. */
  industry: string | null;
}

/** The card inside its own error boundary: a throw shows "couldn't load — Try again", never a blank page. */
export function YourMarketCard(props: YourMarketCardProps) {
  return <ToolBoundary tool="your-market"><YourMarketCardBody {...props} /></ToolBoundary>;
}

type Failure = { kind: "budget" | "timeout" | "failed"; resetAt: string | null };

function YourMarketCardBody({ resumeText, industry }: YourMarketCardProps) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const text = (resumeText ?? "").trim();
  const [summary, setSummary] = useState<MarketSummary | null>(null);
  const [failed, setFailed] = useState<Failure | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (text.length < 100) { setSummary(null); setFailed(null); return; }
    // An answer for another résumé, an earlier attempt, or an unmounted card is dropped.
    let cancelled = false;
    const cached = attempt === 0 ? readMarketCache(text) : null;
    if (cached) { setSummary(cached); setFailed(null); return; }
    setSummary(null);
    setFailed(null);
    fetchMarket(text, industry).then(
      (s) => { if (!cancelled) { setSummary(s); writeMarketCache(text, s); } },
      (e) => {
        if (cancelled) return;
        setFailed(e instanceof MarketError ? { kind: e.kind, resetAt: e.resetAt } : { kind: "failed", resetAt: null });
      },
    );
    return () => { cancelled = true; };
  }, [text, industry, attempt]);

  const shell = (children: ReactNode) => (
    <section id="your-market" data-testid="your-market" className="rounded-2xl border border-border bg-card p-4 sm:p-5 mb-6 scroll-mt-28">
      <div className="flex items-center gap-2 mb-1">
        <BarChart3 className="w-4 h-4 text-primary shrink-0" />
        <h2 className="font-semibold text-foreground text-sm">{t("accountTools.mktTitle", "Your market")}</h2>
      </div>
      {children}
    </section>
  );

  if (text.length < 100) {
    return shell(<p className="text-sm text-muted-foreground">{t("accountTools.mktNoResume", "Add your résumé to see who is hiring for your role, what they pay and what they ask for.")}</p>);
  }
  const retry = () => setAttempt((a) => a + 1);
  if (failed) {
    // A spent reading allowance says when it resets, and offers Try again only
    // once that time has passed: before it, a retry could only be refused again.
    const budget = failed.kind === "budget";
    const resetFuture = failed.resetAt && Date.parse(failed.resetAt) > Date.now() ? failed.resetAt : null;
    return shell(
      <div role="status" className="py-1" data-mkt-failure={failed.kind}>
        <p className="text-sm text-muted-foreground mb-2">
          {budget
            ? (resetFuture
              ? t("accountTools.mktBudget", "You've used the job board's reading allowance for now. It resets {{when}}.", { when: fmtDateTime(resetFuture, { lng }) })
              : t("accountTools.mktBudgetSoon", "You've used the job board's reading allowance for now. It resets shortly."))
            : failed.kind === "timeout"
              ? t("accountTools.mktTimeout", "The job board is slow to answer right now.")
              : t("accountTools.mktError", "The job board didn't answer just now.")}
        </p>
        {(!budget || !resetFuture) && (
          <button type="button" onClick={retry} className="min-h-9 text-xs font-semibold text-primary hover:underline">
            {t("accountTools.mktRetry", "Try again")}
          </button>
        )}
      </div>,
    );
  }
  if (!summary) {
    return shell(
      <p role="status" className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin" />
        {t("accountTools.mktLoading", "Reading live postings for your résumé…")}
      </p>,
    );
  }

  const r = summary.retrieval;
  const sub = r.by === "resume"
    ? (r.place
      ? (r.place.kind === "remote"
        ? t("accountTools.mktSubRemote", "Remote {{role}} postings in {{place}}", { role: r.role, place: r.place.label })
        : r.place.widenedFrom
          ? t("accountTools.mktSubWidened", "Few {{role}} postings in {{city}} right now, so these are from all of {{place}}", { role: r.role, city: r.place.widenedFrom, place: r.place.label })
        : t("accountTools.mktSubNear", "{{role}} postings near {{place}}", { role: r.role, place: r.place.label }))
      : t("accountTools.mktSubRole", "{{role}} postings", { role: r.role }))
    : t("accountTools.mktSubField", "Postings in your field: we couldn't read a job title from your résumé.");

  if (summary.sampled === 0 && !summary.search) {
    return shell(<p className="text-sm text-muted-foreground" data-mkt="no-search">{t("accountTools.mktNoSearch", "We couldn't read a job title or a field from your résumé, so there's no market to show yet. Put your job title near the top.")}</p>);
  }
  if (summary.sampled === 0) {
    return shell(
      <>
        <p className="text-xs text-muted-foreground mb-2">{sub}</p>
        <p className="text-sm text-muted-foreground">{t("accountTools.mktEmpty", "No live postings for this search right now. New ones arrive through the day.")}</p>
      </>,
    );
  }

  const n = summary.sampled;
  const heading = "text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5";
  const note = "text-xs text-muted-foreground";
  const pct = (k: number, of: number) => fmtPercent(k / of, { lng });
  const m = (v: number) => fmtMoney(v, summary.pay?.currency ?? "USD", { compact: true, lng });

  return shell(
    <>
      <p className="text-xs text-muted-foreground mb-3">{sub}</p>
      {summary.live && (
        <p className="text-lg font-semibold text-foreground" data-mkt="live">
          {summary.live.atLeast
            ? t("accountTools.mktLiveAtLeast", "At least {{n}} live postings match", { n: fmtCount(summary.live.n, { lng }) })
            : t("accountTools.mktLive", "{{n}} live postings match", { n: fmtCount(summary.live.n, { lng }) })}
        </p>
      )}
      <p className={`${note} mb-4`} data-mkt="sample">
        {t("accountTools.mktSample", "From a sample of {{n}} postings, read {{when}}.", { n: fmtCount(n, { lng }), when: fmtDateTime(summary.at, { lng }) })}
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        {/* "HIRING MOST" NEEDS A SECOND POSTING (walk 2026-12-19, round 4): from
            nine or thirty-one postings the list was five employers at "1 in the
            sample", a ranking of ties that said nothing. An employer is listed
            with two or more; with none, the heading goes too. */}
        {summary.employers.some((e) => e.n >= 2) && (
          <div data-mkt="employers">
            <h3 className={heading}>{t("accountTools.mktEmployersTitle", "Hiring most for it")}</h3>
            <ul className="space-y-1">
              {summary.employers.filter((e) => e.n >= 2).map((e) => (
                <li key={e.company} className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate text-foreground">{e.company}</span>
                  <span className="shrink-0 tabular-nums text-xs text-muted-foreground">{t("accountTools.mktEmployerCount", "{{n}} in the sample", { n: fmtCount(e.n, { lng }) })}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div data-mkt="pay">
          <h3 className={heading}>{t("accountTools.mktPayTitle", "Pay these postings state")}</h3>
          {summary.pay ? (
            <>
              <p className="text-sm font-medium text-foreground">{t("accountTools.mktPayRange", "Most fall between {{low}} and {{high}} a year.", { low: m(summary.pay.midLow), high: m(summary.pay.midHigh) })}</p>
              <p className={note}>{t("accountTools.mktPayFull", "Lowest to highest stated: {{low}} to {{high}}.", { low: m(summary.pay.low), high: m(summary.pay.high) })}</p>
              <p className={note}>{t("accountTools.mktPayBasis", "From the {{n}} of {{total}} postings that state pay in {{currency}}.", { n: fmtCount(summary.pay.stated, { lng }), total: fmtCount(n, { lng }), currency: summary.pay.currency })}</p>
            </>
          ) : summary.payStated > 0 ? (
            <p className={note}>{t("accountTools.mktPayTooFew", "Only {{n}} of {{total}} postings state pay: too few to give a range.", { n: fmtCount(summary.payStated, { lng }), total: fmtCount(n, { lng }) })}</p>
          ) : (
            <p className={note}>{t("accountTools.mktPayNone", "None of these postings states pay.")}</p>
          )}
          {/* The pay figures read only postings at the résumé's own level; say how many were set aside. */}
          {/* Only beside a range: with "too few to give a range" there are no
              figures to have set anything aside from (walk 2026-12-19). */}
          {summary.pay && (summary.payLevel?.leftOut ?? 0) > 0 && (
            <p className={note} data-mkt="pay-level-left-out">{t("accountTools.mktPayLevelLeftOut", { count: summary.payLevel?.leftOut ?? 0, n: fmtCount(summary.payLevel?.leftOut ?? 0, { lng }), defaultValue: "Set aside from these pay figures: {{n}} postings at a different level from your experience." })}</p>
          )}
        </div>

        <div data-mkt="modes">
          <h3 className={heading}>{t("accountTools.mktModeTitle", "Remote, hybrid or on-site")}</h3>
          {summary.modeFiltered ? (
            <p className={note}>{t("accountTools.mktModeFiltered", "This search is for remote roles, so every posting here is remote.")}</p>
          ) : summary.modes ? (
            <>
              <ul className="space-y-1.5">
                {(["remote", "hybrid", "onsite"] as const).map((k) => {
                  const v = summary.modes![k];
                  const label = k === "remote" ? t("accountTools.mktModeRemote", "Remote") : k === "hybrid" ? t("accountTools.mktModeHybrid", "Hybrid") : t("accountTools.mktModeOnsite", "On-site");
                  return (
                    <li key={k} className="text-sm">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-foreground">{label}</span>
                        <span className="tabular-nums text-xs text-muted-foreground">{pct(v, summary.modes!.stated)}</span>
                      </div>
                      <div className="mt-0.5 h-1.5 rounded-full bg-muted" aria-hidden="true">
                        <div className="h-1.5 rounded-full bg-primary" style={{ width: `${Math.round((v / summary.modes!.stated) * 100)}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
              <p className={`${note} mt-1.5`}>{t("accountTools.mktModeBasis", "From the {{n}} of {{total}} postings that say.", { n: fmtCount(summary.modes.stated, { lng }), total: fmtCount(n, { lng }) })}</p>
            </>
          ) : summary.modeStated === 0 ? (
            <p className={note}>{t("accountTools.mktModeNone", "None of these postings says whether the work is remote, hybrid or on-site.")}</p>
          ) : (
            <p className={note}>{t("accountTools.mktModeTooFew", "Only {{n}} of {{total}} postings say whether the work is remote: too few to split.", { n: fmtCount(summary.modeStated, { lng }), total: fmtCount(n, { lng }) })}</p>
          )}
        </div>

        <div data-mkt="terms" className="sm:col-span-2">
          <h3 className={heading}>{t("accountTools.mktTermsTitle", "What these postings ask for")}</h3>
          {summary.terms === null ? (
            <p className={note}>
              {summary.termsUnavailable === "limit"
                ? (summary.fitWindow === "24h"
                  ? t("accountTools.mktTermsLimitDay", "The fit-scoring allowance is used up for now, so what these postings ask for isn't shown. It comes back within a day.")
                  : t("accountTools.mktTermsLimit", "The fit-scoring allowance is used up for now, so what these postings ask for isn't shown. It comes back within the hour."))
                : t("accountTools.mktTermsFailed", "We couldn't read what these postings ask for just now.")}
              {summary.termsUnavailable === "failed" && (
                <>{" "}<button type="button" onClick={retry} className="font-semibold text-primary hover:underline">{t("accountTools.mktRetry", "Try again")}</button></>
              )}
            </p>
          ) : summary.terms.top.length === 0 ? (
            <p className={note}>{t("accountTools.mktTermsTooFew", "Too few of these postings had text we could read to rank what they ask for.")}</p>
          ) : (
            <>
              <ul className="grid gap-1.5 sm:grid-cols-2">
                {summary.terms.top.map((term) => (
                  <li key={term.term} className="flex items-center justify-between gap-2 rounded-lg border border-border px-2.5 py-1.5 text-sm" data-in-resume={term.inResume ? "yes" : "no"}>
                    <span className="min-w-0">
                      <span className="block font-medium text-foreground">{term.term}</span>
                      {term.inResume ? (
                        <span className="inline-flex items-center gap-1 text-xs text-success"><Check className="w-3 h-3" />{t("accountTools.mktTermHave", "On your résumé")}</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-warning"><Plus className="w-3 h-3" />{t("accountTools.mktTermAdd", "Add this if it's true")}</span>
                      )}
                    </span>
                    <span className="shrink-0 tabular-nums text-xs text-muted-foreground">
                      {t("accountTools.mktTermCount", "{{n}} of {{total}}", { n: fmtCount(term.postings, { lng }), total: fmtCount(summary.terms!.read, { lng }) })}
                    </span>
                  </li>
                ))}
              </ul>
              <p className={`${note} mt-1.5`}>{t("accountTools.mktTermsBasis", "How many of the {{n}} postings we could read name each one, at least.", { n: fmtCount(summary.terms.read, { lng }) })}</p>
              {summary.termsUnavailable && (
                <p className="text-xs text-warning mt-1">{t("accountTools.mktTermsPartial", "Read from part of the sample: the fit-scoring allowance ran out.")}</p>
              )}
            </>
          )}
        </div>
      </div>

      {summary.search && (
        <Link to={searchToQuery(summary.search)} className="mt-4 inline-flex min-h-10 items-center justify-center rounded-lg border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted">
          {t("accountTools.mktSeeAll", "See them on the board")}
        </Link>
      )}
    </>,
  );
}
