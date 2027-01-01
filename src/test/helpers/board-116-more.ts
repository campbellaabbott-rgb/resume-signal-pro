/**
 * BOARD .119'S EMPLOYERS (JOBS FROM SEEKERS' SEARCHES), AND THE CATALOGUE AS .115 TO .118 LEFT IT.
 *
 * src/test/fixtures/board-1227-jobs-from-searches.json lists every board .119 appends after .115's last one. It
 * changes nothing else in JOB_SOURCES. The .115 tests (and, through helpers/board-115-more.ts, every older catalogue
 * test) judge the catalogue with .119 undone (as115), so each stays a statement about the build it describes.
 * (The file keeps the name the lane reserved, board-116-more.ts; the build it describes is .119.)
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { as119, carries121 } from "./board-1229-free";

const ROOT = resolve(__dirname, "../../..");

export type Append119 = {
  key: string; name: string; agency?: boolean; total: number;
  /** Open jobs dated in the 30 days before readOn, by the feed's own date. */
  inWindow: number;
  /** In-window postings whose title matches a term seekers searched (2026-12-20 to 12-26). */
  searchedTerms: Record<string, number>;
  places: Record<string, number>;
  nameEvidence: string;
};
export type Manifest119 = {
  build: string;
  readOn: string;
  base: { ref: string; commit: string; catalogSize: number; appendedAfter: string };
  catalogue: { before: number; after: number };
  appended: Append119[];
  notAdded: Array<{ key: string; why: string }>;
};

export const M119 = JSON.parse(readFileSync(resolve(ROOT, "src/test/fixtures/board-1227-jobs-from-searches.json"), "utf8")) as Manifest119;

const keyOf = (s: { source: string; token: string }) => `${s.source}:${s.token}`;

/** True when the rows still carry .119 (its last append is their last board, or .121's, which sits on it). */
export function carries119(keys: readonly string[]): boolean {
  if (carries121(keys)) return true;
  return M119.appended.length > 0 && keys.length > 0 && keys[keys.length - 1] === M119.appended[M119.appended.length - 1].key;
}

/** The catalogue as .115 to .118 carried it: .119's appends cut from the end. Throws when they are not its last boards. */
export function as115<T extends { source: string; token: string }>(boards: readonly T[]): T[] {
  // .121 undone first when the rows still carry it (helpers/board-1229-free.ts).
  if (carries121(boards.map(keyOf))) boards = as119(boards);
  const n = boards.length - M119.appended.length;
  const tail = boards.slice(n).map(keyOf);
  if (JSON.stringify(tail) !== JSON.stringify(M119.appended.map((a) => a.key))) {
    throw new Error(`the catalogue does not end with .119's appends in the fixture's order: it ends ${JSON.stringify(tail.slice(-3))}`);
  }
  return boards.slice(0, n);
}
