/**
 * THE CATALOGUE AS .137 LEFT IT: board .138's change (free jobs search R13,
 * src/test/board-1230/teamtailor-personio-recruitee-boards-employers-named-join.test.ts) undone, so older catalogue tests
 * judge the catalogue through this (as128 does it first), and each stays a statement about its build.
 * .138 only appends: this cuts the 69 boards appended after .137's last (Cloudywing Technologies), in the order of
 * src/test/fixtures/board-1230-free-jobs-search-r13.json, and throws when they are not the last boards. No board moves,
 * is renamed or repointed, and RETIRED_TWIN_KEYS is unchanged.
 * Since .139 it first undoes .139's appends (as138.ts), so callers keep judging .137's catalogue.
 * (Kept beside the round's test, not in src/test/helpers/, which this round does not edit.)
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { as138 } from "./as138";

export const APPENDED_138: readonly string[] = (
  JSON.parse(readFileSync(resolve(__dirname, "../fixtures/board-1230-free-jobs-search-r13.json"), "utf8")) as { appended: Array<{ key: string }> }
).appended.map((a) => a.key);

const keyOf = (s: { source: string; token: string }) => `${s.source}:${s.token}`;

export function as137<T extends { source: string; token: string; name: string }>(live: readonly T[]): T[] {
  // .139 (free jobs search R14) appends after .138: undo it first.
  const boards = as138(live);
  if (APPENDED_138.length !== 69) throw new Error(`the R13 fixture lists ${APPENDED_138.length} appends, not 69`);
  const n = boards.length - APPENDED_138.length;
  const tail = boards.slice(n).map(keyOf);
  if (JSON.stringify(tail) !== JSON.stringify(APPENDED_138)) {
    throw new Error(`the catalogue does not end with .138's appends: it ends ${JSON.stringify(tail.slice(-3))}`);
  }
  return boards.slice(0, n).map((s) => ({ ...s }));
}
