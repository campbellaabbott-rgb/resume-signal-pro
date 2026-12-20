/**
 * THE WEEKLY APPLICATION GOAL (account tracker, 2026-12-19).
 *
 * Counted from the tracker's rows in the reader's calendar: a week starts on
 * Monday, a Saved row is not an application, applied_at is a calendar date.
 * The streak counts whole weeks that met the goal; the week in progress adds
 * to it once met and never breaks it early. The goal is per user, in this
 * browser, default 5.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { appliedDay, clampGoal, DEFAULT_WEEKLY_GOAL, goalStorageKey, readGoal, weekStart, weeklyProgress, writeGoal } from "@/lib/weekly-goal";
import { WeeklyGoal } from "@/components/account/WeeklyGoal";

const applied = (day: string, status = "applied") => ({ status, applied_at: day });
// Friday 19 December 2026, mid-afternoon, local.
const NOW = new Date(2026, 11, 19, 15, 0, 0);

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("the week", () => {
  it("starts on Monday at local midnight, Sunday included in the week before", () => {
    expect(weekStart(NOW)).toEqual(new Date(2026, 11, 14));
    expect(weekStart(new Date(2026, 11, 14, 0, 0, 1))).toEqual(new Date(2026, 11, 14));
    expect(weekStart(new Date(2026, 11, 13, 23, 59))).toEqual(new Date(2026, 11, 7));
    // Across a year boundary.
    expect(weekStart(new Date(2027, 0, 1))).toEqual(new Date(2026, 11, 28));
  });

  it("reads applied_at as a calendar day, not a UTC instant", () => {
    expect(appliedDay("2026-12-14")).toEqual(new Date(2026, 11, 14));
    expect(appliedDay("2026-12-14T23:30:00Z")).toEqual(new Date(2026, 11, 14));
    expect(appliedDay(null)).toBeNull();
    expect(appliedDay("soon")).toBeNull();
  });
});

describe("counting", () => {
  it("counts this week's applications on either side of the boundary correctly, and never a Saved row", () => {
    const rows = [
      applied("2026-12-13"), // Sunday: last week
      applied("2026-12-14"), // Monday: this week
      applied("2026-12-19", "interviewing"),
      applied("2026-12-18", "rejected"),
      applied("2026-12-17", "saved"),
      { status: "applied", applied_at: null },
    ];
    expect(weeklyProgress(rows, 5, NOW)).toMatchObject({ applied: 3, goal: 5, met: false, streak: 0 });
  });

  it("a streak counts whole weeks met, and the week in progress does not break it", () => {
    const rows = [
      ...["2026-12-07", "2026-12-08"].map((d) => applied(d)), // last week: 2
      ...["2026-11-30", "2026-12-06"].map((d) => applied(d)), // the week before: 2
      applied("2026-11-24"), // three weeks ago: 1
    ];
    expect(weeklyProgress(rows, 2, NOW)).toMatchObject({ applied: 0, met: false, streak: 2 });
    const thisWeekToo = [...rows, applied("2026-12-15"), applied("2026-12-16")];
    expect(weeklyProgress(thisWeekToo, 2, NOW)).toMatchObject({ applied: 2, met: true, streak: 3 });
    // A missed week ends the run.
    expect(weeklyProgress([applied("2026-11-30"), applied("2026-12-01")], 2, NOW).streak).toBe(0);
  });

  it("holds the goal between 1 and 50, defaulting to 5", () => {
    expect(clampGoal("0")).toBe(1);
    expect(clampGoal(500)).toBe(50);
    expect(clampGoal("abc")).toBe(DEFAULT_WEEKLY_GOAL);
    expect(clampGoal("7")).toBe(7);
  });
});

describe("where the goal lives", () => {
  it("is this browser's, per user", () => {
    expect(readGoal("u1")).toBe(5);
    writeGoal("u1", 8);
    expect(localStorage.getItem(goalStorageKey("u1"))).toBe("8");
    expect(goalStorageKey("u1")).toContain("u1");
    expect(readGoal("u1")).toBe(8);
    expect(readGoal("u2")).toBe(5);
  });
});

describe("the card", () => {
  it("says the week's count against the goal, with a bar and the streak", () => {
    const rows = [applied("2026-12-07"), applied("2026-12-15"), applied("2026-12-16")];
    render(<WeeklyGoal userId="u1" rows={rows} now={NOW} />);
    expect(screen.getByTestId("weekly-goal-line").textContent).toBe("2 applied this week · goal 5");
    const bar = screen.getByRole("progressbar");
    expect(bar.getAttribute("aria-valuenow")).toBe("2");
    expect(bar.getAttribute("aria-valuemax")).toBe("5");
    expect(screen.getByText("3 more to reach your goal by Sunday.")).toBeTruthy();
    expect(screen.queryByTestId("weekly-goal-streak")).toBeNull();
  });

  it("the goal can be changed and is kept for that user", () => {
    const rows = [applied("2026-12-07"), applied("2026-12-15"), applied("2026-12-16")];
    render(<WeeklyGoal userId="u1" rows={rows} now={NOW} />);
    fireEvent.click(screen.getByText("Change goal"));
    fireEvent.change(screen.getByLabelText("Applications a week"), { target: { value: "1" } });
    fireEvent.click(screen.getByText("Save"));
    expect(screen.getByTestId("weekly-goal-line").textContent).toBe("2 applied this week · goal 1");
    expect(screen.getByTestId("weekly-goal-streak").textContent).toBe("2-week streak");
    expect(screen.getByText(/Goal met this week/)).toBeTruthy();
    expect(readGoal("u1")).toBe(1);
  });
});
