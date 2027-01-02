/**
 * THE CATALOGUE AS .138 LEFT IT: board .139's change (free jobs search R14,
 * src/test/board-1230/lca-perm-tail-non-tech-filers-boards-join-on-cleared-vendors.test.ts) undone, so older catalogue
 * tests judge the catalogue through this (as137 does it first), and each stays a statement about its build.
 * .139 only appends: this cuts the 117 boards appended after .138's last (International Recruiting), in the order of
 * src/test/fixtures/board-1230-free-jobs-search-r14.json, and throws when they are not the last boards. No board moves,
 * is renamed or repointed, and RETIRED_TWIN_KEYS is unchanged.
 * (Kept beside the round's test, not in src/test/helpers/, which this round does not edit.)
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const APPENDED_139: readonly string[] = (
  JSON.parse(readFileSync(resolve(__dirname, "../fixtures/board-1230-free-jobs-search-r14.json"), "utf8")) as { appended: Array<{ key: string }> }
).appended.map((a) => a.key);

const keyOf = (s: { source: string; token: string }) => `${s.source}:${s.token}`;

export function as138<T extends { source: string; token: string; name: string }>(boards: readonly T[]): T[] {
  if (APPENDED_139.length !== 117) throw new Error(`the R14 fixture lists ${APPENDED_139.length} appends, not 117`);
  const n = boards.length - APPENDED_139.length;
  const tail = boards.slice(n).map(keyOf);
  if (JSON.stringify(tail) !== JSON.stringify(APPENDED_139)) {
    throw new Error(`the catalogue does not end with .139's appends: it ends ${JSON.stringify(tail.slice(-3))}`);
  }
  return boards.slice(0, n).map((s) => ({ ...s }));
}
