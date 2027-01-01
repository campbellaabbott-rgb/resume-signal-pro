/**
 * THE WEEKLY APPLICATION GOAL (account tracker, 2026-12-19).
 *
 * "N applied this week · goal G", counted from the tracker's own rows: a row
 * counts in the week its applied_at falls in, once it is past Saved (saving
 * is not applying). Weeks start on Monday in the reader's own calendar.
 *
 * The streak is the run of whole weeks, newest first, in which the goal was
 * met. The week in progress extends it once met, and never breaks it before
 * it ends.
 *
 * WHERE THE GOAL LIVES: this browser's localStorage, under a key carrying the
 * user id. user_profiles has no goal column (target_score is the résumé
 * score's), and the goal is a personal nudge, not a record worth a migration.
 */
export interface GoalRow { status: string; applied_at?: string | null }

export const DEFAULT_WEEKLY_GOAL = 5;
export const MAX_WEEKLY_GOAL = 50;

export const goalStorageKey = (userId: string) => `rb:weekly-apply-goal:${userId}`;

export function clampGoal(n: unknown): number {
  const v = typeof n === "number" ? n : Number.parseInt(String(n ?? ""), 10);
  if (!Number.isFinite(v)) return DEFAULT_WEEKLY_GOAL;
  return Math.min(MAX_WEEKLY_GOAL, Math.max(1, Math.round(v)));
}

export function readGoal(userId: string): number {
  try {
    const raw = localStorage.getItem(goalStorageKey(userId));
    return raw === null ? DEFAULT_WEEKLY_GOAL : clampGoal(raw);
  } catch { return DEFAULT_WEEKLY_GOAL; }
}

export function writeGoal(userId: string, goal: number): void {
  try { localStorage.setItem(goalStorageKey(userId), String(clampGoal(goal))); } catch { /* private mode: the goal lasts the visit */ }
}

/** Local midnight of the Monday that starts `d`'s week. */
export function weekStart(d: Date): Date {
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const back = (s.getDay() + 6) % 7; // Monday = 0
  s.setDate(s.getDate() - back);
  return s;
}

/** applied_at is a calendar date (YYYY-MM-DD, S11-095): read it as that day in the reader's calendar. */
export function appliedDay(v: string | null | undefined): Date | null {
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Applications per week, keyed by the week's Monday (local ms). */
function perWeek(rows: GoalRow[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const r of rows) {
    if (r.status === "saved") continue;
    const d = appliedDay(r.applied_at);
    if (!d) continue;
    const k = weekStart(d).getTime();
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

/** The Monday before `monday`, by calendar (a week across a clock change is not 7×24h). */
const prevMonday = (monday: Date) => { const p = new Date(monday); p.setDate(p.getDate() - 7); return p; };

export function weeklyProgress(rows: GoalRow[], goal: number, now: Date = new Date()): { applied: number; goal: number; streak: number; met: boolean } {
  const g = clampGoal(goal);
  const weeks = perWeek(rows);
  const thisWeek = weekStart(now);
  const applied = weeks.get(thisWeek.getTime()) ?? 0;
  const met = applied >= g;
  let streak = met ? 1 : 0;
  let cursor = prevMonday(thisWeek);
  // Bounded: a streak longer than five years is still a streak, and the loop ends.
  for (let i = 0; i < 260 && (weeks.get(cursor.getTime()) ?? 0) >= g; i++) {
    streak++;
    cursor = prevMonday(cursor);
  }
  return { applied, goal: g, streak, met };
}
