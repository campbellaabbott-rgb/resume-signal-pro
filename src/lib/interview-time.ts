/**
 * AN INTERVIEW'S DAY AND TIME OF DAY (account round 11, r6 #2).
 *
 * `user_applications.interview_at` is a timestamptz. Until round 11 the
 * tracker wrote a bare day ("2026-12-30"), which the column keeps as midnight
 * UTC; every reader sliced the first ten characters back off. Now the row can
 * also carry a time: the box writes the LOCAL instant the person picked
 * ("10:30 on 30 Dec" in their zone), as an ISO string in UTC. No migration.
 *
 * The two shapes are told apart by the instant itself: exactly midnight UTC
 * is a day with no time (every row written before round 11 is that). A picked
 * time that falls on midnight UTC (00:00 in London in winter, 01:00 in Paris)
 * is written one second later, so it keeps its time; the second is never shown.
 *
 * Every reader goes through here: a day-only value is that calendar day in
 * every zone (never the evening before west of UTC); a timed value is the
 * day and time of the instant in the viewer's own zone.
 */
import { date as fmtDate, dateTime as fmtDateTime } from "@/lib/format";

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^(\d{1,2}):(\d{2})$/;
const pad = (n: number) => String(n).padStart(2, "0");

const parse = (at: string | null | undefined): number | null => {
  const s = String(at ?? "").trim();
  if (!s) return null;
  const t = Date.parse(DAY.test(s) ? `${s}T00:00:00Z` : s);
  return Number.isFinite(t) ? t : null;
};

/** True when the stored value carries a time of day (any instant but exactly midnight UTC). */
export function interviewHasTime(at: string | null | undefined): boolean {
  const s = String(at ?? "").trim();
  if (!s || DAY.test(s)) return false;
  const t = parse(s);
  if (t === null) return false;
  const d = new Date(t);
  return !(d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0);
}

/** The interview's calendar day as "YYYY-MM-DD": a day-only value is its own day; a timed one is its day in the viewer's zone. */
export function interviewLocalDay(at: string | null | undefined): string | null {
  const t = parse(at);
  if (t === null) return null;
  if (!interviewHasTime(at)) {
    const d = new Date(t);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "HH:MM" in the viewer's zone, or "" for a day with no time. */
export function interviewLocalTime(at: string | null | undefined): string {
  if (!interviewHasTime(at)) return "";
  const d = new Date(parse(at) as number);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Local midnight of the interview's day (ms), for whole-day arithmetic; NaN when unreadable. */
export function interviewDayMs(at: string | null | undefined): number {
  const day = interviewLocalDay(at);
  return day ? Date.parse(`${day}T00:00:00`) : Number.NaN;
}

/** For ordering: the instant when there is a time, else the day's local midnight. */
export function interviewSortMs(at: string | null | undefined): number {
  if (interviewHasTime(at)) return parse(at) as number;
  return interviewDayMs(at);
}

/**
 * What the row stores for a day and an optional time, both as the browser's
 * date and time boxes give them. No day = null (cleared). A day alone stays a
 * day. A day and a time are the local instant, in UTC.
 */
export function interviewValue(day: string, time = ""): string | null {
  const m = String(day ?? "").trim().match(DAY);
  if (!m) return null;
  const tm = String(time ?? "").trim().match(TIME);
  if (!tm) return `${m[1]}-${m[2]}-${m[3]}`;
  const local = new Date(+m[1], +m[2] - 1, +m[3], +tm[1], +tm[2], 0, 0);
  if (!Number.isFinite(local.getTime())) return `${m[1]}-${m[2]}-${m[3]}`;
  // A picked time on midnight UTC would read back as "no time": one second on.
  if (local.getUTCHours() === 0 && local.getUTCMinutes() === 0) local.setUTCSeconds(1);
  return local.toISOString();
}

/** "30 Dec 2026", or "30 Dec 2026, 10:30" when a time is kept (the viewer's zone). */
export function interviewLabel(at: string | null | undefined, lng: string): string {
  if (interviewHasTime(at)) return fmtDateTime(at as string, { lng });
  const day = interviewLocalDay(at);
  return day ? fmtDate(day, { lng }) : "";
}
