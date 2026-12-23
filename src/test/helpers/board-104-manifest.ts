/**
 * BOARD .104'S CATALOGUE CHANGES, AND THE CATALOGUE AS .103 LEFT IT.
 *
 * src/test/fixtures/board-104-manifest.json lists every change .104 makes to JOB_SOURCES: the appends after
 * .103's last board, the repoints in place, the renames and the two boards that leave. The board-104 test
 * proves the catalogue carries exactly that list. The .103 catalogue tests state what .103 did; they judge the
 * catalogue with .104's list undone (as103), so each stays a statement about .103 and none passes because .104
 * happened to leave its board alone.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { M111, keyed110 } from "./board-111-demand";
import { carries112 } from "./board-112-more";

const ROOT = resolve(__dirname, "../../..");

export type Repoint104 = { item: string; from: string; to: string; name: string; index103: number; index: number; total: number; inWindow: number; at: string; evidence: string };
export type Read1119 = { total: number; inWindow: number; at: string; read: { url: string; at: string; status: number }; robots: Array<{ url: string; at: string; status: number }> };
export type Append104 = {
  order: number; item: string; key: string; name: string; index: number; agency?: boolean; host?: string; ashbyGated: boolean;
  inWindow: number | null; basis: string; condition?: string; spacedToken?: boolean; aliases?: string[]; reads?: Read1119;
};
export type Manifest104 = {
  base: { ref: string; commit: string; catalogSize: number; appendedAfter: string };
  catalogue: { before: number; after: number; min: number; max: number };
  repointed: Repoint104[];
  appended: Append104[];
  aliases: Array<{ item: string; alias: string; line: string }>;
  renamed: Array<{ item: string; key: string; was: string; name: string; index: number }>;
  retired: Array<{ item: string; key: string; tokenSharedWith: string; index103: number }>;
  pruned: Array<{ item: string; key: string; carriedAs: string; index103: number }>;
  pruneIfDead: Array<{ item: string; key: string }>;
  retiredTwinKeysAdded: string[];
  workableOversizeHeld: string[];
  notAdded: Array<{ key: string | null; name: string | null; why: string }>;
};

export const M104 = JSON.parse(readFileSync(resolve(ROOT, "src/test/fixtures/board-104-manifest.json"), "utf8")) as Manifest104;

/** The boards that left in .104, at their .103 index, lowest first. */
export const LEFT_104: Array<[index103: number, key: string]> = [...M104.retired, ...M104.pruned]
  .map((r) => [r.index103, r.key] as [number, string]).sort((a, b) => a[0] - b[0]);

export type Board = { key: string; name: string };

/**
 * The catalogue as .103 carried it, rebuilt from this one: the appends cut from the end (they must be its last
 * boards, in the manifest's order), each repoint read as its old key and name, each rename as its old name, and
 * the two boards that left put back at their .103 index. Throws when the catalogue is not .103 plus the manifest.
 */
export function as103(boards: readonly Board[]): Board[] {
  // .111 undone first when the rows still carry it (helpers/board-111-demand.ts); a .110 view passes through.
  // .112 rides on .111, so a .112 view is undone through keyed110 too (helpers/board-112-more.ts).
  if (boards.length && (boards[boards.length - 1].key === M111.appended[M111.appended.length - 1].key || carries112(boards.map((b) => b.key)))) boards = keyed110(boards);
  const n = boards.length - M104.appended.length;
  const tail = boards.slice(n).map((b) => b.key);
  if (JSON.stringify(tail) !== JSON.stringify(M104.appended.map((a) => a.key))) {
    throw new Error(`the catalogue does not end with .104's appends in the manifest's order: it ends ${JSON.stringify(tail.slice(-3))}`);
  }
  const back = new Map(M104.repointed.map((r) => [r.to, r]));
  const was = new Map(M104.renamed.map((r) => [r.key, r.was]));
  const out = boards.slice(0, n).map((b) => {
    const r = back.get(b.key);
    if (r) return { key: r.from, name: oldNameOf(r) };
    return { key: b.key, name: was.get(b.key) ?? b.name };
  });
  for (const [i, k] of LEFT_104) out.splice(i, 0, { key: k, name: LEFT_NAMES[k] ?? "" });
  return out;
}

/** The names .103 carried for the two boards that left and the repoints whose name changed with the move. */
const LEFT_NAMES: Record<string, string> = { "workable:afg": "ApexFocusGroup", "lever:kraken123": "Kraken" };
const OLD_NAMES: Record<string, string> = { "greenhouse:cardflight": "CardFlight", "personio:egym": "Egym", "personio:futrue": "Futrue", "rippling:ujv": "Ujv" };
const oldNameOf = (r: Repoint104) => OLD_NAMES[r.from] ?? r.name;

/** The keys .103 carried, from a key list (names dropped). */
export const keys103 = (boards: readonly Board[]): string[] => as103(boards).map((b) => b.key);
