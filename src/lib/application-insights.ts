/**
 * WHAT THE PERSON'S OWN APPLICATIONS SAY (account, 2026-12-19).
 *
 * Computed in the browser from the tracker's own rows and nothing else: no
 * other account is read and no benchmark is printed, because none exists.
 *
 *  - An APPLICATION is any row past Saved (the weekly goal's rule).
 *  - A REPLY is a row at Interviewing, Offer or Rejected: a recorded
 *    rejection is an answer (the stat band's rule, audit 2026-07-25).
 *    No response is the person saying none came.
 *  - DAYS TO A REPLY run from applied_at (a calendar day the person states)
 *    to status_changed_at (stamped on every stage move). A row moved twice is
 *    dated by its later move, so the median is counted as an upper bound and
 *    the copy says what it measures. Rows without the stamp are left out.
 *  - SOURCE is where the row came from: a board posting (job_id), the apply
 *    service (written_by 'service'), or typed in by the person.
 *
 * Every figure has a floor before it prints (a rate over 5 applications, a
 * median over 3 replies, a comparison over 5 applications a side); below it
 * the panel says how many more it needs rather than printing a ratio of two.
 * The "what got replies" tallies wait for the same floor, and a role is
 * listed only over ROLE_MIN_APPLIED applications (audit 2026-12-19: on five
 * real tracker rows the panel printed "Painter Lead - 2nd Shift: 1 of 1
 * replied", a 100% that is one row). A role group is named by the title most
 * of its rows carry, never by whichever row came first ("Sr. Accountant" was
 * the label over two plain "Accountant" rows).
 */
import { appliedDay } from "@/lib/weekly-goal";

export interface InsightRow {
  status: string;
  applied_at?: string | null;
  status_changed_at?: string | null;
  role?: string | null;
  job_id?: string | null;
  written_by?: string | null;
}

export const REPLY_STATUSES = new Set(["interviewing", "offer", "rejected"]);
export const RATE_MIN_APPLICATIONS = 5;
export const MEDIAN_MIN_REPLIES = 3;
export const COMPARE_MIN_SIDE = 5;
export const NO_REPLY_ALARM = 15;
export const LOW_RATE_MIN_APPLICATIONS = 10;
export const LOW_RATE_PCT = 10;
/** A role is listed under "what got replies" only over this many applications to it. */
export const ROLE_MIN_APPLIED = 3;

export type Source = "board" | "service" | "manual";
export function sourceOf(r: Pick<InsightRow, "job_id" | "written_by">): Source {
  if (r.written_by === "service") return "service";
  return r.job_id ? "board" : "manual";
}

export const isApplication = (r: Pick<InsightRow, "status">) => r.status !== "saved";
export const isReply = (r: Pick<InsightRow, "status">) => REPLY_STATUSES.has(r.status);

/** Whole calendar days from the applied day to the stage move; null when either is missing or the move is before it. */
export function daysToReply(r: InsightRow): number | null {
  if (!isReply(r)) return null;
  const from = appliedDay(r.applied_at);
  const at = r.status_changed_at ? new Date(r.status_changed_at) : null;
  if (!from || !at || Number.isNaN(at.getTime())) return null;
  const to = new Date(at.getFullYear(), at.getMonth(), at.getDate());
  const d = Math.round((to.getTime() - from.getTime()) / 86_400_000);
  return d >= 0 ? d : null;
}

export function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

export interface Tally { applied: number; replies: number }
const pct = (t: Tally) => (t.applied > 0 ? Math.round((t.replies / t.applied) * 100) : 0);

/** A role title as one group: case, spacing and seniority words folded. */
export function roleKey(role: string | null | undefined): string {
  return (role ?? "")
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/\b(senior|sr|junior|jr|lead|principal|staff|ii|iii|iv|i)\b\.?/g, " ")
    .replace(/[^\p{L}\p{N}+#]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export type NextStep =
  | { kind: "noReplies"; n: number }
  | { kind: "lowRate"; pct: number; n: number }
  | { kind: "sourceEdge"; better: Source; worse: Source; a: Tally; b: Tally }
  | { kind: "roleEdge"; role: string; tally: Tally }
  | { kind: "nothingThisMonth" }
  | { kind: "keepLogging"; need: number };

export interface Insights {
  applications: number;
  appliedThisMonth: number;
  replies: number;
  /** Whole percent, or null under RATE_MIN_APPLICATIONS applications. */
  replyRate: number | null;
  /** Median days, or null under MEDIAN_MIN_REPLIES dated replies. */
  medianDaysToReply: number | null;
  datedReplies: number;
  bySource: Array<{ source: Source } & Tally>;
  /** Roles with at least one reply, most replies first, at most 3. */
  repliedRoles: Array<{ role: string } & Tally>;
  next: NextStep | null;
}

export function computeInsights(rows: ReadonlyArray<InsightRow>, now: Date = new Date()): Insights {
  const apps = rows.filter(isApplication);
  const replies = apps.filter(isReply);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
  const appliedThisMonth = apps.filter((r) => {
    const d = appliedDay(r.applied_at);
    return !!d && d.getTime() >= monthStart && d.getTime() < nextMonth;
  }).length;

  const dated = replies.map(daysToReply).filter((d): d is number => d !== null);
  const replyRate = apps.length >= RATE_MIN_APPLICATIONS ? pct({ applied: apps.length, replies: replies.length }) : null;

  const src = new Map<Source, Tally>();
  for (const r of apps) {
    const s = sourceOf(r);
    const t = src.get(s) ?? { applied: 0, replies: 0 };
    t.applied += 1;
    if (isReply(r)) t.replies += 1;
    src.set(s, t);
  }
  const bySource = [...src.entries()].map(([source, t]) => ({ source, ...t })).sort((x, y) => y.applied - x.applied);

  const roles = new Map<string, { role: string } & Tally>();
  const titles = new Map<string, Map<string, number>>();
  for (const r of apps) {
    const k = roleKey(r.role);
    if (!k) continue;
    const t = roles.get(k) ?? { role: (r.role ?? "").trim(), applied: 0, replies: 0 };
    t.applied += 1;
    if (isReply(r)) t.replies += 1;
    roles.set(k, t);
    const raw = (r.role ?? "").trim().replace(/\s+/g, " ");
    const seen = titles.get(k) ?? new Map<string, number>();
    seen.set(raw, (seen.get(raw) ?? 0) + 1);
    titles.set(k, seen);
  }
  // The group's name: the title most of its rows carry, the shortest on a tie.
  for (const [k, t] of roles) {
    const seen = [...(titles.get(k) ?? new Map<string, number>()).entries()];
    seen.sort((a, b) => b[1] - a[1] || a[0].length - b[0].length || a[0].localeCompare(b[0]));
    if (seen[0]) t.role = seen[0][0];
  }
  const enough = apps.length >= RATE_MIN_APPLICATIONS;
  const repliedRoles = !enough ? [] : [...roles.values()]
    .filter((t) => t.replies > 0 && t.applied >= ROLE_MIN_APPLIED)
    .sort((x, y) => y.replies - x.replies || pct(y) - pct(x))
    .slice(0, 3);

  return {
    applications: apps.length,
    appliedThisMonth,
    replies: replies.length,
    replyRate,
    medianDaysToReply: dated.length >= MEDIAN_MIN_REPLIES ? median(dated) : null,
    datedReplies: dated.length,
    // Under the floor a source tally is a ratio of two; it waits like the rate.
    bySource: enough ? bySource : [],
    repliedRoles,
    next: nextStep(apps.length, replies.length, appliedThisMonth, bySource, [...roles.values()]),
  };
}

/** One plain next step, the first rule the numbers meet; null when none does. */
function nextStep(
  applications: number,
  replies: number,
  appliedThisMonth: number,
  bySource: Array<{ source: Source } & Tally>,
  roles: Array<{ role: string } & Tally>,
): NextStep | null {
  if (applications === 0) return null;
  if (replies === 0 && applications >= NO_REPLY_ALARM) return { kind: "noReplies", n: applications };
  const rate = pct({ applied: applications, replies });
  if (applications >= LOW_RATE_MIN_APPLICATIONS && rate < LOW_RATE_PCT) return { kind: "lowRate", pct: rate, n: applications };
  // Two sources, each with enough applications, one replied to at least twice as often.
  const sides = bySource.filter((s) => s.applied >= COMPARE_MIN_SIDE && s.source !== "service");
  if (sides.length === 2) {
    const [x, y] = [...sides].sort((p, q) => pct(q) - pct(p));
    if (x.replies >= 2 && pct(x) >= 2 * Math.max(pct(y), 1)) {
      return { kind: "sourceEdge", better: x.source, worse: y.source, a: { applied: x.applied, replies: x.replies }, b: { applied: y.applied, replies: y.replies } };
    }
  }
  // A role replied to at least twice, at twice the overall rate, beside others that were not.
  const best = roles
    .filter((t) => t.replies >= 2 && t.applied >= ROLE_MIN_APPLIED && t.applied < applications)
    .sort((p, q) => pct(q) - pct(p) || q.replies - p.replies)[0];
  if (best && pct(best) >= 2 * Math.max(rate, 1)) return { kind: "roleEdge", role: best.role, tally: { applied: best.applied, replies: best.replies } };
  if (appliedThisMonth === 0) return { kind: "nothingThisMonth" };
  if (applications < RATE_MIN_APPLICATIONS) return { kind: "keepLogging", need: RATE_MIN_APPLICATIONS - applications };
  return null;
}
