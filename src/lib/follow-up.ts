/**
 * WHEN A TRACKED APPLICATION IS WORTH A FOLLOW-UP (account tracker).
 *
 * An application in Applied that has not moved for QUIET_NUDGE_DAYS — no
 * stage change, no recorded follow-up, and the person's own applied date as
 * the fallback for rows older than the rhythm columns — gets a "Follow up"
 * chip. The basis is the row's own dates, never a guess.
 */
export interface FollowUpRow {
  status: string;
  applied_at?: string | null;
  status_changed_at?: string | null;
  followed_up_at?: string | null;
}

/** An application quiet this long has measurably worse odds of a cold reply. */
export const QUIET_NUDGE_DAYS = 7;

/**
 * applied_at is a calendar day ("2026-12-19", the reader's own, S11-095):
 * read as that day's local midnight. Date.parse reads a bare day as UTC
 * midnight, so west of UTC an application made this evening was already a
 * day quiet, and the follow-up chip and Do next came a day early (debug2).
 */
function dayStart(v: string | null | undefined): number {
  if (!v) return 0;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  return Date.parse(v) || 0;
}

/** Whole days since the row last moved; 0 when it carries no date at all. */
export function daysQuiet(a: FollowUpRow, now: number = Date.now()): number {
  const basis = Math.max(
    Date.parse(a.status_changed_at ?? "") || 0,
    Date.parse(a.followed_up_at ?? "") || 0,
    dayStart(a.applied_at),
  );
  if (!basis) return 0;
  return Math.floor((now - basis) / 86_400_000);
}

export function needsFollowUp(a: FollowUpRow, now: number = Date.now()): boolean {
  return a.status === "applied" && daysQuiet(a, now) >= QUIET_NUDGE_DAYS;
}
