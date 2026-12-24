/**
 * ADD AN INTERVIEW TO YOUR CALENDAR (2026-12-24): the .ics and the Google
 * Calendar link are built here from the row's day, role and company only.
 */
import { describe, expect, it } from "vitest";
import {
  buildInterviewIcs, escapeIcsText, googleCalendarUrl, icsFileName, interviewUid, interviewWhen,
} from "@/lib/interview-calendar";

const NOW = new Date(Date.UTC(2026, 11, 24, 9, 30, 0));
const row = { id: "row-1", company: "Acme, Inc.", role: "Data Analyst; Senior", interview_at: "2026-12-30" };

describe("the interview time", () => {
  it("a picked day is an all-day event ending the next day", () => {
    expect(interviewWhen("2026-12-31")).toEqual({ allDay: true, day: "20261231", nextDay: "20270101" });
  });
  it("a day read back from a timestamptz at midnight UTC is still that day, all day", () => {
    expect(interviewWhen("2026-12-30T00:00:00+00:00")).toEqual({ allDay: true, day: "20261230", nextDay: "20261231" });
  });
  it("a stamp with a real time is one hour from that instant, in UTC", () => {
    expect(interviewWhen("2026-12-30T14:00:00-05:00")).toEqual({ allDay: false, start: "20261230T190000Z", end: "20261230T200000Z" });
  });
  it("nothing readable gives no event", () => {
    for (const v of ["", null, undefined, "not a date", "2026-02-31"]) expect(interviewWhen(v as string)).toBeNull();
  });
});

describe("the .ics", () => {
  const ics = buildInterviewIcs(row, "Interview: Data Analyst; Senior at Acme, Inc.", NOW)!;
  it("uses CRLF line ends throughout and ends with one", () => {
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });
  it("is one VEVENT with a stable UID, an all-day DTSTART and an escaped SUMMARY", () => {
    const lines = ics.split("\r\n");
    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(lines).toContain("VERSION:2.0");
    expect(lines.filter((l) => l === "BEGIN:VEVENT")).toHaveLength(1);
    expect(lines).toContain(`UID:${interviewUid("row-1")}`);
    expect(lines).toContain("DTSTAMP:20261224T093000Z");
    expect(lines).toContain("DTSTART;VALUE=DATE:20261230");
    expect(lines).toContain("DTEND;VALUE=DATE:20261231");
    expect(lines).toContain("SUMMARY:Interview: Data Analyst\\; Senior at Acme\\, Inc.");
  });
  it("the same row gives the same UID on another day", () => {
    const again = buildInterviewIcs(row, "x", new Date(Date.UTC(2027, 0, 2)))!;
    expect(again).toContain(`UID:${interviewUid("row-1")}`);
  });
  it("a timed interview is written with UTC DTSTART and a one-hour DTEND", () => {
    const timed = buildInterviewIcs({ ...row, interview_at: "2026-12-30T16:15:00Z" }, "x", NOW)!;
    expect(timed).toContain("DTSTART:20261230T161500Z\r\n");
    expect(timed).toContain("DTEND:20261230T171500Z\r\n");
  });
  it("carries nothing but the title and the time: no description, attendee, organiser or location", () => {
    expect(ics).not.toMatch(/DESCRIPTION|ATTENDEE|ORGANIZER|LOCATION|URL:/);
  });
  it("folds a long title at 75 octets without splitting a character", () => {
    const long = buildInterviewIcs(row, "Interview: " + "Ingénieur logiciel ".repeat(10), NOW)!;
    for (const l of long.split("\r\n")) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    const unfolded = long.replace(/\r\n /g, "");
    expect(unfolded).toContain("SUMMARY:Interview: " + "Ingénieur logiciel ".repeat(10).trimEnd());
  });
  it("escapes backslashes and newlines", () => {
    expect(escapeIcsText("a\\b\nc")).toBe("a\\\\b\\nc");
  });
  it("no readable date, no file", () => {
    expect(buildInterviewIcs({ ...row, interview_at: "soon" }, "x")).toBeNull();
  });
  it("names the file from the company and role with safe characters only", () => {
    expect(icsFileName(row)).toBe("interview-acme-inc-data-analyst-senior.ics");
  });
});

describe("the Google Calendar link", () => {
  it("holds only action, text and dates", () => {
    const u = new URL(googleCalendarUrl(row, "Interview: Data Analyst at Acme")!);
    expect(u.origin + u.pathname).toBe("https://calendar.google.com/calendar/render");
    expect([...u.searchParams.keys()].sort()).toEqual(["action", "dates", "text"]);
    expect(u.searchParams.get("action")).toBe("TEMPLATE");
    expect(u.searchParams.get("text")).toBe("Interview: Data Analyst at Acme");
    expect(u.searchParams.get("dates")).toBe("20261230/20261231");
  });
  it("a timed interview gives UTC start/end", () => {
    const u = new URL(googleCalendarUrl({ ...row, interview_at: "2026-12-30T16:15:00Z" }, "x")!);
    expect(u.searchParams.get("dates")).toBe("20261230T161500Z/20261230T171500Z");
  });
});
