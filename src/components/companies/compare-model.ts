/**
 * COMPARE (round 11): two or three companies side by side, from the facts the
 * page already read. Nothing new is fetched and nothing is ranked.
 *
 * EVERY CELL CARRIES ITS OWN BASIS AND DATE. The page holds figures from
 * three moments: the list's count (or a tile's own count), the facts read of
 * each board's newest dated open roles, and the daily 02:30 UTC count behind
 * the 30-day trend. A comparison that printed them in one column under one
 * date would mix them, so each cell keeps the time its own reader gives, and
 * a cell whose reader gave no time is not printed at all.
 *
 * THE SAME GATES AS THE TILES (TileInsights): a share or a place only over at
 * least TILE_MIN_READ roles read, a pay range only over PAY_RANGE_MIN_N roles
 * stating pay, early-career only when some were found, and nothing at all
 * employer-level for a board name two hiring systems share. A missing figure
 * is null, never 0: the table prints a blank cell.
 */
import {
  PAY_RANGE_MIN_N, TILE_MIN_READ, hasEntryRoles, shareOf, trendChange, trendDays,
  type BoardFacts, type DirectoryRow,
} from "./directory-model";

/** The most companies the comparison holds at once. */
export const COMPARE_MAX = 3;
/** The fewest the comparison opens with. */
export const COMPARE_MIN = 2;

export type CompareRowId = "open" | "field" | "remote" | "pay" | "week" | "payRange" | "entry" | "newest" | "places" | "trend";
/** The rows, in the order the table prints them. */
export const COMPARE_ROWS: readonly CompareRowId[] = ["open", "field", "remote", "pay", "week", "payRange", "entry", "newest", "places", "trend"];

/** What one company of the comparison is: its row, the facts read for its scope, and the list's count time. */
export interface CompareSubject {
  row: DirectoryRow;
  /** undefined while the read is in flight; null when nothing answered. */
  facts: BoardFacts | null | undefined;
  /** The list's count time, for a figure the list counted (a row without its own openAt). */
  countedAt: string | null;
  /**
   * Round 12: the facts read for this company is still in flight (facts is
   * undefined and its reader has neither failed nor been found missing). Its
   * cells show a loading bar, never a blank that reads as "no reading".
   */
  pending?: boolean;
  /**
   * Round 12: a company brought in from its own page (?compare=) or restored
   * from this tab's last comparison, which the list does not carry: its open
   * figure is the facts reader's own count (open_n, with its own time), the
   * same count the well-known tiles print.
   */
  openFromFacts?: boolean;
}

export type CompareCell =
  | { kind: "open"; n: number; at: string }
  | { kind: "share"; k: number; n: number; at: string }
  | { kind: "field"; field: string; k: number; n: number; at: string }
  | { kind: "week"; k: number; floor: boolean; pooled: boolean; n: number; at: string }
  | { kind: "payRange"; lo: number; hi: number; currency: string; k: number; n: number; at: string }
  | { kind: "entry"; k: number; n: number; at: string }
  | { kind: "newest"; on: string; at: string }
  | { kind: "places"; places: string[]; n: number; at: string }
  | { kind: "trend"; from: number; to: number; change: number; direction: "up" | "down" | "flat"; start: string; end: string };

export type CompareColumn = Record<CompareRowId, CompareCell | null>;

const dated = (s: string | null | undefined): s is string => typeof s === "string" && Number.isFinite(Date.parse(s));

/** One company's cells: each only where its reader answered, over a big enough base, with a date. */
export function compareColumn(s: CompareSubject): CompareColumn {
  const { row } = s;
  const col: CompareColumn = { open: null, field: null, remote: null, pay: null, week: null, payRange: null, entry: null, newest: null, places: null, trend: null };
  // The open figure: the row's own count time, else the list's (the figure came from the list).
  const openAt = row.openAt ?? s.countedAt;
  const f = s.facts ?? null;
  if (row.open !== null && dated(openAt)) col.open = { kind: "open", n: row.open, at: openAt };
  else if (row.open === null && s.openFromFacts && f && f.openN !== null && dated(f.openAt)) col.open = { kind: "open", n: f.openN, at: f.openAt };
  if (row.collided) return col;
  if (f?.trend) {
    const { from, to, change, direction } = trendChange(f.trend);
    const days = trendDays(f.trend);
    col.trend = { kind: "trend", from, to, change, direction, start: days[0], end: days[days.length - 1] };
  }
  if (!f || f.read <= 0 || !dated(f.readAt)) return col;
  const at = f.readAt;
  const n = f.read;
  const enough = n >= TILE_MIN_READ;
  if (enough && f.topField && f.topFieldN) col.field = { kind: "field", field: f.topField, k: f.topFieldN, n, at };
  if (enough && shareOf(f.remote, n) !== null) col.remote = { kind: "share", k: f.remote!, n, at };
  if (enough && shareOf(f.pay, n) !== null) col.pay = { kind: "share", k: f.pay!, n, at };
  if (f.posted7d !== null) col.week = { kind: "week", k: f.posted7d, floor: f.posted7dCapped, pooled: !!f.pooled, n, at };
  if (f.payRange && f.payRange.n >= PAY_RANGE_MIN_N) col.payRange = { kind: "payRange", lo: f.payRange.lo, hi: f.payRange.hi, currency: f.payRange.currency, k: f.payRange.n, n, at };
  if (hasEntryRoles(f) && f.entry !== null) col.entry = { kind: "entry", k: f.entry, n, at };
  if (dated(f.newestAt)) col.newest = { kind: "newest", on: f.newestAt, at };
  if (enough && f.places.length > 0) col.places = { kind: "places", places: f.places.slice(0, 2).map((p) => p.place), n, at };
  return col;
}

/**
 * True when a company's cell for this row is still being read: its column has
 * nothing there yet and its facts are in flight. A board name two hiring
 * systems share is never read for an employer-level fact, so it waits for
 * none (the page never marks a collided row pending at all).
 */
export function compareCellPending(s: Pick<CompareSubject, "row" | "pending" | "openFromFacts">, col: CompareColumn, id: CompareRowId): boolean {
  if (!s.pending || col[id] !== null) return false;
  if (id === "open") return s.row.open === null && !!s.openFromFacts;
  return !s.row.collided;
}

/**
 * The rows some company can fill: a row every column leaves blank is not
 * printed. While a company's facts are still in flight, a row it may yet
 * fill is kept (round 12), so the table does not grow rows under the reader
 * as the answers land.
 */
export function compareRowsShown(cols: CompareColumn[], subjects: ReadonlyArray<Pick<CompareSubject, "row" | "pending" | "openFromFacts">> = []): CompareRowId[] {
  return COMPARE_ROWS.filter((id) => cols.some((c, i) => c[id] !== null || (subjects[i] ? compareCellPending(subjects[i], c, id) : false)));
}

/**
 * COMPARE FROM A COMPANY'S OWN PAGE (round 12): /companies?compare=<token>
 * adds that company to the comparison on arrival. The name rides along so a
 * board the directory list does not carry is still named by its data, never
 * by its address.
 */
export const COMPARE_PARAM = "compare";
export const COMPARE_NAME_PARAM = "name";
export function compareHref(token: string, name: string): string {
  return `/companies?${COMPARE_PARAM}=${encodeURIComponent(token)}&${COMPARE_NAME_PARAM}=${encodeURIComponent(name)}`;
}

/**
 * WHETHER A COMPANY'S FACTS ARE STILL BEING READ (round 13, r12 review L6),
 * from the facts reader's state. A board asked right now is pending even when
 * an earlier ask failed: a retried read shows "Still reading", not the blank
 * that means "no reading". Outside field mode only (field mode reads another
 * reader), never for a board name two systems share, never once the reader
 * is known missing.
 */
export function compareSubjectPending(
  row: Pick<DirectoryRow, "scope" | "collided">,
  facts: BoardFacts | null | undefined,
  reader: { unavailable: boolean; failedTokens: ReadonlySet<string>; asking?: ReadonlySet<string> },
  fieldMode: boolean,
): boolean {
  if (fieldMode || row.collided || reader.unavailable) return false;
  if (reader.asking && row.scope.some((tok) => reader.asking!.has(tok))) return true;
  return facts === undefined && !row.scope.some((tok) => reader.failedTokens.has(tok));
}

/**
 * THE COMPARISON OUTLIVES A VISIT TO A COMPANY PAGE (round 12). It lived in
 * the page's state alone, so opening a company from the tray and coming back
 * emptied it. It is kept for this tab only (sessionStorage), as the tokens,
 * names and scopes the reader chose; never a figure, which is read again.
 */
export const COMPARE_STORE_KEY = "rb.companies.compare.v1";
export interface StoredCompare { token: string; name: string; scope: string[] }

export function readStoredCompare(storage: Pick<Storage, "getItem"> | null | undefined): StoredCompare[] {
  try {
    const raw = storage?.getItem(COMPARE_STORE_KEY);
    if (!raw) return [];
    const xs = JSON.parse(raw) as unknown;
    if (!Array.isArray(xs)) return [];
    const out: StoredCompare[] = [];
    for (const x of xs) {
      const o = x as Partial<StoredCompare> | null;
      if (!o || typeof o.token !== "string" || !o.token || typeof o.name !== "string" || !o.name.trim()) continue;
      const scope = Array.isArray(o.scope) ? o.scope.filter((t): t is string => typeof t === "string" && !!t) : [];
      if (out.some((y) => y.token === o.token)) continue;
      out.push({ token: o.token, name: o.name, scope: scope.length ? scope : [o.token] });
      if (out.length >= COMPARE_MAX) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function writeStoredCompare(storage: Pick<Storage, "setItem" | "removeItem"> | null | undefined, rows: ReadonlyArray<Pick<DirectoryRow, "token" | "name" | "scope">>): void {
  try {
    if (!storage) return;
    if (rows.length === 0) storage.removeItem(COMPARE_STORE_KEY);
    else storage.setItem(COMPARE_STORE_KEY, JSON.stringify(rows.slice(0, COMPARE_MAX).map((r) => ({ token: r.token, name: r.name, scope: r.scope }))));
  } catch { /* storage refused (private mode, quota): the comparison lives for this page only */ }
}

/**
 * THE COMPANY KEPT FOR LATER OUTLIVES A VISIT TOO (round 14, r13 review L3).
 * An arrival the full comparison refused is offered as "Add <name>" once a
 * place frees; it lived in page state, so opening a company page from the
 * tray and coming back dropped it. It is kept beside the comparison, for this
 * tab only, as its token, name and scope; never a figure.
 */
export const COMPARE_KEPT_STORE_KEY = "rb.companies.compareKept.v1";
export function readStoredKept(storage: Pick<Storage, "getItem"> | null | undefined): StoredCompare | null {
  try {
    const raw = storage?.getItem(COMPARE_KEPT_STORE_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as Partial<StoredCompare> | null;
    if (!o || typeof o.token !== "string" || !o.token || typeof o.name !== "string" || !o.name.trim()) return null;
    const scope = Array.isArray(o.scope) ? o.scope.filter((t): t is string => typeof t === "string" && !!t) : [];
    return { token: o.token, name: o.name, scope: scope.length ? scope : [o.token] };
  } catch {
    return null;
  }
}
export function writeStoredKept(storage: Pick<Storage, "setItem" | "removeItem"> | null | undefined, row: Pick<DirectoryRow, "token" | "name" | "scope"> | null): void {
  try {
    if (!storage) return;
    if (!row) storage.removeItem(COMPARE_KEPT_STORE_KEY);
    else storage.setItem(COMPARE_KEPT_STORE_KEY, JSON.stringify({ token: row.token, name: row.name, scope: row.scope }));
  } catch { /* storage refused: the kept company lives for this page only */ }
}

/** The list's row for a board: by its token, its row's (cut) scope, or its whole group. */
export function listedRowFor(token: string, listRows: ReadonlyArray<DirectoryRow>, groupOf: (token: string) => string | null = () => null): DirectoryRow | undefined {
  const g = groupOf(token);
  return listRows.find((r) => r.token === token || r.scope.includes(token) || (g !== null && r.token === g));
}

/**
 * The rows a seeded comparison starts with: each stored or asked-for company
 * matched to the list's own row (by any board in its scope), else a row of
 * its own whose open figure the facts reader counts (`openFromFacts`). An
 * asked-for company already in the comparison is not added twice; one past
 * COMPARE_MAX is left out. `collided` marks a board name two systems share.
 */
export function seedCompare(
  wanted: ReadonlyArray<StoredCompare>,
  listRows: ReadonlyArray<DirectoryRow>,
  collided: (token: string) => boolean,
  /**
   * The row token whose WHOLE group holds a board (review M1): a row's scope
   * is cut to what its link serves, so a page for a group's 14th board is
   * still that group's row, never a second row printing one board's count
   * under the employer's name.
   */
  groupOf: (token: string) => string | null = () => null,
): { rows: DirectoryRow[]; fromFacts: Set<string> } {
  const rows: DirectoryRow[] = [];
  const fromFacts = new Set<string>();
  for (const w of wanted) {
    if (rows.length >= COMPARE_MAX) break;
    const listed = listedRowFor(w.token, listRows, groupOf);
    // A board with no name but its own address is never named by it.
    if (!listed && (w.name.trim() === "" || w.scope.includes(w.name.trim()) || w.name.trim() === w.token)) continue;
    const row: DirectoryRow = listed ?? {
      token: w.token,
      name: w.name,
      scope: w.scope.length ? [...w.scope] : [w.token],
      open: null,
      group: w.scope.length > 1,
      collided: (w.scope.length ? w.scope : [w.token]).some(collided),
    };
    if (rows.some((r) => compareKey(r) === compareKey(row))) continue;
    if (!listed) fromFacts.add(compareKey(row));
    rows.push(row);
  }
  return { rows, fromFacts };
}

/** A company is one comparison entry: the row's own board token names it. */
export const compareKey = (row: Pick<DirectoryRow, "token">): string => row.token;

/**
 * Adds a row, or takes it out when it is already there. Adding to a full
 * comparison changes nothing and says so (`refused`), so the page can tell
 * the reader rather than drop the oldest choice behind their back.
 */
export function toggleCompare(list: DirectoryRow[], row: DirectoryRow, max = COMPARE_MAX): { list: DirectoryRow[]; refused: boolean; added: boolean } {
  const key = compareKey(row);
  if (list.some((r) => compareKey(r) === key)) return { list: list.filter((r) => compareKey(r) !== key), refused: false, added: false };
  if (list.length >= max) return { list, refused: true, added: false };
  return { list: [...list, row], refused: false, added: true };
}

/**
 * A COMPANY ARRIVING FROM ITS OWN PAGE (round 12; round 13 for r12 review L4).
 * The tab's stored comparison is seeded first; then the asked-for board is
 * matched to its list row. What the page says about it:
 * - "added": it joined the comparison;
 * - "already": it was in it already (under its own or its row's token), and
 *   the reader is told so rather than hearing nothing;
 * - "kept": the comparison was full, so it is KEPT for later: the tray offers
 *   "Add <name>" once a place frees, instead of dropping the request;
 * - null: nothing was asked, or the board has no name from data.
 */
export type ArrivalSaid = "added" | "already" | "kept" | null;
export interface ArrivalPlan {
  rows: DirectoryRow[];
  fromFacts: Set<string>;
  said: ArrivalSaid;
  /** The name the page says, for "added", "already" and "kept". */
  name: string;
  /** The company waiting for a free place ("kept"). */
  kept: { row: DirectoryRow; fromFacts: boolean } | null;
}
export function planArrival(opts: {
  stored: ReadonlyArray<StoredCompare>;
  asked: string;
  askedName: string;
  listRows: ReadonlyArray<DirectoryRow>;
  collided: (token: string) => boolean;
  groupOf?: (token: string) => string | null;
  max?: number;
  /** This tab's company kept for later (readStoredKept): offered again unless compared already or a new arrival is kept instead. */
  storedKept?: StoredCompare | null;
}): ArrivalPlan {
  const { stored, asked, askedName, listRows, collided } = opts;
  const groupOf = opts.groupOf ?? (() => null);
  const max = opts.max ?? COMPARE_MAX;
  const base = seedCompare(stored, listRows, collided, groupOf);
  const plan = arrivalOf(base, asked, askedName, listRows, collided, groupOf, max);
  if (plan.kept || !opts.storedKept) return plan;
  const again = seedCompare([opts.storedKept], listRows, collided, groupOf);
  const row = again.rows[0];
  if (!row || plan.rows.some((r) => compareKey(r) === compareKey(row) || r.scope.includes(opts.storedKept!.token))) return plan;
  return { ...plan, kept: { row, fromFacts: again.fromFacts.has(compareKey(row)) } };
}

function arrivalOf(
  base: { rows: DirectoryRow[]; fromFacts: Set<string> },
  asked: string,
  askedName: string,
  listRows: ReadonlyArray<DirectoryRow>,
  collided: (token: string) => boolean,
  groupOf: (token: string) => string | null,
  max: number,
): ArrivalPlan {
  const none: ArrivalPlan = { rows: base.rows, fromFacts: base.fromFacts, said: null, name: "", kept: null };
  if (!asked) return none;
  const listed = listedRowFor(asked, listRows, groupOf);
  // A name equal to the board's own address is no name (r12 review L2).
  const name = listed?.name ?? (askedName === asked ? "" : askedName);
  // Already compared, under its own token or its row's, even with no name from the address (review L4).
  const have = base.rows.find((r) => r.token === asked || r.scope.includes(asked) || (listed !== undefined && compareKey(r) === compareKey(listed)));
  if (have) return { ...none, said: "already", name: have.name };
  const one = seedCompare([{ token: listed?.token ?? asked, name, scope: listed ? listed.scope : [asked] }], listRows, collided, groupOf);
  const row = one.rows[0];
  if (!row) return none;
  if (base.rows.some((r) => compareKey(r) === compareKey(row) || r.token === asked || r.scope.includes(asked))) {
    return { ...none, said: "already", name: row.name };
  }
  if (base.rows.length >= max) {
    return { ...none, said: "kept", name: row.name, kept: { row, fromFacts: one.fromFacts.has(compareKey(row)) } };
  }
  const fromFacts = new Set(base.fromFacts);
  if (one.fromFacts.has(compareKey(row))) fromFacts.add(compareKey(row));
  return { rows: [...base.rows, row], fromFacts, said: "added", name: row.name, kept: null };
}
