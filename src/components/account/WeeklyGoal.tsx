/**
 * THE WEEK'S APPLICATION GOAL, ON THE TRACKER (account, 2026-12-19).
 *
 * "N applied this week · goal G" with a progress bar and the run of weeks the
 * goal was met, counted by lib/weekly-goal from the tracker's own rows. The
 * goal is the person's own (default 5), kept in this browser under a key that
 * carries the user id: no column holds it and none was added for it.
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Flame, Target } from "lucide-react";
import { count as fmtCount } from "@/lib/format";
import { MAX_WEEKLY_GOAL, clampGoal, readGoal, weeklyProgress, writeGoal, type GoalRow } from "@/lib/weekly-goal";

export function WeeklyGoal({ userId, rows, now }: { userId: string; rows: GoalRow[]; now?: Date }) {
  const { t, i18n } = useTranslation();
  const [goal, setGoal] = useState(() => readGoal(userId));
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(goal));
  useEffect(() => { setGoal(readGoal(userId)); }, [userId]);

  const p = weeklyProgress(rows, goal, now);
  const pct = Math.min(100, Math.round((p.applied / p.goal) * 100));

  const commit = () => {
    const g = clampGoal(draft);
    setGoal(g);
    writeGoal(userId, g);
    setDraft(String(g));
    setEditing(false);
  };

  return (
    <div className={`rounded-xl border p-3 mb-3 ${p.met ? "border-success/40 bg-success/5" : "border-border bg-background"}`} data-testid="weekly-goal">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Target className={`w-4 h-4 shrink-0 ${p.met ? "text-success" : "text-primary"}`} />
        <p className="text-sm font-semibold text-foreground" data-testid="weekly-goal-line">
          {t("accountView.goalLine", "{{n}} applied this week · goal {{goal}}", { n: p.applied, goal: p.goal })}
        </p>
        {p.streak > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-warning/10 px-2 py-0.5 text-xs font-semibold text-warning" data-testid="weekly-goal-streak">
            <Flame className="w-3 h-3" />
            {t("accountView.goalStreak", { count: p.streak, n: fmtCount(p.streak, { lng: i18n.language }), defaultValue: "{{n}}-week streak" })}
          </span>
        )}
        <div className="ml-auto">
          {editing ? (
            <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); commit(); }}>
              <label htmlFor={`goal-${userId}`} className="text-xs text-muted-foreground">{t("accountView.goalEditLabel", "Applications a week")}</label>
              <input
                id={`goal-${userId}`}
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_WEEKLY_GOAL}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="w-16 rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
              <button type="submit" className="rounded-md bg-primary px-2 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary/90">{t("accountView.goalSave", "Save")}</button>
            </form>
          ) : (
            <button type="button" onClick={() => { setDraft(String(goal)); setEditing(true); }} className="text-xs text-primary hover:underline">
              {t("accountView.goalEdit", "Change goal")}
            </button>
          )}
        </div>
      </div>
      <div
        className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={p.goal}
        aria-valuenow={Math.min(p.applied, p.goal)}
        aria-label={t("accountView.goalBarLabel", "Applications this week toward your goal")}
      >
        <div className={`h-full rounded-full ${p.met ? "bg-success" : "bg-primary"}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground">
        {p.met
          ? t("accountView.goalMet", "Goal met this week. Every extra application is a bonus.")
          : t("accountView.goalToGo", "{{n}} more to reach your goal by Sunday.", { n: p.goal - p.applied })}
      </p>
    </div>
  );
}
