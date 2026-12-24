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

/**
 * THE FOLLOW-UP WINDOW AND ITS END (acct 2026-12-24). A follow-up is worth
 * most from day 7 to day 21 of quiet; Do next shows those first. An
 * application quiet a week after a recorded follow-up, or a month with none,
 * is offered as "No response" (a status the tracker already holds) so the
 * three slots move on to something that can still be done.
 */
export const FOLLOW_UP_WINDOW_END = 21;
export const NO_RESPONSE_AFTER_FOLLOW_UP_DAYS = 7;
export const NO_RESPONSE_QUIET_DAYS = 30;

export function inFollowUpWindow(a: FollowUpRow, now: number = Date.now()): boolean {
  const n = daysQuiet(a, now);
  return a.status === "applied" && n >= QUIET_NUDGE_DAYS && n <= FOLLOW_UP_WINDOW_END;
}

export function noResponseDue(a: FollowUpRow, now: number = Date.now()): boolean {
  if (a.status !== "applied") return false;
  const n = daysQuiet(a, now);
  return n >= NO_RESPONSE_QUIET_DAYS || (!!a.followed_up_at && n >= NO_RESPONSE_AFTER_FOLLOW_UP_DAYS);
}

/** Do next's order: the window first (the nearest its end first), then the older ones, least quiet first. */
export function byFollowUpValue(now: number = Date.now()) {
  return (a: FollowUpRow, b: FollowUpRow): number => {
    const wa = inFollowUpWindow(a, now), wb = inFollowUpWindow(b, now);
    if (wa !== wb) return wa ? -1 : 1;
    return wa ? daysQuiet(b, now) - daysQuiet(a, now) : daysQuiet(a, now) - daysQuiet(b, now);
  };
}

type Tr = (key: string, fallback: string, opts?: Record<string, unknown>) => string;

/**
 * The follow-up email, grounded in the row's company, role and applied day
 * only (`whenPart` is accountView.followUpWhen, said by the caller). A row with no role gets the letter that names none: it read
 * "Following up on my  application … for the  role".
 */
export function followUpDraft(t: Tr, app: { company: string | null; role: string | null }, whenPart: string): string {
  const role = app.role?.trim() ?? "";
  const company = app.company ?? "";
  return role
    ? t("accountView.followUpDraft",
      "Subject: Following up on my {{role}} application\n\nHi {{company}} team,\n\nI applied for the {{role}} role{{when}} and remain very interested. I'd welcome any update on where the process stands — and I'm happy to provide anything further that would be useful.\n\nThank you for your time.",
      { role, company, when: whenPart })
    : t("accountView.followUpDraftNoRole",
      "Subject: Following up on my application\n\nHi {{company}} team,\n\nI applied to {{company}}{{when}} and remain very interested. I'd welcome any update on where the process stands — and I'm happy to provide anything further that would be useful.\n\nThank you for your time.",
      { company, when: whenPart });
}
