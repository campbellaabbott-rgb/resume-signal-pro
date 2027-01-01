// @vitest-environment node
/**
 * THE BOARD REPORTS WORKDAY'S CLOSED SHARE FROM ITS OWN LAP READS (job-board .105; jobs audit 2026-12-08 fix 9).
 *
 * WHAT HAPPENED. How many served Workday rows were already closed was measured by an outside check of the
 * employers' pages, and Workday's Cloudflare challenges that check since 2026-12-02, so the number went dark.
 *
 * THE PROPERTY. The visit that proves a lap keeps, on the lap record, c (the rows the lap found absent) and h
 * (the rows the board held), age-outs excluded both times. status.deepCursor.laps.workdayClosedShare pools each
 * Workday board's latest proven lap: closed / held, from the board's own reads, with no outside request.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { lapClosedShare } from "../../supabase/functions/job-board/workday-walk";
import { codeOf } from "./helpers/strip-comments";

const IDX = codeOf(readFileSync(resolve(__dirname, "../../supabase/functions/job-board/index.ts"), "utf8"));
const W = "2026-12-07T10:00:00.000Z";

describe("the share pools each Workday board's latest proven lap", () => {
  it("closed over held, Workday boards only, a board with no proof or nothing held left out", () => {
    const laps = {
      "workday:a~wd1~x": { e: 1, s: 0, t: W, f: 0, w: W, c: 30, h: 1_000 },
      "workday:b~wd5~y": { e: 1, s: 0, t: W, f: 0, w: W, c: 10, h: 500 },
      "workday:c~wd1~z": { e: 1, s: 0, t: W, f: 0, c: 99, h: 100 }, // never proved
      "workday:d~wd1~z": { e: 1, s: 0, t: W, f: 0, w: W }, // proved before .105 kept the counts
      "workday:e~wd1~z": { e: 1, s: 0, t: W, f: 0, w: W, c: 0, h: 0 },
      "oracle:x": { e: 1, s: 0, t: W, f: 0, w: W, c: 500, h: 500 },
    };
    expect(lapClosedShare(laps)).toEqual({ boards: 2, closed: 40, held: 1_500, share: 0.0267 });
    expect(lapClosedShare(laps, "oracle")).toMatchObject({ boards: 1, share: 1 });
  });

  it("nothing to pool is a null share, never 0", () => {
    expect(lapClosedShare(null)).toEqual({ boards: 0, closed: 0, held: 0, share: null });
    expect(lapClosedShare({})).toMatchObject({ share: null });
  });
});

describe("index.ts keeps the counts on the proving visit and prints the share", () => {
  it("only a lap-mode closure writes c and h, from the counts the closure itself used", () => {
    expect(IDX).toMatch(/const absentInPass = absenceCount;\s*if \(lapMode && deepLaps\[lapKey\]\) Object\.assign\(deepLaps\[lapKey\], \{ c: absentInPass, h: removableBefore \}\);/);
    expect(IDX.match(/\{ c: absentInPass, h: removableBefore \}/g)).toHaveLength(1);
  });

  it("the lap record reader keeps c and h only as numbers", () => {
    expect(IDX).toMatch(/\.\.\.\(Number\.isFinite\(o\.c\) && Number\.isFinite\(o\.h\) \? \{ c: Number\(o\.c\), h: Number\(o\.h\) \} : \{\}\)/);
  });

  it("status prints it beside the lap counts", () => {
    expect(IDX).toMatch(/workdayClosedShare: lapClosedShare\(raw\)/);
  });
});
