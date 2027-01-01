/**
 * BOARD .115'S EMPLOYERS, AND THE CATALOGUE AS .113 LEFT IT.
 *
 * src/test/fixtures/board-1221-more-jobs.json lists every board .115 appends after .113's last one. It changes
 * nothing else in JOB_SOURCES. The .113 tests (and, through helpers/board-112-more.ts, every older catalogue
 * test) judge the catalogue with .115 undone (as113), so each stays a statement about the build it describes.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { as115, carries119 } from "./board-116-more";

const ROOT = resolve(__dirname, "../../..");

export type Append115 = {
  key: string; name: string; host?: string; agency?: boolean; total: number;
  /** Open jobs dated in the last 30 days in the feed; null where the vendor's feed carries no date (JazzHR). */
  inWindow: number | null;
  /** JazzHR only: the datePosted of the posting pages read on 2026-12-21; at least one is inside 30 days. */
  sampled?: string[];
  nameEvidence: string;
};
export type Manifest115 = {
  build: string;
  readOn: string;
  base: { ref: string; commit: string; catalogSize: number; appendedAfter: string };
  catalogue: { before: number; after: number };
  appended: Append115[];
  notAdded: Array<{ key: string; why: string }>;
};

export const M115 = JSON.parse(readFileSync(resolve(ROOT, "src/test/fixtures/board-1221-more-jobs.json"), "utf8")) as Manifest115;

const keyOf = (s: { source: string; token: string }) => `${s.source}:${s.token}`;

/** True when the rows still carry .115 (its last append is their last board, or .119's, which sits on it). */
export function carries115(keys: readonly string[]): boolean {
  if (carries119(keys)) return true;
  return M115.appended.length > 0 && keys.length > 0 && keys[keys.length - 1] === M115.appended[M115.appended.length - 1].key;
}

/** The catalogue as .113 and .114 carried it: .115's appends cut from the end. Throws when they are not its last boards. */
export function as113<T extends { source: string; token: string }>(boards: readonly T[]): T[] {
  // .119 undone first when the rows still carry it (helpers/board-116-more.ts).
  if (carries119(boards.map(keyOf))) boards = as115(boards);
  const n = boards.length - M115.appended.length;
  const tail = boards.slice(n).map(keyOf);
  if (JSON.stringify(tail) !== JSON.stringify(M115.appended.map((a) => a.key))) {
    throw new Error(`the catalogue does not end with .115's appends in the fixture's order: it ends ${JSON.stringify(tail.slice(-3))}`);
  }
  return boards.slice(0, n);
}
