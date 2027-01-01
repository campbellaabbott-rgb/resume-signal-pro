/**
 * COMPARE (round 11): two or three companies side by side, from the facts the
 * page already read. Nothing new is fetched and nothing is ranked.
 *
 * EVERY CELL CARRIES ITS OWN BASIS AND DATE. The page holds figures from
 * three moments: the list's count (or a tile's own count), the facts read of
 * each board's newest dated open roles, and the daily 02:30 UTC count behind
 * the 30-day trend. A comparison that printed them in one column under one
 * date would mix them, so each cell keeps the time its own reader gives, and
 * a cell whose reader gave no time is not printed at all.
 *
 * THE SAME GATES AS THE TILES (TileInsights): a share or a place only over at
 * least TILE_MIN_READ roles read, a pay range only over PAY_RANGE_MIN_N roles
 * stating pay, early-career only when some were found, and nothing at all
 * employer-level for a board name two hiring systems share. A missing figure
 * is null, never 0: the table prints a blank cell.
 */
import {
  PAY_RANGE_MIN_N, TILE_MIN_READ, hasEntryRoles, shareOf, trendChange, trendDays,
  type BoardFacts, type DirectoryRow,
} from "./directory-model";

/** The most companies the comparison holds at once. */
export const COMPARE_MAX = 3;
/** The fewest the comparison opens with. */
export const COMPARE_MIN = 2;

export type CompareRowId = "open" | "field" | "remote" | "pay" | "week" | "payRange" | "entry" | "newest" | "places" | "trend";
/** The rows, in the order the table prints them. */
export const COMPARE_ROWS: readonly CompareRowId[] = ["open", "field", "remote", "pay", "week", "payRange", "entry", "newest", "places", "trend"];

/** What one company of the comparison is: its row, the facts read for its scope, and the list's count time. */
export interface CompareSubject {
  row: DirectoryRow;
  /** undefined while the read is in flight; null when nothing answered. */
  facts: BoardFacts | null | undefined;
  /** The list's count time, for a figure the list counted (a row without its own openAt). */
  countedAt: string | null;
}

export type CompareCell =
  | { kind: "open"; n: number; at: string }
  | { kind: "share"; k: number; n: number; at: string }
  | { kind: "field"; field: string; k: number; n: number; at: string }
  | { kind: "week"; k: number; floor: boolean; pooled: boolean; n: number; at: string }
  | { kind: "payRange"; lo: number; hi: number; currency: string; k: number; n: number; at: string }
  | { kind: "entry"; k: number; n: number; at: string }
  | { kind: "newest"; on: string; at: string }
  | { kind: "places"; places: string[]; n: number; at: string }
  | { kind: "trend"; from: number; to: number; change: number; direction: "up" | "down" | "flat"; start: string; end: string };

export type CompareColumn = Record<CompareRowId, CompareCell | null>;

const dated = (s: string | null | undefined): s is string => typeof s === "string" && Number.isFinite(Date.parse(s));

/** One company's cells: each only where its reader answered, over a big enough base, with a date. */
export function compareColumn(s: CompareSubject): CompareColumn {
  const { row } = s;
  const col: CompareColumn = { open: null, field: null, remote: null, pay: null, week: null, payRange: null, entry: null, newest: null, places: null, trend: null };
  // The open figure: the row's own count time, else the list's (the figure came from the list).
  const openAt = row.openAt ?? s.countedAt;
  if (row.open !== null && dated(openAt)) col.open = { kind: "open", n: row.open, at: openAt };
  if (row.collided) return col;
  const f = s.facts ?? null;
  if (f?.trend) {
    const { from, to, change, direction } = trendChange(f.trend);
    const days = trendDays(f.trend);
    col.trend = { kind: "trend", from, to, change, direction, start: days[0], end: days[days.length - 1] };
  }
  if (!f || f.read <= 0 || !dated(f.readAt)) return col;
  const at = f.readAt;
  const n = f.read;
  const enough = n >= TILE_MIN_READ;
  if (enough && f.topField && f.topFieldN) col.field = { kind: "field", field: f.topField, k: f.topFieldN, n, at };
  if (enough && shareOf(f.remote, n) !== null) col.remote = { kind: "share", k: f.remote!, n, at };
  if (enough && shareOf(f.pay, n) !== null) col.pay = { kind: "share", k: f.pay!, n, at };
  if (f.posted7d !== null) col.week = { kind: "week", k: f.posted7d, floor: f.posted7dCapped, pooled: !!f.pooled, n, at };
  if (f.payRange && f.payRange.n >= PAY_RANGE_MIN_N) col.payRange = { kind: "payRange", lo: f.payRange.lo, hi: f.payRange.hi, currency: f.payRange.currency, k: f.payRange.n, n, at };
  if (hasEntryRoles(f) && f.entry !== null) col.entry = { kind: "entry", k: f.entry, n, at };
  if (dated(f.newestAt)) col.newest = { kind: "newest", on: f.newestAt, at };
  if (enough && f.places.length > 0) col.places = { kind: "places", places: f.places.slice(0, 2).map((p) => p.place), n, at };
  return col;
}

/** The rows some company can fill: a row every column leaves blank is not printed. */
export function compareRowsShown(cols: CompareColumn[]): CompareRowId[] {
  return COMPARE_ROWS.filter((id) => cols.some((c) => c[id] !== null));
}

/** A company is one comparison entry: the row's own board token names it. */
export const compareKey = (row: Pick<DirectoryRow, "token">): string => row.token;

/**
 * Adds a row, or takes it out when it is already there. Adding to a full
 * comparison changes nothing and says so (`refused`), so the page can tell
 * the reader rather than drop the oldest choice behind their back.
 */
export function toggleCompare(list: DirectoryRow[], row: DirectoryRow, max = COMPARE_MAX): { list: DirectoryRow[]; refused: boolean; added: boolean } {
  const key = compareKey(row);
  if (list.some((r) => compareKey(r) === key)) return { list: list.filter((r) => compareKey(r) !== key), refused: false, added: false };
  if (list.length >= max) return { list, refused: true, added: false };
  return { list: [...list, row], refused: false, added: true };
}
