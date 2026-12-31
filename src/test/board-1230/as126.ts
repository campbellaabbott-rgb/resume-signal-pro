/**
 * THE CATALOGUE AS .126 LEFT IT: board .127's change (free jobs search R6,
 * src/test/board-1230/lca-perm-filers-boards-join-on-cleared-vendors.test.ts) undone. .126 itself moved no board (it
 * re-spelled the separators), so this is also .125's catalogue, and older catalogue tests judge the catalogue through
 * this before as124 and their own chain, so each stays a statement about the build it describes.
 * .127 only appends: this cuts the 357 boards appended after .126's last (Metric Search), in the order of
 * src/test/fixtures/board-1230-free-jobs-search-r6.json, and throws when they are not the last boards. No board moves,
 * is renamed or repointed, and RETIRED_TWIN_KEYS is unchanged, so there is no twins126.
 * (Kept beside the round's test, not in src/test/helpers/, which this round does not edit.)
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const APPENDED_127: readonly string[] = (
  JSON.parse(readFileSync(resolve(__dirname, "../fixtures/board-1230-free-jobs-search-r6.json"), "utf8")) as { appended: Array<{ key: string }> }
).appended.map((a) => a.key);

const keyOf = (s: { source: string; token: string }) => `${s.source}:${s.token}`;

export function as126<T extends { source: string; token: string; name: string }>(boards: readonly T[]): T[] {
  if (APPENDED_127.length !== 357) throw new Error(`the R6 fixture lists ${APPENDED_127.length} appends, not 357`);
  const n = boards.length - APPENDED_127.length;
  const tail = boards.slice(n).map(keyOf);
  if (JSON.stringify(tail) !== JSON.stringify(APPENDED_127)) {
    throw new Error(`the catalogue does not end with .127's appends: it ends ${JSON.stringify(tail.slice(-3))}`);
  }
  return boards.slice(0, n).map((s) => ({ ...s }));
}
