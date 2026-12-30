/**
 * CATEGORY RAILS (round 10): horizontal lists on /companies, each a way to
 * browse employers by one plain rule. EVERY RAIL'S RULE IS HERE, in RAILS,
 * and nowhere else: the page draws what `buildRails` returns, and the rule
 * sentence each rail shows (CategoryRails.tsx, railRule) states the same
 * thresholds, read from the constants below. A rail is a way to browse, never
 * a grade: no rail ranks employers by anything but the one figure its rule
 * names, and the editorial rails keep the well-known list's own order.
 *
 * THREE KINDS OF RULE, all over data the page already has:
 *   editorial  a mark set by hand in well-known.ts: the sector (`category`),
 *              the tier, or the startup mark. Members are the entries the
 *              page resolved to a carried board with open roles (resolveKnown:
 *              an entry counted 0, or that no reader could count, is skipped).
 *   big        the board's open roles at the last count (the list's own count,
 *              or the tile's), at least BIG_OPEN_MIN, largest first.
 *   fact       a figure read from the board's newest dated open roles
 *              (get_company_directory_facts): the remote share, or the
 *              early-career count. Only over the employers this page has read,
 *              and the rule says so.
 *
 * WHO CAN BE IN A RAIL. Only an employer: a board two hiring systems share
 * (collided) has no employer-level facts and is left out of the big and fact
 * rails; so is a board any of whose read roles carries the staffing flag,
 * and USAJOBS (a listing site). A big-employer row the list carries must be
 * vouched for: one of the well-known entries, or read with agency === false
 * (a row whose facts did not answer is left out, never guessed in).
 *
 * A RAIL WITH FEWER THAN RAIL_MIN MEMBERS IS NOT SHOWN: two companies are not
 * a list. While an editorial rail's entries are still being counted it is
 * "loading" only when enough are pending to make RAIL_MIN; otherwise hidden.
 * The fact and big rails are hidden until RAIL_MIN members are known (they
 * have nothing honest to draw a placeholder for).
 */
import {
  DIRECTORY_READ_MAX, INSIGHT_MIN_READ, TILE_MIN_READ, isMost, readShare, rolesHref,
  type BoardFacts, type DirectoryRow, type KnownTile,
} from "./directory-model";
import type { KnownCategory, WellKnownEntry } from "./well-known";

/** A rail with fewer members is not drawn. */
export const RAIL_MIN = 3;
/** The most tiles one rail draws. */
export const RAIL_MAX = 8;
/** Entries an editorial rail asks the readers about: RAIL_MAX and a few spare, for an entry skipped at 0. */
export const RAIL_ASK = RAIL_MAX + 2;
/** "Big employers hiring": at least this many open roles at the last count. */
export const BIG_OPEN_MIN = 1000;
/** "Mostly remote": more than half (isMost) of at least this many roles read. */
export const REMOTE_MIN_READ = INSIGHT_MIN_READ;
/** "Hiring early-career": at least this many early-career roles among the roles read ... */
export const ENTRY_RAIL_MIN = 5;
/** ... over at least this many roles read (the tile's own floor). */
export const ENTRY_MIN_READ = TILE_MIN_READ;
/** The startup mark (well-known.ts `startup`): founded in this year or later ... */
export const STARTUP_FOUNDED_FROM = 2010;
/** ... and checked by hand on this day. */
export const STARTUP_CHECKED = "2026-12-30";

/** USAJOBS's board token (lander-model USAJOBS_SOURCE; not imported, to keep that module's tables out of this chunk). */
const USAJOBS_TOKEN = "usajobs";

export type RailId = "startups" | "big" | "ai" | "bigtech" | "remote" | "entry" | "health" | "finance" | "retail" | "government";
export type RailLink = "roles" | "remote" | "entry";

export type RailDef =
  | { id: RailId; featured: boolean; kind: "editorial"; pick: (e: WellKnownEntry) => boolean; link: "roles"; sector?: KnownCategory }
  | { id: RailId; featured: boolean; kind: "big"; link: "roles" }
  | { id: RailId; featured: boolean; kind: "fact"; fact: "remote" | "entry"; link: RailLink };

const sector = (c: KnownCategory) => (e: WellKnownEntry) => e.category === c;

/** THE RULES, in the page's order. The two featured rails sit above the well-known tiles. */
export const RAILS: readonly RailDef[] = [
  { id: "startups", featured: true, kind: "editorial", pick: (e) => e.startup === true, link: "roles" },
  { id: "big", featured: true, kind: "big", link: "roles" },
  { id: "ai", featured: false, kind: "editorial", pick: sector("ai"), link: "roles", sector: "ai" },
  { id: "bigtech", featured: false, kind: "editorial", pick: (e) => e.category === "tech" && e.tier === 1, link: "roles", sector: "tech" },
  { id: "remote", featured: false, kind: "fact", fact: "remote", link: "remote" },
  { id: "entry", featured: false, kind: "fact", fact: "entry", link: "entry" },
  { id: "health", featured: false, kind: "editorial", pick: sector("health"), link: "roles", sector: "health" },
  { id: "finance", featured: false, kind: "editorial", pick: sector("finance"), link: "roles", sector: "finance" },
  { id: "retail", featured: false, kind: "editorial", pick: sector("retail"), link: "roles", sector: "retail" },
  { id: "government", featured: false, kind: "editorial", pick: sector("government"), link: "roles", sector: "government" },
];

/**
 * The well-known entries the editorial rails ask about: each rail's first RAIL_ASK, once each, in list
 * order. READ COST: the page asks for the featured rails' entries at once and for the other rails'
 * only once their place on the page nears the screen (`featured` picks which set).
 */
export function railCandidates(entries: readonly WellKnownEntry[], featured?: boolean): WellKnownEntry[] {
  const want = new Set<WellKnownEntry>();
  for (const r of RAILS) if (r.kind === "editorial" && (featured === undefined || r.featured === featured)) entries.filter(r.pick).slice(0, RAIL_ASK).forEach((e) => want.add(e));
  return entries.filter((e) => want.has(e));
}

export interface RailMember {
  row: DirectoryRow;
  /** Where the tile links: the row's /jobs search, narrowed the way the rail's rule counts. */
  href: string;
  /** The fact rails' figure: the remote share, or the early-career count, with the roles read. */
  note: { kind: "remote"; k: number; n: number } | { kind: "entry"; k: number; n: number } | null;
}
export interface Rail { def: RailDef; state: "ready" | "loading"; members: RailMember[] }

export interface RailInput {
  entries: readonly WellKnownEntry[];
  /** The resolved (or still-loading) tile for a well-known entry; undefined when not asked or skipped. */
  tileFor: (e: WellKnownEntry) => KnownTile | undefined;
  /** The list's own rows (its 200 largest boards, with their dated counts). */
  listRows: readonly DirectoryRow[];
  /** A scope's facts: undefined while asked, null when none. */
  factsFor: (scope: string[]) => BoardFacts | null | undefined;
  /** A facts read is in flight: the big rail holds its place ("loading") while it could still fill. */
  factsPending?: boolean;
}

/** The /jobs address a rail's tile links to. */
export function railHref(row: DirectoryRow, link: RailLink): string {
  if (link === "remote") return `${rolesHref(row.scope)}&mode=remote`;
  if (link === "entry") return rolesHref(row.scope, { experience: "entry" });
  return row.href ?? rolesHref(row.scope);
}

/** A row that may stand in a big or fact rail: an employer, not a shared name or a listing site. */
function employerRow(row: DirectoryRow, facts: BoardFacts | null | undefined, vouched: boolean): boolean {
  if (row.collided || row.token === USAJOBS_TOKEN || row.scope.includes(USAJOBS_TOKEN)) return false;
  if (facts?.agency === true) return false;
  return vouched || facts?.agency === false;
}

export function buildRails(input: RailInput): Rail[] {
  const { entries, tileFor, listRows, factsFor } = input;
  // The pool the big and fact rails choose from: every resolved well-known tile, then the list's rows,
  // each board once (a list row a tile already stands for is dropped).
  const knownTokens = new Set(entries.flatMap((e) => e.tokens));
  const seen = new Set<string>();
  const pool: Array<{ row: DirectoryRow; vouched: boolean }> = [];
  const add = (row: DirectoryRow, vouched: boolean) => {
    const toks = [row.token, ...row.scope];
    if (toks.some((x) => seen.has(x))) return;
    toks.forEach((x) => seen.add(x));
    pool.push({ row, vouched });
  };
  for (const e of entries) { const tile = tileFor(e); if (tile?.row && !tile.loading) add(tile.row, true); }
  for (const r of listRows) add(r, r.scope.some((x) => knownTokens.has(x)));

  const out: Rail[] = [];
  for (const def of RAILS) {
    if (def.kind === "editorial") {
      const tiles = entries.filter(def.pick).slice(0, RAIL_ASK).map((e) => tileFor(e)).filter((x): x is KnownTile => !!x);
      const ready = tiles.filter((x) => !x.loading && x.row && x.row.open !== null && x.row.open > 0);
      const pending = tiles.filter((x) => x.loading).length;
      const members = ready.slice(0, RAIL_MAX).map((x) => ({ row: x.row!, href: railHref(x.row!, def.link), note: null }));
      if (members.length >= RAIL_MIN) out.push({ def, state: "ready", members });
      else if (members.length + pending >= RAIL_MIN) out.push({ def, state: "loading", members });
      continue;
    }
    if (def.kind === "big") {
      const big = pool.filter(({ row }) => row.open !== null && row.open >= BIG_OPEN_MIN);
      const members = big
        .filter(({ row, vouched }) => employerRow(row, factsFor(row.scope), vouched))
        .map(({ row }, i) => ({ row, i }))
        .sort((a, b) => b.row.open! - a.row.open! || a.i - b.i)
        .slice(0, RAIL_MAX)
        .map(({ row }) => ({ row, href: railHref(row, def.link), note: null }));
      // Rows still waiting on their facts could yet join: hold the rail's place rather than pop it in.
      const undecided = big.filter(({ row, vouched }) => !vouched && !row.collided && factsFor(row.scope) === undefined).length;
      if (members.length >= RAIL_MIN) out.push({ def, state: "ready", members });
      else if (input.factsPending && members.length + undecided >= RAIL_MIN) out.push({ def, state: "loading", members: [] });
      continue;
    }
    const scored = pool.flatMap(({ row, vouched }, i): Array<{ row: DirectoryRow; i: number; key: number; note: NonNullable<RailMember["note"]> }> => {
      const f = factsFor(row.scope);
      if (!f || f.read <= 0 || !employerRow(row, f, vouched) || row.open === null || row.open <= 0) return [];
      if (def.fact === "remote") {
        if (f.read < REMOTE_MIN_READ || f.remote === null || !isMost(f.remote, f.read)) return [];
        return [{ row, i, key: readShare(f.remote, f.read) ?? 0, note: { kind: "remote" as const, k: f.remote, n: f.read } }];
      }
      if (f.read < ENTRY_MIN_READ || f.entry === null || f.entry < ENTRY_RAIL_MIN) return [];
      return [{ row, i, key: f.entry, note: { kind: "entry" as const, k: f.entry, n: f.read } }];
    });
    const members = scored
      .sort((a, b) => b.key - a.key || a.i - b.i)
      .slice(0, RAIL_MAX)
      .map(({ row, note }) => ({ row, href: railHref(row, def.link), note }));
    if (members.length >= RAIL_MIN) out.push({ def, state: "ready", members });
  }
  return out;
}

/** Re-exported for the rule sentences: the most roles a fact rail reads per board. */
export { DIRECTORY_READ_MAX };
