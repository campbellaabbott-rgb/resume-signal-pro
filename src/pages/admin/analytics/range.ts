/**
 * THE DASHBOARD'S DATES, IN THE OWNER'S TIME ZONE. A preset ("today", "7d")
 * is counted from midnight in the chosen zone (America/New_York unless the
 * owner switches it), and a midnight is found through the zone's own offset
 * on that day, so a day either side of a clock change is 23 or 25 hours and
 * still starts at midnight. Pure: the tests hold it at any hour, in any zone.
 */
export const DEFAULT_TZ = "America/New_York";
export const PRESETS = ["today", "7d", "30d", "90d", "custom"] as const;
export type Preset = (typeof PRESETS)[number];

/** Minutes the zone is ahead of UTC at this instant. */
export function offsetMinutes(tz: string, at: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(at));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  return Math.round((asUtc - Math.floor(at / 1000) * 1000) / 60_000);
}

/** The calendar day (YYYY-MM-DD) an instant falls on in the zone. */
export function dayIn(tz: string, at: number): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(at));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** The UTC instant of midnight starting a calendar day in the zone. */
export function midnightIn(tz: string, day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d);
  let t = guess - offsetMinutes(tz, guess) * 60_000;
  // Once more with the offset in force at the first guess's answer (a clock change that day).
  t = guess - offsetMinutes(tz, t) * 60_000;
  return t;
}

/** The day `n` calendar days after `day` (negative goes back). */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export interface Range { from: string; to: string }

/** A preset's range, ending now; "7d" is today and the six days before it. */
export function rangeFor(preset: Preset, tz: string, now: number, custom?: { from?: string; to?: string }): Range {
  const today = dayIn(tz, now);
  if (preset === "custom" && custom?.from && /^\d{4}-\d{2}-\d{2}$/.test(custom.from)) {
    const toDay = custom.to && /^\d{4}-\d{2}-\d{2}$/.test(custom.to) ? custom.to : today;
    return { from: new Date(midnightIn(tz, custom.from)).toISOString(), to: new Date(midnightIn(tz, addDays(toDay, 1))).toISOString() };
  }
  const days = preset === "today" ? 1 : preset === "30d" ? 30 : preset === "90d" ? 90 : 7;
  return { from: new Date(midnightIn(tz, addDays(today, -(days - 1)))).toISOString(), to: new Date(now + 60_000).toISOString() };
}

/** The period of the same length just before. */
export function previousOf(r: Range): Range {
  const span = Date.parse(r.to) - Date.parse(r.from);
  return { from: new Date(Date.parse(r.from) - span).toISOString(), to: r.from };
}

export function validTz(tz: string | null | undefined): string {
  if (!tz) return DEFAULT_TZ;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return DEFAULT_TZ;
  }
}
