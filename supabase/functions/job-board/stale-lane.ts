// Stale-board classification for a cold-slice "stale lane". WIRED in 2026-09-09.69: the lane sits between
// the retry lane and the base slice, STALE_PER_SLICE = 3 boards at most; a board older than STALE_LANE_MIN_AGE_H
// is the lane's business until STALE_TRIES_MAX tries leave it unresolved; status publishes
// staleLane { ..., excludedUnresolved: unresolvedTokens(tries) }. The full plan: the notes doc, t105-41.
// Rationale: docs/job-board-index-notes.md#t105-41

/** Boards the stale lane may add to one cold slice. A ceiling, not a plan. */
export const STALE_PER_SLICE = 3;
/** Minimum stamp age, in hours, before a board is the stale lane's business. */
export const STALE_LANE_MIN_AGE_H = 72;
/** Fetches the lane spends on one board before calling it unresolved. */
export const STALE_TRIES_MAX = 4;
// Rationale: docs/job-board-index-notes.md#n1377-export-const-stale_exclude_max
export const STALE_EXCLUDE_MAX = 400;
// Rationale: docs/job-board-index-notes.md#n1545-export-const-prototype_names-readonly-st
export const PROTOTYPE_NAMES: readonly string[] = Object.getOwnPropertyNames(Object.prototype);

/** One row of get_stalest_boards(), as PostgREST returns it. */
export interface StaleRow {
  stale_token: string;
  stale_vendor: string | null;
  stamped_at: string;
  age_min: number;
  posting_rows: number;
  live_rows: number;
  newest_effective: string | null;
}

export type StaleClass =
  /** The token is a property of Object.prototype; every token-keyed Record misreads it. Decided first. */
  | "prototype_name"
  /** No sources.ts entry: the rotation never visits it, so no fetch can refresh its stamp. */
  | "uncatalogued"
  /** In the OVERSIZE_BOARDS registry: the list response aborts over the byte budget before a stamp can land. */
  | "oversize"
  /** Its vendor is under the circuit breaker: zero feeds are gated out of processing, so no stamp. */
  | "quarantined"
  /** In the dormancy skip-list: probed on DORMANT_RECHECK_MS cadence, owned by dormancy.ts. */
  | "dormant"
  /** In a failure streak: the retry lane owns its cadence. */
  | "failing"
  /** The stale lane already fetched it STALE_TRIES_MAX times and no stamp landed. A human's, now. */
  | "unresolved"
  /** Catalogued, vendor healthy, no failure, dormancy or oversize record: the rotation has not reached it. The lane's candidate. */
  | "unexplained";

// Rationale: docs/job-board-index-notes.md#n1546-export-interface-stalecontext
export interface StaleContext {
  /** Every token in JOB_SOURCES. */
  catalogued: ReadonlySet<string>;
  /** Vendors under the circuit breaker (meta vendor_breaker.quarantined). */
  quarantinedVendors: ReadonlySet<string>;
  /** Tokens of the boards in OVERSIZE_BOARDS (meta oversize_boards.boards). */
  oversize: ReadonlySet<string>;
  /** Tokens in board_failures.dormant (own keys). */
  dormant: ReadonlySet<string>;
  /** Tokens in board_failures.failedAt or .streaks (own keys). */
  failing: ReadonlySet<string>;
  /** Stale-lane attempts per token (meta stale_lane.tries). */
  tries: ReadonlyMap<string, number>;
  /** Override for STALE_TRIES_MAX; tests use it, the wiring should not. */
  triesMax?: number;
}

export interface StaleVerdict {
  token: string;
  cls: StaleClass;
  /** One sentence a human can act on; never a guess dressed as a fact. */
  reason: string;
  row: StaleRow;
}

// Rationale: docs/job-board-index-notes.md#n1378-export-function-isprototypename-token-st
export function isPrototypeName(token: string): boolean {
  return typeof token === "string" && token in Object.prototype;
}

// Rationale: docs/job-board-index-notes.md#n1379-export-function-tokensof-rec-unknown-set
export function tokensOf(rec: unknown): Set<string> {
  if (rec === null || typeof rec !== "object" || Array.isArray(rec)) return new Set();
  return new Set(Object.keys(rec as Record<string, unknown>).map((k) => {
    const at = k.indexOf(":");
    return at < 0 ? k : k.slice(at + 1);
  }));
}

// Rationale: docs/job-board-index-notes.md#n1547-export-function-keysof-rec-unknown-set
export function keysOf(rec: unknown): Set<string> {
  if (rec === null || typeof rec !== "object" || Array.isArray(rec)) return new Set();
  return new Set(Object.keys(rec as Record<string, unknown>));
}

/** Meta stale_lane.tries -> Map. Non-integer or negative counts are dropped. */
export function readStaleTries(v: unknown): Map<string, number> {
  const out = new Map<string, number>();
  const tries = v !== null && typeof v === "object" && !Array.isArray(v)
    ? (v as { tries?: unknown }).tries
    : undefined;
  if (tries === null || typeof tries !== "object" || Array.isArray(tries)) return out;
  for (const [k, n] of Object.entries(tries as Record<string, unknown>)) {
    if (Number.isInteger(n) && (n as number) > 0) out.set(k, n as number);
  }
  return out;
}

/** Map -> the JSON shape meta stores. Own properties only, so any token is safe to write. */
export function writeStaleTries(tries: ReadonlyMap<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, n] of tries) out[k] = n;
  return out;
}

// Rationale: docs/job-board-index-notes.md#n1380-export-function-bumpstaletries
export function bumpStaleTries(
  tries: ReadonlyMap<string, number>,
  fetched: readonly string[],
  okTokens: ReadonlySet<string>,
): Map<string, number> {
  const out = new Map(tries);
  for (const t of out.keys()) if (okTokens.has(t)) out.delete(t);
  for (const t of fetched) {
    if (okTokens.has(t)) out.delete(t);
    else out.set(t, (out.get(t) ?? 0) + 1);
  }
  return out;
}

// Rationale: docs/job-board-index-notes.md#n1381-export-function-unresolvedtokens
export function unresolvedTokens(
  tries: ReadonlyMap<string, number>,
  triesMax: number = STALE_TRIES_MAX,
): string[] {
  const out: string[] = [];
  for (const [t, n] of tries) if (n >= triesMax) out.push(t);
  return out;
}

// Rationale: docs/job-board-index-notes.md#n1382-export-function-staleexclusion
export function staleExclusion(
  ctx: { oversize: Iterable<string>; tries: ReadonlyMap<string, number>; triesMax?: number },
  max: number = STALE_EXCLUDE_MAX,
): string[] {
  const triesMax = ctx.triesMax ?? STALE_TRIES_MAX;
  const out = new Set<string>(PROTOTYPE_NAMES);
  for (const t of ctx.oversize) if (typeof t === "string" && t) out.add(t);
  for (const t of unresolvedTokens(ctx.tries, triesMax)) out.add(t);
  return [...out].slice(0, Math.max(max, 0));
}

// Rationale: docs/job-board-index-notes.md#n1383-export-function-classifystale-rows-reado
export function classifyStale(rows: readonly StaleRow[], ctx: StaleContext): StaleVerdict[] {
  const triesMax = ctx.triesMax ?? STALE_TRIES_MAX;
  const out: StaleVerdict[] = [];
  for (const row of rows) {
    const token = row.stale_token;
    const vendor = row.stale_vendor ?? "";
    const facts = `${row.posting_rows} rows, ${row.live_rows} live, stamped ${row.stamped_at} (${Math.round(row.age_min / 60)} h)`;
    let cls: StaleClass;
    let reason: string;
    if (isPrototypeName(token)) {
      cls = "prototype_name";
      reason = `'${token}' is a property of Object.prototype: every Record<string, …> keyed by token reads a function or accessor for it instead of undefined (deepCursors, dormancy streaks/dormant). It must not enter any lane until those maps are Maps; ${facts}.`;
    } else if (!ctx.catalogued.has(token)) {
      cls = "uncatalogued";
      reason = `no sources.ts entry, so the rotation never visits it and no fetch can refresh its stamp; its rows persist while the orphan prune is blocked (catalogSize < catalogHighwater); ${facts}.`;
    } else if (ctx.oversize.has(token)) {
      cls = "oversize";
      reason = `in OVERSIZE_BOARDS: the ${vendor || "vendor"} list response aborts over the byte budget before parse, so no stamp can land while it stays over; ${facts}.`;
    } else if (vendor && ctx.quarantinedVendors.has(vendor)) {
      cls = "quarantined";
      reason = `vendor '${vendor}' is under the circuit breaker: its zero feeds are gated out of processing, so the stamp waits for the quarantine to lift; ${facts}.`;
    } else if (ctx.dormant.has(token)) {
      cls = "dormant";
      reason = `in the dormancy skip-list after DEAD_BOARD_THRESHOLD failures; probed once per DORMANT_RECHECK_MS by dormancy.ts, not by this lane; ${facts}.`;
    } else if (ctx.failing.has(token)) {
      cls = "failing";
      reason = `in a failure streak; the retry lane owns its backoff, and a stale lane fetching it too would spend two budgets on one dead feed; ${facts}.`;
    } else if ((ctx.tries.get(token) ?? 0) >= triesMax) {
      cls = "unresolved";
      reason = `the stale lane fetched it ${ctx.tries.get(token)} times and no stamp landed (the fetch succeeds but the stamp does not, or it fails without entering a streak); a human has to look; ${facts}.`;
    } else {
      cls = "unexplained";
      reason = `catalogued, vendor healthy, no failure, dormancy or oversize record: the rotation has not reached it; the stale lane's candidate; ${facts}.`;
    }
    out.push({ token, cls, reason, row });
  }
  return out;
}

// Rationale: docs/job-board-index-notes.md#n1548-export-function-selectstalelane
export function selectStaleLane(
  verdicts: readonly StaleVerdict[],
  opts: { perSlice: number; exclude: ReadonlySet<string> },
): string[] {
  return verdicts
    .filter((v) => v.cls === "unexplained" && !opts.exclude.has(v.token))
    .slice()
    .sort((a, b) => b.row.age_min - a.row.age_min)
    .slice(0, Math.max(opts.perSlice, 0))
    .map((v) => v.token);
}

/** Per-class counts for /status. Every class appears, zero included, so a missing key never reads as "none". */
export function countByClass(verdicts: readonly StaleVerdict[]): Record<StaleClass, number> {
  const out: Record<StaleClass, number> = {
    prototype_name: 0, uncatalogued: 0, oversize: 0, quarantined: 0,
    dormant: 0, failing: 0, unresolved: 0, unexplained: 0,
  };
  for (const v of verdicts) out[v.cls] += 1;
  return out;
}
