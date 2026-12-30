/**
 * "REMIND ME" ON A TRACKER ROW (accounts-tools round 3, F1; lib/tracker-reminders).
 *
 * One button on the row. Unset, it reads "Remind me"; set, it reads the day
 * ("Reminder: 3 Jan"). Pressed, it opens three quick choices (in 3 days, a
 * week, two weeks), a day picker and, when set, Clear. The page writes the
 * day and puts it back if the write is refused (onSet answers false), and
 * says so; this box only closes on a write that landed.
 */
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlarmClock } from "lucide-react";
import { date as fmtDate } from "@/lib/format";
import { REMINDER_PRESETS, dayFromToday, reminderDay } from "@/lib/tracker-reminders";

export function RowReminder({ rowName, remindOn, onSet }: {
  rowName: string;
  remindOn: string | null | undefined;
  /** Writes the day (null clears it); false when the write was refused. */
  onSet: (day: string | null) => Promise<boolean>;
}) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState("");
  const panelId = useId();
  const day = reminderDay(remindOn);

  const choose = async (next: string | null) => {
    if (busy) return;
    setBusy(true);
    const ok = await onSet(next).catch(() => false);
    setBusy(false);
    if (ok) { setOpen(false); setPicked(""); }
  };

  return (
    <div className="inline-flex flex-col" data-row-reminder>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={day
          ? t("accountView.trkRemindSetFor", "Reminder on {{date}}: {{name}}. Change it", { date: fmtDate(day, { lng }), name: rowName })
          : t("accountView.trkRemindFor", "Set a reminder: {{name}}", { name: rowName })}
        className={`inline-flex items-center gap-1 coarse:min-h-11 rounded-full border px-2.5 py-0.5 text-[11px] ${day ? "border-primary/40 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}
        data-track="account-row-reminder"
      >
        <AlarmClock className="h-3 w-3" aria-hidden="true" />
        {day ? t("accountView.trkRemindOn", "Reminder: {{date}}", { date: fmtDate(day, { lng }) }) : t("accountView.trkRemindMe", "Remind me")}
      </button>
      {open && (
        <div id={panelId} role="group" aria-label={t("accountView.trkRemindWhen", "When should we remind you?")} className="mt-1.5 flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-card p-2" data-row-reminder-panel>
          {REMINDER_PRESETS.map((n) => (
            <button key={n} type="button" disabled={busy} onClick={() => void choose(dayFromToday(n))}
              className="inline-flex items-center coarse:min-h-11 rounded-full border border-border px-2.5 py-0.5 text-[11px] text-foreground hover:bg-muted disabled:opacity-50"
              data-remind-preset={n}>
              {n === 7
                ? t("accountView.trkRemindWeek", "In a week")
                : n === 14
                  ? t("accountView.trkRemindTwoWeeks", "In two weeks")
                  : t("accountView.trkRemindDays", "In {{n}} days", { n })}
            </button>
          ))}
          <label className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
            <span>{t("accountView.trkRemindPick", "On")}</span>
            <input
              type="date"
              value={picked}
              min={dayFromToday(0)}
              onChange={(e) => setPicked(e.target.value)}
              className="rounded border border-border bg-background px-1.5 py-0.5 text-[11px] text-foreground coarse:text-base"
              aria-label={t("accountView.trkRemindPickLabel", "Reminder day for {{name}}", { name: rowName })}
            />
          </label>
          <button type="button" disabled={busy || !reminderDay(picked)} onClick={() => void choose(reminderDay(picked))}
            className="inline-flex items-center coarse:min-h-11 rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-semibold text-primary-foreground disabled:opacity-50"
            data-remind-save>
            {t("accountView.trkRemindSave", "Set")}
          </button>
          {day && (
            <button type="button" disabled={busy} onClick={() => void choose(null)}
              className="inline-flex items-center coarse:min-h-11 rounded-full border border-border px-2.5 py-0.5 text-[11px] text-muted-foreground hover:text-foreground disabled:opacity-50"
              data-remind-clear>
              {t("accountView.trkRemindClear", "Clear the reminder")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
