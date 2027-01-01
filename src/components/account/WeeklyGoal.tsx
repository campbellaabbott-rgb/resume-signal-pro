/**
 * THE WEEK'S APPLICATION GOAL, ON TODAY (account, 2026-12-19).
 *
 * "N applied this week · goal G" in one line on Today, counted by
 * lib/weekly-goal from the tracker's own rows. No bar and no streak
 * (2026-12-21): a week without applications is not a loss. The goal is the person's own (default 5), kept in this browser under a key that
 * carries the user id: no column holds it and none was added for it.
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Target } from "lucide-react";
import { MAX_WEEKLY_GOAL, clampGoal, readGoal, weeklyProgress, writeGoal, type GoalRow } from "@/lib/weekly-goal";

export function WeeklyGoal({ userId, rows, now }: { userId: string; rows: GoalRow[]; now?: Date }) {
  const { t } = useTranslation();
  const [goal, setGoal] = useState(() => readGoal(userId));
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(goal));
  useEffect(() => { setGoal(readGoal(userId)); }, [userId]);

  const p = weeklyProgress(rows, goal, now);

  const commit = () => {
    const g = clampGoal(draft);
    setGoal(g);
    writeGoal(userId, g);
    setDraft(String(g));
    setEditing(false);
  };

  return (
    <div className={`rounded-xl border px-3 py-2 mb-6 ${p.met ? "border-success/40 bg-success/5" : "border-border bg-background"}`} data-testid="weekly-goal">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Target className={`w-4 h-4 shrink-0 ${p.met ? "text-success" : "text-primary"}`} />
        <p className="text-sm font-semibold text-foreground" data-testid="weekly-goal-line">
          {t("accountView.goalLine", "{{n}} applied this week · goal {{goal}}", { n: p.applied, goal: p.goal })}
        </p>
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
                className="w-16 rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 coarse:text-base"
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
    </div>
  );
}
