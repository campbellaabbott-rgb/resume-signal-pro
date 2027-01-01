/**
 * REMINDERS ON TRACKER ROWS (accounts-tools round 3, feature F1, in-app first).
 *
 * The follow-up queue and Do next work out when an application is due a
 * nudge; nothing let a person say "remind me about this one on Friday" (the
 * recruiter said they decide next week; the posting closes on the 15th; call
 * back after the holiday). A row now carries remind_on (migration
 * 20261230100000: a calendar day, the person's own), set from the row in one
 * tap, and Today lists what is due: overdue and today first, then the next
 * REMINDER_HORIZON_DAYS days. "Done" clears it; "Next week" moves it on.
 *
 * NO MAIL. The audit's F1 is a reminder email. Its wording and cadence are the
 * owner's decision (round 3 owner question 1; GR 27/47), so this round sends
 * nothing: REMINDER_MAIL_ON is false and nothing reads a mail opt-in. The day
 * is a calendar day in the person's own calendar, as applied_at is (S11-095):
 * a mail sender would read it in the account's zone.
 *
 * BEFORE THE MIGRATION IS APPLIED. Rows are read with select("*"): a row
 * without a remind_on key means the column is not there, and no reminder
 * control is drawn (hasReminderColumn), as RowNotes does for notes.
 */

/** Off until the owner approves the wording and cadence (accounts-tools round 3, owner question 1). Nothing sends mail. */
export const REMINDER_MAIL_ON = false;

/** How far ahead Today lists reminders. */
export const REMINDER_HORIZON_DAYS = 7;
/** How many Today lists before "N more". */
export const REMINDERS_SHOWN = 5;
/** The quick choices on a row, in days from today. */
export const REMINDER_PRESETS = [3, 7, 14] as const;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** True when a tracker row read with select("*") carries the reminder column. */
export const hasReminderColumn = (row: object): boolean => Object.prototype.hasOwnProperty.call(row, "remind_on");

/** A day in the reader's own calendar, "2026-12-30". */
export function localDayOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The day `days` from today, in the reader's calendar (a clock change never skips or repeats a day). */
export function dayFromToday(days: number, now: Date = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 12);
  return localDayOf(d);
}

/** A stored value as a day, or null: only "YYYY-MM-DD" (or the day part of a timestamp) counts. */
export function reminderDay(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const day = v.slice(0, 10);
  if (!DAY.test(day)) return null;
  const [y, m, d] = day.split("-").map(Number);
  const back = new Date(y, m - 1, d, 12);
  return back.getFullYear() === y && back.getMonth() === m - 1 && back.getDate() === d ? day : null;
}

/** Whole days from today to the reminder: negative when it is past, 0 today. */
export function daysUntil(day: string, now: Date = new Date()): number {
  const [y, m, d] = day.split("-").map(Number);
  const target = Date.UTC(y, m - 1, d);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / 86_400_000);
}

export interface ReminderRow { id: string; company: string; role?: string | null; status: string; remind_on?: string | null }
export interface DueReminder<T extends ReminderRow> { row: T; day: string; days: number }

/**
 * The reminders Today lists: overdue and today's, then the next
 * REMINDER_HORIZON_DAYS days, soonest first (the same day: by company). A
 * reminder later than that waits; a stored value that is not a day is left out.
 */
export function dueReminders<T extends ReminderRow>(rows: ReadonlyArray<T>, now: Date = new Date(), horizon = REMINDER_HORIZON_DAYS): Array<DueReminder<T>> {
  const out: Array<DueReminder<T>> = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    const day = reminderDay(row.remind_on);
    if (!day) continue;
    const days = daysUntil(day, now);
    if (days > horizon) continue;
    out.push({ row, day, days });
  }
  return out.sort((a, b) => a.days - b.days || a.row.company.localeCompare(b.row.company));
}

/** How many are due today or earlier: the count Today's heading leads with. */
export const dueNowCount = (list: ReadonlyArray<{ days: number }>): number => list.filter((r) => r.days <= 0).length;

/** The columns the reminders read asks for: enough to list a row that is not on the page. */
export const REMINDER_READ_COLUMNS = "id, company, role, status, remind_on";
