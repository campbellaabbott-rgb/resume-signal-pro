/**
 * THE CATALOGUE AS .127 LEFT IT: board .128's change (free jobs search R7,
 * src/test/board-1230/a-board-another-system-names-joins-under-its-own-company-key.test.ts) undone, so older catalogue
 * tests judge the catalogue through this before as126 and their own chain, and each stays a statement about its build.
 * .128 only appends: this cuts the 16 boards appended after .127's last (Techstra Solutions), in the order of
 * src/test/fixtures/board-1230-free-jobs-search-r7.json, and throws when they are not the last boards. No board moves,
 * is renamed or repointed, and RETIRED_TWIN_KEYS is unchanged, so there is no twins127.
 * (Kept beside the round's test, not in src/test/helpers/, which this round does not edit.)
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const APPENDED_128: readonly string[] = (
  JSON.parse(readFileSync(resolve(__dirname, "../fixtures/board-1230-free-jobs-search-r7.json"), "utf8")) as { appended: Array<{ key: string }> }
).appended.map((a) => a.key);

const keyOf = (s: { source: string; token: string }) => `${s.source}:${s.token}`;

export function as127<T extends { source: string; token: string; name: string }>(boards: readonly T[]): T[] {
  if (APPENDED_128.length !== 16) throw new Error(`the R7 fixture lists ${APPENDED_128.length} appends, not 16`);
  const n = boards.length - APPENDED_128.length;
  const tail = boards.slice(n).map(keyOf);
  if (JSON.stringify(tail) !== JSON.stringify(APPENDED_128)) {
    throw new Error(`the catalogue does not end with .128's appends: it ends ${JSON.stringify(tail.slice(-3))}`);
  }
  return boards.slice(0, n).map((s) => ({ ...s }));
}
