/**
 * THE CATALOGUE AS .128 LEFT IT: board .133's change (free jobs search R12,
 * src/test/board-1230/lca-tail-and-staffing-filers-boards-join-on-cleared-vendors.test.ts) undone, so older catalogue
 * tests judge the catalogue through this before as127 and their own chain, and each stays a statement about its build.
 * .129-.132 moved no board (Recruitee paths, JOIN parked, detail reads), so this is also their catalogue.
 * .133 only appends: this cuts the 204 boards appended after .128's last (Verto Education), in the order of
 * src/test/fixtures/board-1230-free-jobs-search-r12.json, and throws when they are not the last boards. No board moves,
 * is renamed or repointed, and RETIRED_TWIN_KEYS is unchanged, so there is no twins128.
 * Since .138 it first undoes .138's appends (as137.ts), so callers keep judging .128's catalogue.
 * (Kept beside the round's test, not in src/test/helpers/, which this round does not edit.)
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { as137 } from "./as137";

export const APPENDED_133: readonly string[] = (
  JSON.parse(readFileSync(resolve(__dirname, "../fixtures/board-1230-free-jobs-search-r12.json"), "utf8")) as { appended: Array<{ key: string }> }
).appended.map((a) => a.key);

const keyOf = (s: { source: string; token: string }) => `${s.source}:${s.token}`;

export function as128<T extends { source: string; token: string; name: string }>(live: readonly T[]): T[] {
  // .138 (free jobs search R13) appends after .137 (this build re-stamped): undo it first.
  const boards = as137(live);
  if (APPENDED_133.length !== 204) throw new Error(`the R12 fixture lists ${APPENDED_133.length} appends, not 204`);
  const n = boards.length - APPENDED_133.length;
  const tail = boards.slice(n).map(keyOf);
  if (JSON.stringify(tail) !== JSON.stringify(APPENDED_133)) {
    throw new Error(`the catalogue does not end with .133's appends: it ends ${JSON.stringify(tail.slice(-3))}`);
  }
  return boards.slice(0, n).map((s) => ({ ...s }));
}
