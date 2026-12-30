/**
 * BOARD .121'S EMPLOYERS (FREE JOBS, ROUND 2), AND THE CATALOGUE AS .119 AND .120 LEFT IT.
 *
 * src/test/fixtures/board-1229-free-jobs.json lists every board .121 appends after .119's last one. It changes
 * nothing else in JOB_SOURCES. The .119 tests (and, through helpers/board-116-more.ts, every older catalogue test)
 * judge the catalogue with .121 undone (as119), so each stays a statement about the build it describes.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "../../..");

export type Append121 = {
  key: string; name: string; agency?: boolean; total: number;
  /** Open jobs dated in the 30 days before readOn, by the feed's own date. */
  inWindow: number;
  newest: string;
  /** In-window postings whose title matches a term seekers searched (demand-led-1229). */
  searchedTerms: Record<string, number>;
  places: Record<string, number>;
  nameEvidence: string;
};
export type Manifest121 = {
  build: string;
  readOn: string;
  base: { ref: string; commit: string; catalogSize: number; appendedAfter: string };
  catalogue: { before: number; after: number };
  appended: Append121[];
  notAdded: Array<{ key: string; why: string }>;
};

export const M121 = JSON.parse(readFileSync(resolve(ROOT, "src/test/fixtures/board-1229-free-jobs.json"), "utf8")) as Manifest121;

const keyOf = (s: { source: string; token: string }) => `${s.source}:${s.token}`;

/** True when the rows still carry .121 (its last append is their last board). */
export function carries121(keys: readonly string[]): boolean {
  return M121.appended.length > 0 && keys.length > 0 && keys[keys.length - 1] === M121.appended[M121.appended.length - 1].key;
}

/** The catalogue as .119 and .120 carried it: .121's appends cut from the end. Throws when they are not its last boards. */
export function as119<T extends { source: string; token: string }>(boards: readonly T[]): T[] {
  const n = boards.length - M121.appended.length;
  const tail = boards.slice(n).map(keyOf);
  if (JSON.stringify(tail) !== JSON.stringify(M121.appended.map((a) => a.key))) {
    throw new Error(`the catalogue does not end with .121's appends in the fixture's order: it ends ${JSON.stringify(tail.slice(-3))}`);
  }
  return boards.slice(0, n);
}
