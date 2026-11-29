// ONE POSTING, ONE SCORE, WHEREVER IT IS SHOWN (MATCH-04, MATCH-11).
//
// The board badge (job-fit) read the first 20,000 characters with 40 terms
// and the posting's stated minimum years; the tracker (application-fit) read
// 60 terms and no minimum. On the offline corpus
// (src/test/fixtures/cv-matching-corpus.ts) twelve pairs got two tiers, each
// a posting stating eight or more years: a nurse-manager posting a new
// graduate could not get was Possible on the board, Strong in the tracker.
//
// Both also read the equal-opportunity paragraph and the benefits list as
// the job, so "veteran", "dental", "life insurance" and "benefits" came back
// as skills to add. Those sentences are taken out first, with the filter the
// posting terms use (_shared/self-apply.ts): sentences are judged, never
// words. On 1,828 real postings (free-scan-wave-corpora/recheck-_source),
// 677 lose a term, and every lost term but two sat in an equal-opportunity,
// benefits, privacy or agency-notice sentence; the record, the two and the
// tier moves are in bug-reconcile-2026-11-19/fit-digest-boilerplate-corpus-2026-11-28.json.
//
// The window is cut before the filter runs, so a caller holding only the
// first 20,000 characters (the tracker stores that much) scores exactly what
// the board scores. A null minimum is no demotion, as on the board.
import { computeFit, type FitResult, type ResumeScan } from "./fit-score.ts";
import { withoutBoilerplate } from "./self-apply.ts";

/** The part of a description the scorer reads: job-board's and job-fit's bound. */
export const BOARD_FIT_DESC_CHARS = 20_000;

/** How many of the posting's terms are compared: the board's number. */
export const BOARD_FIT_TERMS = 40;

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
  return computeFit(withoutBoilerplate(window), resume, BOARD_FIT_TERMS, stated);
}
