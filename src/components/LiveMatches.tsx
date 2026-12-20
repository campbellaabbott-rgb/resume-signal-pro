// Live openings inside the scan report: the board's top matches for THIS
// resume — SEARCHED for by the occupation the resume names, then fit-ranked by
// the same deterministic scorer the report's numbers come from. Zero AI cost —
// one fit-terms call, one list query, a few twenty-id fit-batch calls. The
// free scan's output stops at "here's your score" for everyone else; ours ends
// with jobs you can act on today.
//
// The card says which of those two things happened. When the resume names no
// occupation we can resolve, the rows are the industry bucket's and the
// heading stops claiming they match this resume.

import { useEffect, useState } from "react";
import { displaySalary } from "@/lib/salary-display";
import { accentFor } from "@/lib/category-accent";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, Briefcase, ExternalLink, Loader2 } from "lucide-react";
import { findResumeMatches, type MatchRetrieval, type ResumeMatch } from "@/lib/resume-matches";
import type { JobSearchParams } from "@/lib/job-search-params";
import { rolesForIndustry } from "@/data/roles";
import { roundedFloor } from "@/hooks/use-board-totals";
import { count as fmtCount } from "@/lib/format";
import { SCAN_INDUSTRY_TO_CATEGORY } from "@/lib/job-board-categories";
import { useAuth } from "@/contexts/AuthContext";
import { JobAlertSignup, type JobAlertParams } from "@/components/jobs/JobAlertSignup";

type MatchJob = ResumeMatch;
type Retrieval = MatchRetrieval;

/**
 * ONE PIPELINE FOR BOTH SURFACES (2026-12-19). This card used to carry its
 * own copy of the retrieval: it searched the résumé's whole state and sank
 * out-of-reach titles by the 0.6 penalty alone, so a Columbus, OH nurse saw
 * Dayton and Beachwood first and a nine-year engineer saw "Early Career"
 * roles, while the account's Jobs for you had already learned the city and
 * the level. The steps (fit-terms; the résumé's city, then its state, then
 * remote in the same country; the field only when the résumé's own search
 * finds nothing; job-fit in batches of twenty; out-of-reach titles below
 * every title in reach; the top few re-verified) now live once, in
 * lib/resume-matches findResumeMatches, and this card renders its answer.
 *
 * WHERE THE ROWS ON SCREEN CAME FROM, and therefore what the card may claim:
 * `resume`, the board was searched for the occupation THIS résumé names, and
 * the heading may say the openings match it; `industry`, the rows are the
 * field's, scored against the résumé but not found by it, and the copy says
 * exactly that (`readRole`: the résumé named an occupation the board had
 * nothing for).
 */
export { cardPlaceFrom, seniorityOff, SENIORITY_DEMOTION, type CardPlace, type PlaceFilter } from "@/lib/card-place";

/** The scan report shows five; Jobs for you shows six. */
const SHOWN = 5;

export function LiveMatches({ resumeText, industry }: { resumeText: string; industry: string }) {
  const { t } = useTranslation();
  const { session, loading: authLoading } = useAuth();
  // NO EXTRA REQUEST FOR THE NUMBER. This component already calls the board;
  // its list response carries `total`, so the CTAs below read the count from a
  // round trip that was happening anyway. Adding useBoardTotals here would have
  // put a second board call on the free-report page — a hot path — to state a
  // figure the first call already returned.
  const [boardTotal, setBoardTotal] = useState<number | null>(null);
  const [matches, setMatches] = useState<MatchJob[] | null>(null);
  const [failed, setFailed] = useState(false);
  // Candidates no scorer call answered for. Distinct from `failed` (the board
  // itself did not answer): the list arrived, the scorer did not. Shown as the
  // same "could not be scored just now" note the board page uses — never as a
  // list of unscored rows under a "fit-ranked" heading.
  const [fitFailedCount, setFitFailedCount] = useState(0);
  // THE ALLOWANCE, NAMED (S14X-294): job-fit's 429 carries its limit and its
  // window. It is not "usually temporary", and pressing again inside the
  // window is refused again, so no Try again is offered for it.
  const [fitLimit, setFitLimit] = useState<{ limit: number | null; window: "1h" | "24h"; message: string | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  // null until the retrieval above has answered — the window in which the card
  // shows a spinner and claims nothing about any posting.
  const [retrieval, setRetrieval] = useState<Retrieval | null>(null);
  // The board search the rows came from (findResumeMatches' `search`): the
  // email alert below watches its place, so the mail matches the card.
  const [searched, setSearched] = useState<JobSearchParams | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // THE RÉSUMÉ IS ASKED FIRST, AND THE INDUSTRY IS THE FALLBACK — never
        // the other way round; the claim is derived from the query actually
        // sent (findResumeMatches' `retrieval`), so it cannot outlive it.
        const r = await findResumeMatches(resumeText, industry, { top: SHOWN });
        if (cancelled) return;
        // Zero is a failed read, not a total: leaving it null keeps the CTAs on
        // their count-free copy rather than publishing "0 verified openings".
        setBoardTotal(r.boardTotal);
        setRetrieval(r.retrieval);
        setSearched(r.search);
        // A row no scorer call answered for is never shown as ranked: it is
        // counted (fitFailed) and the note below says so, with Try again.
        setFitFailedCount(r.fitFailed);
        setFitLimit(r.fitLimit);
        setMatches(r.matches);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [industry, attempt]);

  // Same retry the board page offers: a scoring failure is a transient
  // (measured live, a batch that failed scored 60/60 on retry), and saying so
  // is the difference between a blip and "this feature does nothing".
  const retry = () => {
    setMatches(null);
    setFitFailedCount(0);
    setFitLimit(null);
    // The retry re-runs the retrieval too, so the claim is re-earned rather
    // than carried over from the attempt that failed.
    setRetrieval(null);
    setSearched(null);
    setAttempt((a) => a + 1);
  };

  // On a BOARD failure (the list itself, or the daily fit-ranking rate limit
  // a heavy user can genuinely hit) the MATCHES go quietly absent — but the
  // board handoff must survive: it makes no per-posting claims, and losing
  // the report's strongest next step over a hiccup is a worse failure. An
  // empty list with unscored candidates is NOT this case: the reader is told
  // below what could not be scored, with a way to try again.
  if (failed || (matches !== null && matches.length === 0 && fitFailedCount === 0)) {
    return (
      <div className="mb-4">
        <Link
          to="/jobs"
          className="flex items-center justify-center gap-2 w-full rounded-xl bg-gradient-to-r from-primary via-primary to-blue-500 text-primary-foreground font-bold px-5 py-3.5 shadow-lg shadow-primary/25 hover:shadow-xl hover:shadow-primary/35 active:scale-[0.99] transition-all"
        >
          {/* DERIVED, AND INTERPOLATED. A literal here is a claim frozen when it
              was typed: this said "600,000+ verified openings", which is the
              TRACKED total under the SERVABLE noun. The number is a parameter so
              a translated copy cannot bake a stale one in either. */}
          {boardTotal
            ? t("freeResults.matches.openBoardFallbackLive", "Open the live job board — {{n}}+ openings live now, ranked against your resume", { n: fmtCount(roundedFloor(boardTotal)) })
            : t("freeResults.matches.openBoardFallbackPlain", "Open the live job board — live openings, ranked against your resume")}
          <ArrowRight className="w-4 h-4 shrink-0" />
        </Link>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-primary/25 bg-primary/5 p-5 mb-4">
      {/* THE HEADING IS A CLAIM ABOUT THE RETRIEVAL, NOT A CONSTANT. It read
          "matching this resume" over rows retrieved for the industry bucket's
          first canonical title — a pharmacist's report, headed that way, over
          Registered Nurse openings. Three states, and only one of them says
          the openings match this résumé:
            · still retrieving — the card claims nothing and shows a spinner;
            · retrieved BY the résumé — the occupation it names is quoted, so
              the reader can see the query and disagree with it;
            · retrieved by the industry — said plainly: scored against this
              résumé, not found by it. */}
      <div className="flex items-center gap-2 mb-1">
        <Briefcase className="w-4 h-4 text-primary" />
        <h3 className="font-bold text-foreground">
          {retrieval === null
            ? t("freeResults.matches.titleSearching", "Finding live openings for this resume")
            : retrieval.by === "resume"
              ? t("freeResults.matches.title", "Live openings matching this resume")
              : t("freeResults.matches.titleIndustry", "Live openings in your field")}
        </h3>
      </div>
      <p className="text-xs text-muted-foreground mb-3">
        {retrieval === null
          ? t("freeResults.matches.subtitle", "Ranked by the same deterministic fit scoring as your report — from live company job boards, re-read through the day against each employer's own feed.")
          : retrieval.by === "resume"
            ? (retrieval.place
              ? (retrieval.place.kind === "remote"
                ? t("boardUi.matchesSearchedRemote", "Searched live company job boards for remote {{role}} roles in {{place}} — the occupation and place this résumé names — then ranked by the same deterministic fit scoring as your report.", { role: retrieval.role, place: retrieval.place.label })
                // The résumé's city held too few: the rows are from its whole
                // state, and the card says so rather than calling them near it.
                : retrieval.place.widenedFrom
                  ? t("boardUi.matchesSearchedWidened", "Few {{role}} openings in {{city}} right now, so we searched all of {{place}} — the occupation and place this résumé names — then ranked by the same deterministic fit scoring as your report.", { role: retrieval.role, city: retrieval.place.widenedFrom, place: retrieval.place.label })
                  : t("boardUi.matchesSearchedNear", "Searched live company job boards for {{role}} near {{place}} — the occupation and place this résumé names — then ranked by the same deterministic fit scoring as your report.", { role: retrieval.role, place: retrieval.place.label }))
              : t("freeResults.matches.subtitleSearched", "Searched live company job boards for {{role}} — the occupation this resume names — then ranked by the same deterministic fit scoring as your report.", { role: retrieval.role }))
            : retrieval.readRole
              ? t("boardUi.matchesNoneForRole", "We found no live openings for {{role}} right now, so these are openings in your field — scored against your résumé, not found by it.", { role: retrieval.readRole })
              : t("freeResults.matches.subtitleIndustry", "We couldn't read a job title from this resume, so these are current openings in your field — scored against your resume, not found by it. Search the board yourself to narrow them.")}
      </p>

      {matches === null ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground py-3">
          <Loader2 className="w-4 h-4 animate-spin" />
          {t("freeResults.matches.loading", "Ranking live openings against your resume…")}
        </div>
      ) : (
        <>
          {matches.length > 0 && (
            <ul className="space-y-2 mb-3">
              {matches.map((m) => (
                <li key={m.id} style={{ borderLeft: `3px solid ${accentFor(m.category)}` }} className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-card px-3 py-2">
                  <div className="flex-1 min-w-[200px]">
                    <p className="text-sm font-medium text-foreground leading-snug">{m.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {m.company}
                      {m.location ? ` · ${m.location}` : ""}
                      {m.salary ? <span className="text-success font-medium" title={m.salary}> · {displaySalary(m.salary)}</span> : null}
                    </p>
                  </div>
                  {typeof m.fit === "number" && (
                    <span className={`text-[11px] px-2 py-0.5 rounded-full font-bold shrink-0 ${m.fit >= 20 ? "bg-success/10 text-success" : m.fit >= 10 ? "bg-warning/10 text-warning" : "bg-muted text-muted-foreground"}`}>
                      {t("jobsPage.fitBadge", "fit {{pct}}%", { pct: m.fit })}
                    </span>
                  )}
                  <a
                    href={m.applyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-primary hover:underline shrink-0"
                  >
                    {t("freeResults.matches.apply", "Apply")}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </li>
              ))}
            </ul>
          )}
          {/* A SCORING FAILURE IS RETRYABLE, AND SAYING SO IS THE DIFFERENCE
              BETWEEN A BLIP AND "THIS FEATURE DOES NOTHING". Same copy, same
              button as the board page: the reader learns what was not scored
              and can press again, instead of reading five unranked rows as
              their matches — or concluding the product is broken. */}
          {fitFailedCount > 0 && fitLimit && (
            <p className="text-[11px] text-warning mb-3" data-fit-limited="">
              {fitLimit.limit !== null
                ? (fitLimit.window === "24h"
                  ? t("boardUi.fitLimitedDay", "Daily fit-scoring allowance of {{limit}} reached; it resets 24 hours after the first scored call. Postings without a score here have not been scored yet.", { limit: fitLimit.limit })
                  : t("boardUi.fitLimitedHour", "Hourly fit-scoring allowance of {{limit}} reached; it resets an hour after the first scored call. Postings without a score here have not been scored yet.", { limit: fitLimit.limit }))
                : (fitLimit.message ?? t("boardUi.fitLimitedPlain", "The fit-scoring allowance is used up for now. Postings without a score here have not been scored yet."))}
            </p>
          )}
          {fitFailedCount > 0 && !fitLimit && (
            <p className="text-[11px] text-warning mb-3">
              {t("jobsPage.fitFailedNote", "{{n}} postings could not be scored just now — this is usually temporary.", { n: fitFailedCount })}{" "}
              <button
                type="button"
                onClick={retry}
                className="underline hover:text-foreground"
              >
                {t("jobsPage.fitRetry", "Try again")}
              </button>
            </p>
          )}
          {/* The flywheel moment: the scan just finished and the board already
              knows this resume — For-you mode auto-enables on arrival. Make the
              handoff a destination, not a footnote link. */}
          <Link
            to="/jobs"
            className="flex items-center justify-center gap-2 w-full rounded-xl bg-gradient-to-r from-primary via-primary to-blue-500 text-primary-foreground font-bold px-5 py-3.5 shadow-lg shadow-primary/25 hover:shadow-xl hover:shadow-primary/35 active:scale-[0.99] transition-all"
          >
            {t("freeResults.matches.openBoard", "Open your ranked board — every opening scored against this resume")}
            <ArrowRight className="w-4 h-4 shrink-0" />
          </Link>
          <p className="text-[11px] text-muted-foreground text-center mt-2">
            {boardTotal
              ? t("freeResults.matches.openBoardNoteLive", "{{n}}+ openings live now · save searches, watch companies, track applications", { n: fmtCount(roundedFloor(boardTotal)) })
              : t("freeResults.matches.openBoardNotePlain", "Live openings · save searches, watch companies, track applications")}
          </p>
          {/* THE SCAN'S MATCHES, BY EMAIL, NO ACCOUNT (owner, 2026-12-06: "a
              really good plg motion"). The reader just saw the openings for
              their résumé; most never come back for the next ones. The alert
              watches the SAME search the card ran: the occupation the résumé
              names when it was searched by it, else the field, else the
              industry's first title, so the mail never claims to match a
              résumé the search was not built from. The résumé itself is never
              sent: only that search. Signed-in readers save searches instead,
              and nothing shows until sign-in has settled. */}
          {!authLoading && !session && retrieval && (() => {
            const category = SCAN_INDUSTRY_TO_CATEGORY[industry];
            const q = retrieval.by === "resume" ? retrieval.role : category ? "" : (rolesForIndustry(industry)[0]?.title ?? "");
            if (!q && !category) return null;
            // THE PLACE THE CARD SEARCHED, TOO (account round 4, 2026-12-19):
            // the alert watched the occupation everywhere, so a Columbus, OH
            // nurse who saw Columbus openings was mailed Phoenix and Boston.
            // The city, state or remote-in-country the rows came from rides
            // with it; the job-alerts digest lists with the same filters.
            const where: JobAlertParams = {};
            if (searched?.location) where.location = searched.location;
            if (searched?.country) where.country = searched.country;
            if (searched?.workMode === "remote") where.workMode = "remote";
            const params: JobAlertParams = q ? { q, ...where } : { category, ...where };
            const label = q
              ? (where.location
                ? t("jobAlerts.labelSearchIn", "“{{q}}” jobs in {{place}}", { q: q.slice(0, 60), place: where.location })
                : where.workMode === "remote"
                  ? t("jobAlerts.labelRemote", "remote “{{q}}” jobs", { q: q.slice(0, 60) })
                  : t("jobAlerts.labelSearch", "“{{q}}” jobs", { q: q.slice(0, 60) }))
              : t("jobAlerts.labelField", "{{field}} jobs", { field: t(`jobsPage.categories.${category}`, category) });
            return (
              <JobAlertSignup
                className="mt-4"
                params={params}
                label={label}
                page={typeof window === "undefined" ? "/" : window.location.pathname}
                surface="scan"
              />
            );
          })()}
        </>
      )}
    </div>
  );
}
