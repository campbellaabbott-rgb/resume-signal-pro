/**
 * ADD AN INTERVIEW TO YOUR CALENDAR (account, 2026-12-24).
 *
 * Built in the browser from the tracker row alone: the role, the company and
 * the interview date the person typed. Nothing is sent anywhere: the .ics is a
 * Blob the browser saves, and the Google Calendar link carries only the title
 * and the time (no notes, no résumé, no email address).
 *
 * The tracker's date box saves a DAY (`2026-12-30`). A day, or a stamp at
 * exactly midnight UTC (a `timestamptz` column reading a day back), is an
 * all-day event; a stamp with a real time is a one-hour event at that instant,
 * written in UTC (RFC 5545 §3.3.5 form 2). Since round 11 the tracker's time
 * box writes that stamp (the local instant the person picked), so a calendar
 * opened in any zone shows the interview at the right hour.
 */

export interface CalendarInterview {
  id: string;
  company: string;
  role?: string | null;
  interview_at: string;
}

export type InterviewWhen =
  | { allDay: true; day: string /* YYYYMMDD */; nextDay: string }
  | { allDay: false; start: string /* YYYYMMDDTHHMMSSZ */; end: string };

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
const stamp = (d: Date) => `${ymd(d)}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;

/** When the interview is, or null for a value that isn't a date. */
export function interviewWhen(at: string | null | undefined): InterviewWhen | null {
  const s = String(at ?? "").trim();
  if (!s) return null;
  const m = s.match(DAY);
  if (m) {
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (Number.isNaN(d.getTime()) || d.getUTCDate() !== +m[3]) return null;
    return { allDay: true, day: ymd(d), nextDay: ymd(new Date(d.getTime() + 86_400_000)) };
  }
  const t = Date.parse(s);
  if (Number.isNaN(t)) return null;
  const d = new Date(t);
  if (d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0) {
    // A day read back from a timestamptz column: the day the person typed.
    const day = s.slice(0, 10).match(DAY) ? interviewWhen(s.slice(0, 10)) : null;
    return day ?? { allDay: true, day: ymd(d), nextDay: ymd(new Date(t + 86_400_000)) };
  }
  // A picked time on midnight UTC is stored one second on (lib/interview-time): to the minute.
  const m0 = t - (((t % 60_000) + 60_000) % 60_000);
  return { allDay: false, start: stamp(new Date(m0)), end: stamp(new Date(m0 + 3_600_000)) };
}

/** RFC 5545 §3.3.11 TEXT: backslash, semicolon, comma and newlines escaped. */
export function escapeIcsText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
}

/** RFC 5545 §3.1: lines over 75 octets fold with CRLF + one space. */
function fold(line: string): string {
  const bytes = new TextEncoder();
  if (bytes.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let curLen = 0;
  for (const ch of line) {
    const n = bytes.encode(ch).length;
    const limit = out.length === 0 ? 75 : 74; // continuation lines start with a space
    if (curLen + n > limit) { out.push(cur); cur = ""; curLen = 0; }
    cur += ch; curLen += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

/** One row's UID: the same row always gives the same UID, so a second import updates rather than duplicates. */
export const interviewUid = (id: string) => `interview-${id}@resumebooster.work`;

/** The .ics text, CRLF lines, or null when the date can't be read. `summary` is already in the reader's language. */
export function buildInterviewIcs(iv: CalendarInterview, summary: string, now: Date = new Date()): string | null {
  const when = interviewWhen(iv.interview_at);
  if (!when) return null;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Resume Booster//Interview tracker//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${interviewUid(iv.id)}`,
    `DTSTAMP:${stamp(now)}`,
    ...("start" in when
      ? [`DTSTART:${when.start}`, `DTEND:${when.end}`]
      : [`DTSTART;VALUE=DATE:${when.day}`, `DTEND;VALUE=DATE:${when.nextDay}`]),
    `SUMMARY:${escapeIcsText(summary)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** A Google Calendar "new event" link with only the title and the time. */
export function googleCalendarUrl(iv: CalendarInterview, summary: string): string | null {
  const when = interviewWhen(iv.interview_at);
  if (!when) return null;
  const dates = "start" in when ? `${when.start}/${when.end}` : `${when.day}/${when.nextDay}`;
  const q = new URLSearchParams({ action: "TEMPLATE", text: summary, dates });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

/** A file name with nothing but safe characters. */
export function icsFileName(iv: CalendarInterview): string {
  const slug = `${iv.company} ${iv.role ?? ""}`.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `interview-${slug || "event"}.ics`;
}

/** Saves the .ics through the browser. Returns false when the date can't be read. */
export function downloadInterviewIcs(iv: CalendarInterview, summary: string): boolean {
  const ics = buildInterviewIcs(iv, summary);
  if (!ics) return false;
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = icsFileName(iv);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
