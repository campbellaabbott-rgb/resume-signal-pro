/**
 * ONE READING PER HEADLINE FIGURE, AND A LABEL WHEN TWO PAGES PRINT TWO
 * (SEO + GEO round 52, 2027-01-01).
 *
 * Round 51 read the served pages of one publish side by side: the Ghost Job
 * Index said 771,681 open roles, the Entry-Level Index 771,652, and the
 * homepage, /jobs and every field page 749,194. Each is a true count, but of
 * a different reading at a different time: the stats cache's ghost_stats part
 * (its own computed_at), the stats cache row's entry_stats (the row's
 * computed_at) and the board's count pass (the facets, dated the day they were
 * counted). A reader, or an AI answer engine quoting two of our pages, saw two
 * totals for "open roles on the board" with nothing saying why.
 *
 * The rules:
 *   - a page prints a headline total from exactly one reading, with that
 *     reading's own date (headlineReading);
 *   - when the page's reading and the board's count disagree by more than
 *     READINGS_AGREE_SHARE, the page also prints the board's count and its
 *     date, and says the two are separate readings (readingsNote); it never
 *     replaces its own figure, which its other figures (shares, medians) are
 *     computed over;
 *   - two pages that print the same reading print the same digits: every page
 *     formats a reading through this module (src/test/seo-geo-r52-one-reading).
 */
import type { AnswerPart } from "./company-answer";

/** Two readings within this share of each other are one figure for a reader: no note. */
export const READINGS_AGREE_SHARE = 0.005;

export interface Reading {
  /** What the reading is, for the test and the log: "board count", "ghost_stats", "entry_stats". */
  source: string;
  open: number | null | undefined;
  /** The reading's own time: an ISO timestamp, or a day. */
  at: string | null | undefined;
}

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;

/** A reading's stamp as printed: "2027-01-01 03:10 UTC" for a timestamp, the day itself for a day. */
export function readingStamp(at: string | null | undefined): string | null {
  if (typeof at !== "string" || !at.trim()) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(at)) return at;
  const t = Date.parse(at);
  return Number.isFinite(t) ? `${new Date(t).toISOString().slice(0, 16).replace("T", " ")} UTC` : null;
}

/** A reading's figure and stamp as every page prints them (en-US digits), or null when it has no figure or no date. */
export function headlineReading(r: Reading | null | undefined): { open: string; at: string; source: string } | null {
  if (!r || !isNum(r.open)) return null;
  const at = readingStamp(r.at);
  return at ? { open: Math.round(r.open).toLocaleString("en-US"), at, source: r.source } : null;
}

/** Whether two readings are one figure to a reader. Null when either cannot be judged. */
export function readingsAgree(a: Reading | null | undefined, b: Reading | null | undefined): boolean | null {
  if (!a || !b || !isNum(a.open) || !isNum(b.open) || Math.max(a.open, b.open) === 0) return null;
  return Math.abs(a.open - b.open) / Math.max(a.open, b.open) <= READINGS_AGREE_SHARE;
}

/**
 * The sentence a page adds when its own reading and the board's count
 * disagree: both figures, both dates, and why they differ, as the answer
 * part boardUi.answer.readingsNote (ANSWER_EN.readingsNote in English). Null
 * when they agree, or when either cannot be printed with its date.
 */
export function readingsNote(own: Reading | null | undefined, board: Reading | null | undefined): AnswerPart | null {
  const a = headlineReading(own);
  const b = headlineReading(board);
  // A board count of 0 is a failed read, not a count (use-board-totals.ts).
  if (!a || !b || !((board!.open as number) > 0) || readingsAgree(own, board) !== false) return null;
  return { key: "readingsNote", vars: { boardOpen: Math.round(board!.open as number), boardAt: b.at, ownOpen: Math.round(own!.open as number), ownAt: a.at } };
}
