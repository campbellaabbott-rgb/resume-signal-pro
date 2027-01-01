/**
 * WHAT HAPPENED TO THE POSTING AFTER YOU INTERVIEWED FOR IT.
 *
 * `job_board_closures` is the one asset a competitor cannot buy, scrape or
 * backfill: a takedown leaves no artifact anywhere, so reconstructing it means
 * having owned the fetch on the day the posting was up AND the day it vanished.
 * `get_application_lifecycle` already joins it to the tracker, and the account
 * already renders the result — "This posting closed by <date>".
 *
 * That sentence is worth the most at exactly one moment, and it is not the one
 * it is shown at. Two weeks after an interview, the candidate is refreshing
 * their inbox and has no information at all. The posting coming down is the
 * only observable event in that silence, and we are the only people who can see
 * it. Placed against the interview date it answers the question they actually
 * have: are they still looking?
 *
 * THE FOUR THINGS THIS MUST NOT SAY, each of which it would be easy to imply:
 *
 *  1. "You got the job." A closure is a takedown, not an outcome. It is
 *     consistent with somebody else being hired, the req being cancelled, and
 *     the budget being pulled. Every string below describes the POSTING.
 *  2. "They rejected you." Same evidence, opposite guess. Neither is ours.
 *  3. "The posting is still open" from an absence of closures. Employers on
 *     windowed or capped feeds log ZERO closures by design — `truncatedFetch`
 *     refuses to log them — so "no closure observed" is an artifact of the feed
 *     for those, never evidence about the employer. `not_observed` is a state
 *     with its own sentence, and it is never folded into "still standing".
 *  4. Anything at all when the dates cannot support it. A closure recorded
 *     BEFORE the interview date is either a rescheduled interview or a mistyped
 *     date, and reading it as "they closed it before meeting you" would be a
 *     confident answer built on a typo.
 *
 * Pure, and deliberately consumes what the tracker already has: the same
 * lifecycle RPC Account.tsx calls, no second query, no new definer function.
 * (107 of 121 definer functions in this project turned out to be anon-callable;
 * the cheapest one to secure is the one not written.)
 */

/** The tracker row's shape, as much of it as this needs. */
import { interviewDayMs } from "@/lib/interview-time";

export type TrackedApplication = {
  id: string;
  company: string;
  role?: string | null;
  status?: string | null;
  applied_at?: string | null;
  interview_at?: string | null;
  /** From get_application_lifecycle: came_down | came_down_relisted | still_standing | not_observed */
  lifecycle_outcome?: string | null;
  posting_closed_at?: string | null;
};

export type InterviewSignalKind =
  /** Came down after the interview and has not reappeared. The strongest one. */
  | "closed-after"
  /** Came down after the interview, and the same role went back up since. */
  | "relisted-after"
  /** Still on the board N days after the interview. */
  | "still-open"
  /** Gone from the board with no closure on record — we do not know. */
  | "not-observed"
  /** A closure stamped at or before the interview date. Reported, never read. */
  | "closed-before";

export type InterviewSignal = {
  kind: InterviewSignalKind;
  application: TrackedApplication;
  /** Days between the interview and the closure, or between then and now. */
  days: number;
  /** The closure date, when there is a measured one. Never invented. */
  closedAt: string | null;
};

const DAY = 86_400_000;

/** Stages where a saved interview date is history: the date stays on the row for its record, and is never announced as coming up. */
export const INTERVIEW_OFF: ReadonlySet<string> = new Set(["rejected", "no_response"]);

/**
 * A date, or null. Rejects anything unparseable rather than yielding NaN into
 * arithmetic, where it would silently become 0 days and read as "today".
 */
const at = (iso: string | null | undefined): number | null => {
  const t = Date.parse(String(iso ?? ""));
  return Number.isFinite(t) ? t : null;
};

/**
 * CALENDAR DAYS FROM TODAY TO THE INTERVIEW'S DATE, in the viewer's zone
 * (platform sweep L3-17). interview_at is a picked date stored as UTC
 * midnight; rounding the hours to it called tomorrow "Today" late in the day.
 * The date part is read at local midnight against today's local midnight;
 * rounding absorbs a daylight-saving hour. NaN for an unreadable date.
 */
export function calendarDaysUntil(iso: string, now: number | Date = Date.now()): number {
  // A value with a time of day (round 11) is read on its day in the viewer's zone.
  const day = interviewDayMs(iso);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return Math.round((day - today.getTime()) / DAY);
}

/**
 * WHAT THE TRACKER KNOWS ABOUT A POSTING NOW (S14X-198).
 *
 * The page asks get_application_lifecycle only about rows with no closure on
 * file, so on every load after the first a persisted closure comes back with
 * no outcome at all. Only a came_down closure with a measured date is ever
 * persisted (Account.tsx writes no other), so a held date with no answer is
 * that. Otherwise the measured outcome decides, and with neither the state is
 * "unknown": never "still standing" by default.
 */
export type TrackedPostingState = "came_down" | "came_down_relisted" | "still_standing" | "going_down" | "unknown" | (string & {});
const MEASURED: ReadonlySet<string> = new Set(["came_down", "came_down_relisted", "still_standing", "going_down"]);

export function trackedPostingState(a: Pick<TrackedApplication, "lifecycle_outcome" | "posting_closed_at">): TrackedPostingState {
  const outcome = String(a.lifecycle_outcome ?? "");
  if (MEASURED.has(outcome)) return outcome;
  if (at(a.posting_closed_at) !== null) return "came_down";
  return outcome || "unknown";
}

/** Today or later in the viewer's calendar: listed as upcoming, never as past. */
export const isUpcomingInterview = (iso: string | null | undefined, now: number | Date = Date.now()): boolean =>
  !!iso && calendarDaysUntil(iso, now) >= 0;

/**
 * Interviews that have already happened, with what the board did afterwards.
 *
 * `now` is a parameter so this is testable without freezing the clock, and so a
 * test cannot pass because it ran on the right day.
 */
export function interviewSignals(
  applications: readonly TrackedApplication[],
  now: number = Date.now(),
): InterviewSignal[] {
  const out: InterviewSignal[] = [];

  for (const a of applications) {
    const iv = at(a.interview_at);
    // No interview date is not a missing signal — it is a different question,
    // and the tracker's own lifecycle line already answers that one.
    if (iv === null) continue;
    // Today's or a later interview has nothing to attribute yet. The same rule
    // InterviewsHub lists as upcoming, so no row is in both at once.
    if (isUpcomingInterview(a.interview_at, now)) continue;

    const outcome = trackedPostingState(a);
    const closed = at(a.posting_closed_at);

    if (outcome === "still_standing") {
      out.push({ kind: "still-open", application: a, days: Math.floor((now - iv) / DAY), closedAt: null });
      continue;
    }

    // A closure we cannot date cannot be placed against the interview, and
    // placing it anyway is how a tracker starts inventing dates — the exact bug
    // get_application_lifecycle was written to end.
    if ((outcome === "came_down" || outcome === "came_down_relisted") && closed !== null) {
      if (closed <= iv) {
        // Before the meeting. Almost always a rescheduled or mistyped date, so
        // it is surfaced as itself and never as a finding about the employer.
        out.push({ kind: "closed-before", application: a, days: Math.floor((iv - closed) / DAY), closedAt: a.posting_closed_at ?? null });
        continue;
      }
      out.push({
        kind: outcome === "came_down_relisted" ? "relisted-after" : "closed-after",
        application: a,
        days: Math.floor((closed - iv) / DAY),
        closedAt: a.posting_closed_at ?? null,
      });
      continue;
    }

    // Everything else — `not_observed`, an unstamped row, a closure with no
    // date. One state, one sentence, and it is an admission rather than a
    // signal. Folding it into "still open" would turn every windowed feed into
    // a false reassurance.
    out.push({ kind: "not-observed", application: a, days: Math.floor((now - iv) / DAY), closedAt: null });
  }

  // Most recent interview first: the one still on somebody's mind.
  return out.sort((x, y) => (at(y.application.interview_at) ?? 0) - (at(x.application.interview_at) ?? 0));
}

/**
 * The one-line summary, and the reason it counts only two of the five kinds.
 *
 * `observed` is the denominator that can support a claim: interviews where the
 * posting either measurably came down or is measurably still up. `not-observed`
 * and `closed-before` are excluded from BOTH sides — including them in the
 * denominator would quietly deflate the rate with rows that carry no evidence,
 * and this platform has already published one false figure by counting a
 * requested window as an observed one.
 */
export function attributionSummary(signals: readonly InterviewSignal[]): {
  interviews: number;
  observed: number;
  closedAfter: number;
  stillOpen: number;
  relisted: number;
  unobserved: number;
} {
  const n = (k: InterviewSignalKind) => signals.filter((s) => s.kind === k).length;
  const closedAfter = n("closed-after");
  const stillOpen = n("still-open");
  const relisted = n("relisted-after");
  return {
    interviews: signals.length,
    observed: closedAfter + stillOpen + relisted,
    closedAfter,
    stillOpen,
    relisted,
    unobserved: n("not-observed") + n("closed-before"),
  };
}
