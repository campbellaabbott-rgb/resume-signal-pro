/**
 * BOARD .112'S MORE EMPLOYERS, AND THE CATALOGUE AS .111 LEFT IT.
 *
 * src/test/fixtures/board-1219-more-employers.json lists every change .112 makes to JOB_SOURCES: boards whose
 * employer moved onto a CLEAR vendor, repointed in place, and appends after .111's last board. The .111 tests
 * (and, through helpers/board-111-demand.ts, every older catalogue test) judge the catalogue with .112 undone
 * (as111), so each stays a statement about the build it describes.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { as113, carries115 } from "./board-115-more";

const ROOT = resolve(__dirname, "../../..");

export type Repoint112 = { from: string; to: string; name: string; total: number; inWindow: number; twinKey: boolean };
export type Append112 = { key: string; name: string; total: number; inWindow: number; agency?: boolean };
export type Manifest112 = {
  build: string;
  base: { ref: string; commit: string; catalogSize: number; appendedAfter: string };
  catalogue: { before: number; after: number };
  repointed: Repoint112[];
  appended: Append112[];
  retiredTwinKeysAdded: string[];
  notAdded: Array<{ key: string; why: string }>;
};

export const M112 = JSON.parse(readFileSync(resolve(ROOT, "src/test/fixtures/board-1219-more-employers.json"), "utf8")) as Manifest112;

const keyOf = (s: { source: string; token: string }) => `${s.source}:${s.token}`;
const split = (k: string) => [k.slice(0, k.indexOf(":")), k.slice(k.indexOf(":") + 1)] as const;

/** True when the rows still carry .112 (its last append is their last board, or .115's, which sits on it). */
export function carries112(keys: readonly string[]): boolean {
  if (carries115(keys)) return true;
  return M112.appended.length > 0 && keys.length > 0 && keys[keys.length - 1] === M112.appended[M112.appended.length - 1].key;
}

/**
 * The catalogue as .111 carried it: .112's appends cut from the end (they must be its last boards, in the
 * fixture's order) and each repoint read as its old vendor and token. A repoint changes no name. Throws when
 * the catalogue is not .111 plus the fixture.
 */
export function as111<T extends { source: string; token: string; name: string }>(boards: readonly T[]): T[] {
  // .115 undone first when the rows still carry it (helpers/board-115-more.ts); a .113 view passes through.
  if (carries115(boards.map(keyOf))) boards = as113(boards);
  const n = boards.length - M112.appended.length;
  const tail = boards.slice(n).map(keyOf);
  if (JSON.stringify(tail) !== JSON.stringify(M112.appended.map((a) => a.key))) {
    throw new Error(`the catalogue does not end with .112's appends in the fixture's order: it ends ${JSON.stringify(tail.slice(-3))}`);
  }
  const back = new Map(M112.repointed.map((r) => [r.to, r]));
  return boards.slice(0, n).map((b) => {
    const r = back.get(keyOf(b));
    if (!r) return b;
    const [source, token] = split(r.from);
    // .112's repoints carry no host, brand or pages of their own; the old board had none either.
    return { ...b, source, token } as T;
  });
}

/** The same, for rows already reduced to a key and a name. */
export function keyed111(boards: ReadonlyArray<{ key: string; name: string }>): Array<{ key: string; name: string }> {
  return as111(boards.map((b) => { const [source, token] = split(b.key); return { source, token, name: b.name }; }))
    .map((b) => ({ key: keyOf(b), name: b.name }));
}

/** RETIRED_TWIN_KEYS as .111 left it: .112's additions cut from the end (they must be its last keys). */
export function twins111(twins: readonly string[]): string[] {
  const add = M112.retiredTwinKeysAdded;
  if (!add.length) return [...twins];
  if (JSON.stringify(twins.slice(-add.length)) !== JSON.stringify(add)) throw new Error(`RETIRED_TWIN_KEYS does not end with .112's: ${JSON.stringify(twins.slice(-3))}`);
  return twins.slice(0, twins.length - add.length);
}
