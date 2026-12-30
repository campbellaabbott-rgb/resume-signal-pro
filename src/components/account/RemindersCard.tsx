/**
 * YOUR REMINDERS, ON TODAY (accounts-tools round 3, F1; lib/tracker-reminders).
 *
 * Every tracker row whose reminder day is past, today, or in the next week,
 * soonest first, each with "Done" (clears it) and "Next week" (moves it a
 * week on), and a link to the row when the row is on the page. Rows past the
 * tracker's first page come from their own short read, so a reminder on an old
 * row still shows. Renders nothing when no reminder is due within the week,
 * and a one-line notice when the reminders could not be read.
 *
 * In the app only: no email is sent (REMINDER_MAIL_ON is false until the
 * owner approves the wording).
 */
import { useTranslation } from "react-i18next";
import { AlarmClock } from "lucide-react";
import { date as fmtDate, count as fmtCount } from "@/lib/format";
import { REMINDERS_SHOWN, dueNowCount, dueReminders, type ReminderRow } from "@/lib/tracker-reminders";

export interface RemindersCardProps<T extends ReminderRow> {
  rows: ReadonlyArray<T>;
  /** Ids of the rows the page shows, so "Open" can scroll to them. */
  onPage: ReadonlySet<string>;
  onDone: (id: string) => void;
  onSnooze: (id: string) => void;
  /** The reminders read failed: said, never shown as "no reminders". */
  failed?: boolean;
  now?: Date;
}

export function RemindersCard<T extends ReminderRow>({ rows, onPage, onDone, onSnooze, failed, now }: RemindersCardProps<T>) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const due = dueReminders(rows, now);
  if (due.length === 0) {
    return failed
      ? <p className="mb-4 text-xs text-muted-foreground" role="status" data-reminders-failed>{t("accountView.trkRemindersFailed", "Your reminders couldn't be read just now. They are still on your rows.")}</p>
      : null;
  }
  const shown = due.slice(0, REMINDERS_SHOWN);
  const nowN = dueNowCount(due);
  const hidden = due.slice(shown.length);
  const moreNow = hidden.filter((d) => d.days <= 0).length;
  const moreLater = hidden.length - moreNow;
  const when = (days: number, day: string) => {
    const d = fmtDate(day, { lng });
    if (days < 0) return t("accountView.trkRemindOverdue", { count: -days, date: d, defaultValue: -days === 1 ? "was due yesterday ({{date}})" : "was due {{count}} days ago ({{date}})" });
    if (days === 0) return t("accountView.trkRemindToday", "today");
    if (days === 1) return t("accountView.trkRemindTomorrow", "tomorrow ({{date}})", { date: d });
    return t("accountView.trkRemindIn", "in {{count}} days ({{date}})", { count: days, date: d });
  };
  return (
    <section className="rounded-2xl border border-border bg-card p-4 mb-6" aria-labelledby="reminders-title" data-testid="reminders-card">
      <h2 id="reminders-title" className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <AlarmClock className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
        {nowN > 0
          ? t("accountView.trkRemindersDue", { count: nowN, n: fmtCount(nowN, { lng }), defaultValue: nowN === 1 ? "1 reminder due" : "{{n}} reminders due" })
          : t("accountView.trkRemindersWeek", { count: due.length, n: fmtCount(due.length, { lng }), defaultValue: due.length === 1 ? "1 reminder this week" : "{{n}} reminders this week" })}
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground">{t("accountView.trkRemindersSub", "The days you set on your applications. They show here; we don't email them.")}</p>
      <ul className="mt-2 space-y-2">
        {shown.map(({ row, day, days }) => {
          const name = row.role?.trim() ? t("accountView.rowName", "{{role}} at {{company}}", { role: row.role.trim(), company: row.company }) : row.company;
          return (
            <li key={row.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border/60 px-3 py-2 text-sm" data-reminder-row={row.id}>
              <span className="min-w-0 font-medium text-foreground">{name}</span>
              <span className={`text-xs ${days < 0 ? "text-warning" : "text-muted-foreground"}`} data-reminder-when={days}>{when(days, day)}</span>
              <span className="ml-auto flex flex-wrap items-center gap-1.5">
                {onPage.has(row.id) && (
                  <a href={`#app-row-${row.id}`} className="inline-flex items-center coarse:min-h-11 rounded-full border border-border px-2.5 py-0.5 text-xs text-primary hover:bg-muted"
                    aria-label={t("accountView.trkRemindOpenFor", "Open the row: {{name}}", { name })}>
                    {t("accountView.trkRemindOpen", "Open")}
                  </a>
                )}
                <button type="button" onClick={() => onSnooze(row.id)}
                  className="inline-flex items-center coarse:min-h-11 rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground hover:text-foreground"
                  aria-label={t("accountView.trkRemindSnoozeFor", "Remind me next week instead: {{name}}", { name })}
                  data-track="account-reminder-snooze">
                  {t("accountView.trkRemindSnooze", "Next week")}
                </button>
                <button type="button" onClick={() => onDone(row.id)}
                  className="inline-flex items-center coarse:min-h-11 rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                  aria-label={t("accountView.trkRemindDoneFor", "Done: {{name}}", { name })}
                  data-track="account-reminder-done">
                  {t("accountView.trkRemindDone", "Done")}
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      {/* What is not shown, said apart: overdue and today's are "due", never "this week" (review of round 3). */}
      {(moreNow > 0 || moreLater > 0) && (
        <p className="mt-2 text-xs text-muted-foreground" data-reminders-more>
          {moreNow > 0 && <span data-reminders-more-due>{t("accountView.trkRemindersMoreDue", { count: moreNow, n: fmtCount(moreNow, { lng }), defaultValue: moreNow === 1 ? "1 more due" : "{{n}} more due" })}</span>}
          {moreNow > 0 && moreLater > 0 && " · "}
          {moreLater > 0 && <span data-reminders-more-week>{t("accountView.trkRemindersMore", { count: moreLater, n: fmtCount(moreLater, { lng }), defaultValue: "{{n}} more this week" })}</span>}
        </p>
      )}
    </section>
  );
}
