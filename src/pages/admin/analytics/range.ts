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

// One formatter per zone and shape: building an Intl formatter costs far more than using one.
const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(kind: "full" | "day", tz: string): Intl.DateTimeFormat {
  const key = `${kind}|${tz}`;
  let f = formatters.get(key);
  if (!f) {
    f = kind === "full"
      ? new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      : new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
    formatters.set(key, f);
  }
  return f;
}

/** Minutes the zone is ahead of UTC at this instant. */
export function offsetMinutes(tz: string, at: number): number {
  const parts = formatter("full", tz).formatToParts(new Date(at));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  return Math.round((asUtc - Math.floor(at / 1000) * 1000) / 60_000);
}

/** The calendar day (YYYY-MM-DD) an instant falls on in the zone. */
export function dayIn(tz: string, at: number): string {
  const parts = formatter("day", tz).formatToParts(new Date(at));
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

/** The number of calendar days a preset covers (custom: from its dates). */
export function presetDays(preset: Preset): number {
  return preset === "today" ? 1 : preset === "30d" ? 30 : preset === "90d" ? 90 : 7;
}

/**
 * The calendar days (in the zone) a range covers, oldest first: exactly the
 * days the server groups `at AT TIME ZONE tz` into, so a chart can show a day
 * with nothing as an explicit 0. A preset ends today; a custom range ends on
 * its last chosen day.
 */
export function rangeDays(preset: Preset, tz: string, now: number, custom?: { from?: string; to?: string }): string[] {
  const today = dayIn(tz, now);
  let first: string, last: string;
  if (preset === "custom" && custom?.from && /^\d{4}-\d{2}-\d{2}$/.test(custom.from)) {
    first = custom.from;
    last = custom.to && /^\d{4}-\d{2}-\d{2}$/.test(custom.to) ? custom.to : today;
  } else {
    first = addDays(today, -(presetDays(preset) - 1));
    last = today;
  }
  const out: string[] = [];
  for (let d = first; d <= last && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

/** The calendar days a range touches in a zone: its first instant's day to its last instant's (an end at midnight is not a day). */
export function zoneDays(r: Range, tz: string): string[] {
  const out: string[] = [];
  const last = dayIn(tz, Math.max(Date.parse(r.from), Date.parse(r.to) - 1));
  for (let d = dayIn(tz, Date.parse(r.from)); d <= last && out.length < 401; d = addDays(d, 1)) out.push(d);
  return out;
}

/** The UTC calendar days a range touches (for sources the server groups by UTC day). */
export function utcDays(r: Range): string[] {
  const out: string[] = [];
  const last = new Date(Math.max(Date.parse(r.from), Date.parse(r.to) - 1)).toISOString().slice(0, 10);
  for (let d = r.from.slice(0, 10); d <= last && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

/**
 * THE PERIOD TO COMPARE WITH, LIKE FOR LIKE. The same number of calendar days
 * just before, starting at a midnight in the zone, and, for a preset that ends
 * now, ending at the same time of day: 7d at 3 pm Saturday compares with the
 * seven days before it up to 3 pm the Saturday before, not with seven full
 * days. A custom range compares with the same number of whole days before it.
 */
export function comparisonRange(preset: Preset, tz: string, now: number, custom?: { from?: string; to?: string }): Range {
  const days = rangeDays(preset, tz, now, custom);
  const n = days.length;
  const prevFirst = addDays(days[0], -n);
  const from = midnightIn(tz, prevFirst);
  if (preset === "custom" && custom?.from && /^\d{4}-\d{2}-\d{2}$/.test(custom.from)) {
    return { from: new Date(from).toISOString(), to: new Date(midnightIn(tz, days[0])).toISOString() };
  }
  // Elapsed since today's midnight, laid on the same day n days back.
  const today = days[days.length - 1];
  const elapsed = now - midnightIn(tz, today);
  const to = midnightIn(tz, addDays(today, -n)) + elapsed + 60_000;
  return { from: new Date(from).toISOString(), to: new Date(to).toISOString() };
}

/** "Dec 21 – Dec 27, 2026" in the zone, from a range's instants (the end is exclusive). */
export function describeRange(r: Range, tz: string): string {
  const md = new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric" });
  const y = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric" });
  const a = new Date(Date.parse(r.from)), b = new Date(Date.parse(r.to) - 1);
  const [ma, mb, ya, yb] = [md.format(a), md.format(b), y.format(a), y.format(b)];
  if (ma === mb && ya === yb) return `${ma}, ${ya}`;
  return ya === yb ? `${ma} – ${mb}, ${yb}` : `${ma}, ${ya} – ${mb}, ${yb}`;
}

/** A short zone name for labels: "EST", "GMT+5:30". */
export function zoneLabel(tz: string, at: number): string {
  try {
    const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" }).formatToParts(new Date(at));
    return p.find((x) => x.type === "timeZoneName")?.value ?? tz;
  } catch {
    return tz;
  }
}

/** "Dec 21 – Dec 27, 2026" from the calendar days themselves (no zone arithmetic). */
export function describeDays(days: string[]): string {
  if (!days.length) return "";
  const f = (d: string) => {
    const [y, m, dd] = d.split("-").map(Number);
    return { md: new Date(Date.UTC(y, m - 1, dd)).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" }), y: String(y) };
  };
  const a = f(days[0]), b = f(days[days.length - 1]);
  if (days.length === 1) return `${a.md}, ${a.y}`;
  return a.y === b.y ? `${a.md} – ${b.md}, ${b.y}` : `${a.md}, ${a.y} – ${b.md}, ${b.y}`;
}
