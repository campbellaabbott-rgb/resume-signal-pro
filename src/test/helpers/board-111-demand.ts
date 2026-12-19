/**
 * BOARD .111'S DEMAND ADDS, AND THE CATALOGUE AS .104-.110 LEFT IT.
 *
 * src/test/fixtures/board-1219-demand-adds.json lists every change .111 makes to JOB_SOURCES: two repoints in
 * place (Arrive Logistics onto Greenhouse, Ibotta off Workday onto Ashby) and one append after .104's last board
 * (SpotHero). The older catalogue tests judge the catalogue with .111 undone (as110), so each stays a statement
 * about the build it describes and none breaks because .111 appended after it.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { as111, carries112, twins111, M112 } from "./board-112-more";

const ROOT = resolve(__dirname, "../../..");

export type Repoint111 = { from: string; to: string; name: string; total: number; inWindow: number; twinKey: boolean };
export type Append111 = { key: string; name: string; total: number; inWindow: number };
export type Manifest111 = {
  build: string;
  base: { ref: string; commit: string; catalogSize: number; appendedAfter: string };
  catalogue: { before: number; after: number };
  repointed: Repoint111[];
  appended: Append111[];
  retiredTwinKeysAdded: string[];
  notAdded: Array<{ key: string; why: string }>;
};

export const M111 = JSON.parse(readFileSync(resolve(ROOT, "src/test/fixtures/board-1219-demand-adds.json"), "utf8")) as Manifest111;

/** What .110 named each repointed board, by its old key (the move changes no name). */
const OLD_NAMES: Record<string, string> = {};

const keyOf = (s: { source: string; token: string }) => `${s.source}:${s.token}`;
const split = (k: string) => [k.slice(0, k.indexOf(":")), k.slice(k.indexOf(":") + 1)] as const;

/**
 * The catalogue as .110 carried it: .111's appends cut from the end (they must be its last boards, in the
 * fixture's order) and each repoint read as its old vendor and token. Works on boards or on {key,name} rows.
 * Throws when the catalogue is not .110 plus the fixture.
 */
export function as110<T extends { source: string; token: string; name: string }>(boards: readonly T[]): T[] {
  // .112 undone first when the rows still carry it (helpers/board-112-more.ts); a .111 view passes through.
  if (carries112(boards.map(keyOf))) boards = as111(boards);
  const n = boards.length - M111.appended.length;
  const tail = boards.slice(n).map(keyOf);
  if (JSON.stringify(tail) !== JSON.stringify(M111.appended.map((a) => a.key))) {
    throw new Error(`the catalogue does not end with .111's appends in the fixture's order: it ends ${JSON.stringify(tail.slice(-3))}`);
  }
  const back = new Map(M111.repointed.map((r) => [r.to, r]));
  return boards.slice(0, n).map((b) => {
    const r = back.get(keyOf(b));
    if (!r) return b;
    const [source, token] = split(r.from);
    return { ...b, source, token, name: OLD_NAMES[r.from] ?? b.name } as T;
  });
}

/** The same, for rows already reduced to a key and a name. */
export function keyed110(boards: ReadonlyArray<{ key: string; name: string }>): Array<{ key: string; name: string }> {
  return as110(boards.map((b) => ({ ...split(b.key).reduce((o, v, i) => ({ ...o, [i ? "token" : "source"]: v }), {} as { source: string; token: string }), name: b.name })))
    .map((b) => ({ key: keyOf(b), name: b.name }));
}

/** RETIRED_TWIN_KEYS as .110 left it: .111's additions cut from the end (they must be its last keys). */
export function twins110(twins: readonly string[]): string[] {
  // .112's twin keys come after .111's; cut them first when they are there.
  const t112 = M112.retiredTwinKeysAdded;
  if (t112.length && JSON.stringify(twins.slice(-t112.length)) === JSON.stringify(t112)) twins = twins111(twins);
  const add = M111.retiredTwinKeysAdded;
  if (JSON.stringify(twins.slice(-add.length)) !== JSON.stringify(add)) throw new Error(`RETIRED_TWIN_KEYS does not end with .111's: ${JSON.stringify(twins.slice(-3))}`);
  return twins.slice(0, twins.length - add.length);
}
