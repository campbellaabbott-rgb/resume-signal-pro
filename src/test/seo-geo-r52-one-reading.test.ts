/**
 * SEO + GEO ROUND 52: ONE READING, ONE SET OF DIGITS; TWO READINGS, TWO DATES.
 *
 * Round 51 served the Ghost Job Index at 771,681 open roles, the Entry-Level
 * Index at 771,652 and the homepage, /jobs and the field pages at 749,194 in
 * one publish, with nothing saying why. src/lib/answers/headline-reading.ts
 * prints every reading with its own stamp and, when a page's reading and the
 * board's count disagree past READINGS_AGREE_SHARE, the sentence naming both.
 */
import { describe, expect, it } from "vitest";
import { ENGLISH_RENDER, renderAnswer } from "@/lib/answers/company-answer";
import { READINGS_AGREE_SHARE, headlineReading, readingStamp, readingsAgree, readingsNote } from "@/lib/answers/headline-reading";

const board = { source: "board count", open: 749_194, at: "2027-01-01" };
const ghost = { source: "ghost_stats", open: 771_681, at: "2026-12-31T23:00:12Z" };
const entry = { source: "entry_stats", open: 771_652, at: "2026-12-31T23:00:40Z" };

describe("a headline reading prints one way everywhere", () => {
  it("the same reading gives the same digits and stamp on every page that prints it", () => {
    const pages = ["/", "/jobs", "/jobs/field/engineering", "/pay-transparency"].map(() => headlineReading(board));
    expect(new Set(pages.map((p) => JSON.stringify(p))).size).toBe(1);
    expect(pages[0]).toEqual({ open: "749,194", at: "2027-01-01", source: "board count" });
  });

  it("a reading with no date, or no figure, is not printed at all", () => {
    expect(headlineReading({ source: "x", open: 5, at: null })).toBeNull();
    expect(headlineReading({ source: "x", open: null, at: "2027-01-01" })).toBeNull();
    expect(readingStamp("2026-12-31T23:00:12Z")).toBe("2026-12-31 23:00 UTC");
  });
});

describe("two readings that disagree are labelled, never merged", () => {
  it("round 51's figures: the ghost and entry readings are one figure to a reader, the board count is not", () => {
    expect(readingsAgree(ghost, entry)).toBe(true);
    expect(readingsAgree(ghost, board)).toBe(false);
    expect(Math.abs(ghost.open - board.open) / ghost.open).toBeGreaterThan(READINGS_AGREE_SHARE);
  });

  it("the note names both figures with both dates, and keeps the page's own figure", () => {
    const part = readingsNote(ghost, board);
    expect(part).not.toBeNull();
    expect(renderAnswer([part!], ENGLISH_RENDER)).toBe(
      "The board's own count, printed on the homepage and the job board, was 749,194 open roles as of 2027-01-01; "
      + "this page's 771,681 was measured 2026-12-31 23:00 UTC. They are separate readings of the board, each counted at its own time by its own query, and this page's open-role figures and shares are computed over this page's reading.",
    );
  });

  it("no note when the readings agree, or when either cannot be dated", () => {
    expect(readingsNote(ghost, entry)).toBeNull();
    expect(readingsNote(ghost, { ...board, at: null })).toBeNull();
    expect(readingsNote({ ...ghost, open: undefined }, board)).toBeNull();
    // A board count of 0 is a failed read, never "0 open roles".
    expect(readingsNote(ghost, { ...board, open: 0 })).toBeNull();
  });
});
