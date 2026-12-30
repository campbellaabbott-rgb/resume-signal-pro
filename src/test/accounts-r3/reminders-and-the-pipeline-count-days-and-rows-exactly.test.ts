/**
 * THE REMINDER DAYS AND THE WHOLE PIPELINE, BY THEIR OWN RULES (accounts-tools
 * round 3: lib/tracker-reminders, lib/tracker-pipeline).
 *
 * A reminder is a calendar day in the reader's own calendar: "in a week" is
 * seven days on whatever the clock does in between; a stored value that is not
 * a real day is never listed; Today lists overdue, today and the next seven
 * days, soonest first. The pipeline puts the page's newest word on a row over
 * the whole-tracker read, each row once.
 */
import { describe, expect, it } from "vitest";
import {
  REMINDER_MAIL_ON, dayFromToday, daysUntil, dueNowCount, dueReminders, hasReminderColumn, reminderDay,
} from "@/lib/tracker-reminders";
import { dayOf, mergePipeline, pipelineRowOf, stageLoadedNote } from "@/lib/tracker-pipeline";

const at = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h);

describe("reminder days", () => {
  it("in N days is N calendar days on, across a clock change and a month end", () => {
    expect(dayFromToday(7, at(2026, 3, 25))).toBe("2026-04-01");
    expect(dayFromToday(3, at(2026, 10, 24, 23))).toBe("2026-10-27");
    expect(dayFromToday(14, at(2026, 12, 25))).toBe("2027-01-08");
    expect(dayFromToday(0, at(2026, 12, 30, 0))).toBe("2026-12-30");
  });

  it("only a real day counts; a timestamp is read as its day", () => {
    expect(reminderDay("2026-12-30")).toBe("2026-12-30");
    expect(reminderDay("2026-12-30T00:00:00+00:00")).toBe("2026-12-30");
    for (const bad of ["2026-02-30", "2026-13-01", "soon", "", null, undefined, 20261230]) expect(reminderDay(bad)).toBeNull();
  });

  it("days until: past is negative, today 0", () => {
    const now = at(2026, 12, 30, 22);
    expect(daysUntil("2026-12-30", now)).toBe(0);
    expect(daysUntil("2026-12-31", now)).toBe(1);
    expect(daysUntil("2026-12-28", now)).toBe(-2);
    expect(daysUntil("2027-01-06", now)).toBe(7);
  });

  it("Today lists overdue and today first, then the week; later and broken values wait; one row once", () => {
    const now = at(2026, 12, 30);
    const r = (id: string, remind_on: string | null, company = id) => ({ id, company, status: "applied", remind_on });
    const list = dueReminders([
      r("later", "2027-01-07"), r("week", "2027-01-06"), r("today-b", "2026-12-30", "B"), r("today-a", "2026-12-30", "A"),
      r("over", "2026-12-01"), r("none", null), r("broken", "2026-02-30"), r("over", "2026-12-01"),
    ], now);
    expect(list.map((x) => x.row.id)).toEqual(["over", "today-a", "today-b", "week"]);
    expect(dueNowCount(list)).toBe(3);
    expect(dueReminders([], now)).toEqual([]);
  });

  it("a huge tracker lists in one pass", () => {
    const now = at(2026, 12, 30);
    const rows = Array.from({ length: 2000 }, (_, i) => ({ id: `r${i}`, company: `C${i}`, status: "applied", remind_on: dayFromToday((i % 20) - 5, now) }));
    const list = dueReminders(rows, now);
    expect(list.length).toBe(1300);
    expect(list[0].days).toBe(-5);
  });

  it("the column is known by its key; no mail is switched on", () => {
    expect(hasReminderColumn({ id: "a", remind_on: null })).toBe(true);
    expect(hasReminderColumn({ id: "a" })).toBe(false);
    expect(REMINDER_MAIL_ON).toBe(false);
  });
});

describe("the whole pipeline", () => {
  it("the page's row wins over the read's, and each row is listed once", () => {
    const page = [{ id: "1", status: "interviewing" }, { id: "2", status: "applied" }];
    const read = [{ id: "2", status: "saved" }, { id: "3", status: "applied" }];
    expect(mergePipeline(page, read)).toEqual([{ id: "1", status: "interviewing" }, { id: "2", status: "applied" }, { id: "3", status: "applied" }]);
    expect(mergePipeline(page, null)).toEqual(page);
    expect(mergePipeline([], [])).toEqual([]);
  });

  it("a read row is made safe: no id or stage is no row; missing text is empty, never undefined", () => {
    // Review of round 3: the fallback to created_at is that moment's day in the reader's calendar, never a timestamp.
    const ts = "2026-12-01T12:00:00Z";
    const d = new Date(ts);
    const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    expect(pipelineRowOf({ id: "x", status: "applied", company: null, created_at: ts })).toMatchObject({
      id: "x", company: "", role: "", applied_at: local, interview_at: null, fit_pct: null,
    });
    expect(pipelineRowOf({ id: "x", status: "applied", applied_at: "2026-11-30", created_at: ts })!.applied_at).toBe("2026-11-30");
    expect(dayOf("2026-12-01")).toBe("2026-12-01");
    expect(dayOf("not a time")).toBeNull();
    expect(dayOf(null)).toBeNull();
    expect(pipelineRowOf({ status: "applied" })).toBeNull();
    expect(pipelineRowOf({ id: "x" })).toBeNull();
    expect(pipelineRowOf(null)).toBeNull();
  });

  it("the stage note shows only when the tracker holds more than the list", () => {
    expect(stageLoadedNote(3, 8)).toEqual({ loaded: 3, total: 8 });
    expect(stageLoadedNote(8, 8)).toBeNull();
  });
});
