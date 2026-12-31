/**
 * PAUSE EMAIL FOR A WHILE: a length to choose and a button that does it.
 *
 * Shared by a saved search's row and an email alert's row (accounts round 4).
 * A <select> that acted on change paused on the first arrow key a keyboard
 * user pressed to look at the options (round 4 review, M2), so choosing the
 * length does nothing by itself; only the button pauses.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";

export const PAUSE_DAY_CHOICES = [7, 14, 30] as const;

export function PauseChooser({ name, busy, onPause, buttonAria, data }: {
  /** The search's or alert's name, for the labels. */
  name: string;
  busy: boolean;
  onPause: (days: number) => void;
  /** The button's accessible name, e.g. "Pause the alert {name}". */
  buttonAria: string;
  /** data-* prefix for tests and the verify battery ("ss" or "alert"). */
  data: "ss" | "alert";
}) {
  const { t } = useTranslation();
  const [days, setDays] = useState<number>(PAUSE_DAY_CHOICES[0]);
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <select
        value={days}
        onChange={(e) => setDays(Number(e.target.value))}
        aria-label={t("accountView.ssPauseLengthAria", "How long to pause email for {{name}}", { name })}
        className="min-h-8 rounded-md border border-border bg-background px-1.5 py-1 text-muted-foreground coarse:text-base"
        {...{ [`data-${data}-pause-length`]: "" }}
      >
        {PAUSE_DAY_CHOICES.map((d) => (
          <option key={d} value={d}>{t("accountView.ssPauseDays", "for {{count}} days", { count: d })}</option>
        ))}
      </select>
      <button
        type="button"
        aria-disabled={busy || undefined}
        onClick={() => { if (!busy) onPause(days); }}
        aria-label={buttonAria}
        className="min-h-8 px-2.5 rounded-md border border-border font-semibold text-foreground hover:bg-secondary/40 aria-disabled:opacity-60"
        {...{ [`data-${data}-pause`]: "" }}
      >
        {t("accountView.ssPauseGo", "Pause email")}
      </button>
    </span>
  );
}
