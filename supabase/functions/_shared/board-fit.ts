// ONE POSTING, ONE SCORE, WHEREVER IT IS SHOWN (MATCH-04, MATCH-11).
//
// The board badge (job-fit) read the first 20,000 characters with 40 terms
// and the posting's stated minimum years; the tracker (application-fit) read
// 60 terms and no minimum. On the offline corpus
// (src/test/fixtures/cv-matching-corpus.ts) twelve pairs got two tiers, each
// a posting stating eight or more years: a nurse-manager posting a new
// graduate could not get was Possible on the board, Strong in the tracker.
// Both now take the board's score from here.
//
// THE SCORE IS THE BOARD'S, UNCHANGED. Both scorers also read the
// equal-opportunity paragraph and the benefits list as the job, so
// "veteran", "dental", "life insurance" and "benefits" came back as skills
// to add. Scoring the posting with those sentences taken out was tried
// first, and it ranked more pairs worse than it fixed: with the boilerplate
// terms gone from the 40-term window, terms further down the dictionary took
// their slots ('clients' and 'federal' made an accountant a Possible for a
// therapist posting), and the tiers' thresholds were set on the old counts.
// On the 1,160 labelled real postings of free-scan-wave-corpora/recheck-_source,
// times 13 résumés, 121 pairs main ranked right were ranked worse and 107 it
// ranked wrong were fixed (the review of 2026-11-28, by the rule of
// src/test/the-board-and-the-tracker-give-one-posting-one-tier.test.ts).
// So the number (pct, totalRecognized, coverage, precision
// and reach) is computeFit on the unstripped window exactly as main's board
// computes it, and a stripped score waits for the fit-score round, which
// recalibrates the thresholds (measured again in
// bug-reconcile-2026-11-19/fit-digest-chips-only-2026-11-29.json).
//
// THE CHIPS NAME ONLY THE JOB. matched and missing (the board's "Add to
// compete" chips and "you match" terms, the tracker's gap list) keep only the
// score's own terms that the posting states outside its equal-opportunity,
// benefits, privacy and agency-notice sentences, which the filter the posting
// terms use takes out (_shared/self-apply.ts; sentences are judged, never
// words). So a chip is always a term the score counts, and none is a term
// that only reached the window because a benefits word left it. On 1,828
// real postings, every term this drops but two sat in one of those
// sentences; the record is
// bug-reconcile-2026-11-19/fit-digest-boilerplate-corpus-2026-11-28.json.
//
// The window is cut before anything is read, so a caller holding only the
// first 20,000 characters (the tracker stores that much) gets exactly what
// the board gets. A null minimum is no demotion, as on the board.
import { computeFit, scanResume, type FitResult, type ResumeScan } from "./fit-score.ts";
import { withoutBoilerplate } from "./self-apply.ts";

/** The part of a description the scorer reads: job-board's and job-fit's bound. */
export const BOARD_FIT_DESC_CHARS = 20_000;

/** How many of the posting's terms are compared: the board's number. */
export const BOARD_FIT_TERMS = 40;

// fit-score.ts's own word-bounded, case-blind test for one term, which it
// does not export. Only the score's own terms (at most 40) are asked, so this
// costs a few dozen tests on the kept text, not a second walk of the
// dictionary. src/test/an-equal-opportunity-or-benefits-paragraph-is-never-a-skill-to-add.test.ts
// holds it equal to computeFit's own reading on the 35 reviewed real postings.
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const TERM_RE = new Map<string, RegExp>();
const statesTerm = (lower: string, term: string): boolean => {
  let re = TERM_RE.get(term);
  if (!re) {
    re = new RegExp(`(^|[^a-z0-9])${escapeRegex(term)}([^a-z0-9]|$)`, "i");
    TERM_RE.set(term, re);
  }
  return re.test(lower);
};

/**
 * One stored posting against one résumé (its text, or a scan made once for a
 * batch), the same way on every surface. `minYears` is the posting's own
 * stated minimum (job_board_postings.min_years), or null.
 */
export function scoreBoardPosting(
  description: string,
  resume: string | ResumeScan,
  minYears: number | null = null,
): FitResult {
  const window = String(description ?? "").slice(0, BOARD_FIT_DESC_CHARS);
  const stated = typeof minYears === "number" && Number.isFinite(minYears) ? minYears : null;
  const scan = typeof resume === "string" ? scanResume(resume) : resume;
  const score = computeFit(window, scan, BOARD_FIT_TERMS, stated);
  if (score.matched.length === 0 && score.missing.length === 0) return score;
  const job = withoutBoilerplate(window).toLowerCase();
  const inJob = (t: string) => statesTerm(job, t);
  return { ...score, matched: score.matched.filter(inJob), missing: score.missing.filter(inJob) };
}
