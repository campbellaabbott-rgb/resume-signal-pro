/**
 * The refresh worker's per-board steps, lifted out of index.ts and RUN.
 *
 * index.ts cannot be imported (it calls Deno.serve at load and imports from
 * esm.sh), so these cut two spans of the worker loop out of the RAW source
 * (esbuild drops the comments), bind the loop's own names to stubs, and run
 * them:
 *
 *   runGate   — turns of the loop up to the fetch: queue.shift, the
 *               dormancy skip, the start gate (the shipped canStart closure
 *               over the shipped startGate), the yield, the reservation size
 *               and the cold-cursor count. Answers which board was started,
 *               or what deferred it.
 *   runVisit  — everything between the board's first fetch and its success
 *               path: the light re-read, the streamed read, the landed count,
 *               boardsDone, and the failure/oversize branch. Answers what the
 *               visit read, streamed, deferred, failed or registered.
 *   runLaneTakes, runDeepLane, runCompose — the lane sizes at a shed level,
 *               the deep lane's selection block, and the composed slice, so a
 *               test can run a whole slice through runGate (n426).
 *   runWaitLane — the oversize board a cold slice streams first (CAP-8's
 *               waiting board, from the registry) and the slice it heads.
 *
 * A miss throws: the code moved, and the harness must be re-pointed on
 * purpose rather than pass on nothing.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { transformSync } from "esbuild";
import { startGate } from "../../../supabase/functions/job-board/start-gate";
import { lightReread, lightRereadStats, type LightRereadStats } from "../../../supabase/functions/job-board/light-reread";
import { nextWaiting, noteOversize, type OversizeEntry } from "../../../supabase/functions/job-board/oversize-registry";
import { cursorAfterFailure } from "../../../supabase/functions/job-board/read-window";
import { selectDeepLane } from "../../../supabase/functions/job-board/deep-lane";
import { STALE_PER_SLICE } from "../../../supabase/functions/job-board/stale-lane";
import { outageGate, outageKindOf, type OutageRead } from "../../../supabase/functions/job-board/vendor-outage";

export const INDEX_PATH = resolve(__dirname, "../../../supabase/functions/job-board/index.ts");
const RAW = (): string => readFileSync(INDEX_PATH, "utf8");

const between = (src: string, from: string, to: string, what: string, inclusive = false): string => {
  const a = src.indexOf(from);
  const b = a < 0 ? -1 : src.indexOf(to, a + from.length);
  if (a < 0 || b < 0) throw new Error(`${what}: anchor not found in index.ts — re-point this harness`);
  return src.slice(a, inclusive ? b + to.length : b);
};

const compile = (ts: string, params: string[]) => {
  let js: string;
  try {
    js = transformSync(ts, { loader: "ts" }).code;
  } catch (e) {
    throw new Error(`the lifted source does not compile (${e instanceof Error ? e.message : String(e)})\n--- lifted ---\n${ts}`);
  }
  return new Function(...params, `${js}\nreturn __run;`);
};

/** WORKABLE_OVERSIZE_HELD as index.ts spells it (D7). */
export const workableHeld = (): Set<string> => {
  const m = RAW().match(/^const WORKABLE_OVERSIZE_HELD: ReadonlySet<string> = new Set\(\[([^\]]*)\]\);/m);
  if (!m) throw new Error("const WORKABLE_OVERSIZE_HELD not found at the top level of index.ts");
  return new Set([...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]));
};

/** Live values of index.ts's own constants, read off the source. */
export const constOf = (name: string): number => {
  const m = RAW().match(new RegExp(`^const ${name} = ([0-9_]+);`, "m"));
  if (!m) throw new Error(`const ${name} not found at the top level of index.ts`);
  return Number(m[1].replace(/_/g, ""));
};

type Board = { source: string; token: string; name?: string; pages?: number };

// ── runGate ─────────────────────────────────────────────────────────────────

export interface GateEnv {
  queue: Board[];
  fetchedInSlice?: number;
  inFlightReserve?: number;
  boardsDone?: number;
  boardBudget?: number;
  elapsedMs?: number;
  heapMb?: number | undefined;
  spinsSoFar?: number;
  dormant?: string[];
  base?: string[];
  baseAttempted?: number;
  /** Board keys already started or skipped as dormant this slice (n446); the run adds to a copy. */
  consumed?: string[];
  inHotPhase?: boolean;
  /** Loop turns to run before giving up (default 1). A deferral or a yield ends a turn; a start ends the run. */
  turns?: number;
  /** Vendors OUT at the slice's start (breaker-1219): one sample board each, the rest held. */
  outVendors?: string[];
}
export interface GateOut {
  /** The board the turn started, or null when it deferred, skipped, yielded or found the queue empty. */
  started: string | null;
  reserve?: number;
  deferred: string[];
  queue: string[];
  waitedMs: number[];
  sizeStopped: boolean;
  wallStopped: boolean;
  heapStopped: boolean;
  baseAttempted: number;
  /** Board keys started or skipped as dormant, the run's turns included. */
  consumed: string[];
  /** Board keys held unread because their vendor is OUT (breaker-1219). */
  held: string[];
  /** The worker left the loop (the queue was empty), as opposed to moving on to its next turn. */
  exited: boolean;
}

export function runGate(env: GateEnv): Promise<GateOut> {
  const raw = RAW();
  const canStartDecl = between(raw, "const canStart = ", "\n  });\n", "the canStart closure", true);
  const loop = between(raw, "const s = queue.shift();", "inFlightReserve += reserve;", "the worker loop's start gate");
  const names = [
    "env", "queue", "skipTokens", "boardKeyOf", "yieldsByToken", "YIELD_SPIN_LIMIT", "budgetSkipped", "setTimeout",
    "inHotPhase", "deepTokens", "CAPPED_VISIT_VENDORS", "MAX_POSTINGS_PER_VISIT", "COLD_BOARD_RESERVE", "baseTokens",
    "baseConsumed", "startGate", "SLICE_POSTING_BUDGET", "sliceWallStart", "SLICE_WALL_BUDGET_MS", "memStamp", "HEAP_SOFT_LIMIT_MB", "boardBudget",
    "outGate", "outageHeld", "outageReads", "outageKindOf",
  ];
  const run = compile(`async function __run() {
    let fetchedInSlice = env.fetchedInSlice, inFlightReserve = env.inFlightReserve, boardsDone = env.boardsDone, baseAttempted = env.baseAttempted;
    let sizeStopped = false, wallStopped = false, heapStopped = false;
    ${canStartDecl}
    for (let __turn = 0; __turn < env.turns; __turn++) {
      ${loop}
      return { started: s.token, reserve, baseAttempted, sizeStopped, wallStopped, heapStopped, exited: false };
    }
    return { started: null, baseAttempted, sizeStopped, wallStopped, heapStopped, exited: false };
  }`, names);
  const queue = env.queue.map((b) => ({ name: b.token, ...b }));
  const deferred: string[] = [];
  const waitedMs: number[] = [];
  const consumed = new Set<string>(env.consumed ?? []);
  const held = new Set<string>();
  const first = env.queue[0];
  const yields = new Map<string, number>(first && env.spinsSoFar ? [[first.token, env.spinsSoFar]] : []);
  const scope: Record<string, unknown> = {
    env: { fetchedInSlice: env.fetchedInSlice ?? 0, inFlightReserve: env.inFlightReserve ?? 0, boardsDone: env.boardsDone ?? 0, baseAttempted: env.baseAttempted ?? 0, turns: env.turns ?? 1 },
    queue,
    skipTokens: new Set(env.dormant ?? []),
    boardKeyOf: (s: Board) => s.token,
    yieldsByToken: yields,
    YIELD_SPIN_LIMIT: constOf("YIELD_SPIN_LIMIT"),
    budgetSkipped: deferred,
    setTimeout: (f: () => void, ms: number) => { waitedMs.push(ms); f(); },
    inHotPhase: env.inHotPhase ?? false,
    deepTokens: new Set<string>(),
    CAPPED_VISIT_VENDORS: new Set<string>(),
    MAX_POSTINGS_PER_VISIT: constOf("MAX_POSTINGS_PER_VISIT"),
    COLD_BOARD_RESERVE: constOf("COLD_BOARD_RESERVE"),
    baseTokens: new Set(env.base ?? []),
    baseConsumed: consumed,
    startGate,
    SLICE_POSTING_BUDGET: constOf("SLICE_POSTING_BUDGET"),
    sliceWallStart: Date.now() - (env.elapsedMs ?? 1_000),
    SLICE_WALL_BUDGET_MS: constOf("SLICE_WALL_BUDGET_MS"),
    memStamp: () => ("heapMb" in env ? (env.heapMb === undefined ? {} : { heapMb: env.heapMb }) : { heapMb: 40 }),
    HEAP_SOFT_LIMIT_MB: constOf("HEAP_SOFT_LIMIT_MB"),
    boardBudget: env.boardBudget ?? constOf("MAX_BOARDS_PER_SLICE"),
    outGate: outageGate(new Set(env.outVendors ?? [])),
    outageHeld: held,
    outageReads: [] as OutageRead[],
    outageKindOf,
  };
  return (run(...names.map((n) => scope[n])) as () => Promise<Omit<GateOut, "deferred" | "queue" | "waitedMs" | "held"> | undefined>)().then((o) => ({
    started: null, sizeStopped: false, wallStopped: false, heapStopped: false, baseAttempted: env.baseAttempted ?? 0, exited: true,
    ...(o ?? {}),
    deferred, queue: queue.map((b) => b.token), waitedMs, consumed: [...consumed], held: [...held],
  }));
}

// ── runVisit ────────────────────────────────────────────────────────────────

type Read = { jobs: unknown[]; raw: unknown } | null;
export interface VisitEnv {
  board: Board;
  /** The first fetch's verdict ("" with a non-null firstRead when it landed). */
  failReason: string;
  firstRead?: Read;
  /** What fetchBoard answers on a further read: the read, or a failure verdict. */
  reread?: (call: { light: boolean; startOffset: number }) => { read: Read; reason?: string };
  /** The set refuses this board (enrolDynamicLight answers false). */
  refuse?: boolean;
  lightAtStart?: boolean;
  /** The start gate's verdict for the re-read. */
  gate?: string;
  base?: boolean;
  baseAttempted?: number;
  inFlightReserve?: number;
  reserve?: number;
  stats?: LightRereadStats;
  done?: Set<string>;
  /** SLIM_SPECS as the span sees it (default none: nothing streams). */
  slimSpecs?: Record<string, unknown>;
  /** What the streamed read (readOversizeBoard) answers, told whether the board is light when it starts. */
  stream?: (call: { light: boolean }) => Read;
  /** The slice is in its hot phase (CAP-8: no streamed read then). */
  hot?: boolean;
  /** Streamed reads this slice has already made (CAP-8: one at most). */
  streamedBefore?: number;
  /** Workable details=false reads this slice has already made (D7: one at most). */
  bareBefore?: number;
  /** The heap the preflight reads (default 40 MB). */
  heapMb?: number;
  /** How long the slice has run when the visit starts (default 1 s): CAP-8's and D7's clock. */
  elapsedMs?: number;
  /** The registry before the visit (default empty). */
  registry?: Map<string, OversizeEntry>;
  /** What the Workable details=false read (readWorkableBare, D7) answers. */
  bare?: () => Read;
  /** WORKABLE_OVERSIZE_HELD as the span sees it (default: the shipped set). */
  held?: ReadonlySet<string>;
}
export interface VisitOut {
  r: Read;
  failReason: string;
  fetchCalls: Array<{ light: boolean; startOffset: number; reserveDuring: number }>;
  /** Each streamed read: whether the board was light (so its list URL the light one) and the reservation during it. */
  streamCalls: Array<{ light: boolean; reserveDuring: number }>;
  /** Each Workable details=false read (D7) and the reservation during it. */
  bareCalls: Array<{ token: string; reserveDuring: number }>;
  /** The slice's streamed-read count after the visit (CAP-8). */
  streamed: number;
  /** The slice's details=false read count after the visit (D7). */
  bare: number;
  /** Boards the vendor refused for load this visit (BB-09). */
  rateLimited: string[];
  enrolCalls: number;
  light: boolean;
  fetchedInSlice: number;
  boardsDone: number;
  baseAttempted: number;
  inFlightReserve: number;
  deferred: string[];
  oversized: string[];
  failed: string[];
  registry: Map<string, OversizeEntry>;
  gateAsked: unknown[];
  stats: LightRereadStats;
  /** Age-band visits the span recorded (a base-slice board only; a failed read records null bands). */
  agedVisits: Array<{ key: string; source: string; hot: boolean; bands: unknown }>;
  /** What the visit told the vendor-outage breaker (breaker-1219): ok, and the failure it named. */
  outageNotes: Array<{ ok: boolean; why: string }>;
}

export async function runVisit(env: VisitEnv): Promise<VisitOut> {
  const raw = RAW();
  const fetchAt = raw.indexOf("r = await fetchBoard(s, (m) => { failReason = m; }, deepCursors.get(s.token) ?? 0, wdParts);");
  if (fetchAt < 0) throw new Error("the worker's first fetch moved — re-point this harness");
  const release = "finally { inFlightReserve -= reserve; }";
  const startAt = raw.indexOf(release, fetchAt);
  const endAt = raw.indexOf("const cursorBefore = deepCursors.get(s.token) ?? 0;", startAt);
  if (startAt < 0 || endAt < 0) throw new Error("the worker's post-fetch span moved — re-point this harness");
  const span = raw.slice(startAt + release.length, endAt);
  const names = [
    "env", "s", "reserve", "client", "lightReread", "LIGHT_CAPABLE_VENDORS", "isLight", "enrolDynamicLight", "canStart", "fetchBoard",
    "lightRereadDone", "lightStats", "SLIM_SPECS", "sliceWallStart", "STREAM_READ_BUDGET_MS", "SLICE_WALL_BUDGET_MS", "memStamp",
    "HEAP_SOFT_LIMIT_MB", "readOversizeBoard", "freshCutoffMs", "breadcrumb", "deepLane", "deepTokens", "oversized", "noteOversize",
    "OVERSIZE_BOARDS", "SHARED_TOKENS", "budgetSkipped", "failed", "waitUntil", "boardFailures", "boardKeyOf", "cursorAfterFailure",
    "deepCursors", "baseTokens", "inHotPhase", "sliceReads", "SLIM_ELEMENT_BYTES", "SLIM_RETAINED_BYTES", "WORKABLE_OVERSIZE_HELD",
    "readWorkableBare", "MAX_RESPONSE_BYTES", "tallied", "agedVisits", "noteRead",
  ];
  const run = compile(`async function __run() {
    let r = env.r, failReason = env.failReason, inFlightReserve = env.inFlightReserve, fetchedInSlice = 0, boardsDone = 0;
    let baseAttempted = env.baseAttempted, oversizeDirty = false, deepCursorsDirty = false;
    env.reserveNow = () => inFlightReserve;
    for (let __once = 0; __once < 1; __once++) {
      ${span}
    }
    return { r, failReason, inFlightReserve, fetchedInSlice, boardsDone, baseAttempted };
  }`, names);
  const s = { name: env.board.token, ...env.board };
  const key = `${s.source}:${s.token}`;
  const lightSet = new Set<string>(env.lightAtStart ? [key] : []);
  const fetchCalls: VisitOut["fetchCalls"] = [];
  const streamCalls: VisitOut["streamCalls"] = [];
  const bareCalls: VisitOut["bareCalls"] = [];
  const sliceReads = { streamed: env.streamedBefore ?? 0, bare: env.bareBefore ?? 0, rateLimited: [] as string[], rawNoRows: [] as string[], srPartial: [] as string[] };
  let enrolCalls = 0;
  const gateAsked: unknown[] = [];
  const registry = env.registry ?? new Map<string, OversizeEntry>();
  const deferred: string[] = [], oversized: string[] = [], failed: string[] = [];
  const agedVisits: VisitOut["agedVisits"] = [];
  const outageNotes: VisitOut["outageNotes"] = [];
  const stats = env.stats ?? lightRereadStats();
  const inner: { r: Read; failReason: string; inFlightReserve: number; baseAttempted: number; reserveNow?: () => number } = {
    r: env.firstRead ?? null, failReason: env.failReason, inFlightReserve: env.inFlightReserve ?? 7, baseAttempted: env.baseAttempted ?? 0,
  };
  const scope: Record<string, unknown> = {
    env: inner,
    s,
    reserve: env.reserve ?? 40,
    client: { from: () => ({ upsert: () => Promise.resolve({ error: null }) }) },
    lightReread,
    LIGHT_CAPABLE_VENDORS: new Set(["greenhouse"]),
    isLight: (b: Board) => lightSet.has(`${b.source}:${b.token}`),
    enrolDynamicLight: async (_c: unknown, b: Board) => {
      enrolCalls++;
      if (env.refuse) return false;
      lightSet.add(`${b.source}:${b.token}`);
      return true;
    },
    canStart: (newBoard: unknown) => { gateAsked.push(newBoard); return env.gate ?? "ok"; },
    fetchBoard: async (b: Board, onFail: (m: string) => void, startOffset: number) => {
      const light = lightSet.has(`${b.source}:${b.token}`);
      fetchCalls.push({ light, startOffset, reserveDuring: inner.reserveNow!() });
      const out = env.reread ? env.reread({ light, startOffset }) : { read: null, reason: "HTTP 500" };
      if (!out.read) onFail(out.reason ?? "");
      return out.read;
    },
    lightRereadDone: env.done ?? new Set<string>(),
    lightStats: stats,
    SLIM_SPECS: env.slimSpecs ?? {},
    sliceWallStart: Date.now() - (env.elapsedMs ?? 1_000),
    STREAM_READ_BUDGET_MS: constOf("STREAM_READ_BUDGET_MS"),
    SLICE_WALL_BUDGET_MS: constOf("SLICE_WALL_BUDGET_MS"),
    memStamp: () => ({ heapMb: env.heapMb ?? 40 }),
    HEAP_SOFT_LIMIT_MB: constOf("HEAP_SOFT_LIMIT_MB"),
    readOversizeBoard: async (b: Board) => {
      const light = lightSet.has(`${b.source}:${b.token}`);
      streamCalls.push({ light, reserveDuring: inner.reserveNow!() });
      return env.stream ? env.stream({ light }) : null;
    },
    freshCutoffMs: 0,
    breadcrumb: async () => {},
    deepLane: null,
    deepTokens: new Set<string>(),
    oversized,
    noteOversize,
    OVERSIZE_BOARDS: registry,
    SHARED_TOKENS: new Set<string>(),
    budgetSkipped: deferred,
    failed,
    waitUntil: (p: unknown) => p,
    boardFailures: { streaks: {} },
    boardKeyOf: (b: Board) => b.token,
    cursorAfterFailure,
    deepCursors: new Map<string, number>(),
    baseTokens: new Set(env.base ? [s.token] : []),
    inHotPhase: env.hot ?? false,
    sliceReads,
    SLIM_ELEMENT_BYTES: constOf("SLIM_ELEMENT_BYTES"),
    SLIM_RETAINED_BYTES: constOf("SLIM_RETAINED_BYTES"),
    WORKABLE_OVERSIZE_HELD: env.held ?? workableHeld(),
    readWorkableBare: async (b: Board) => {
      bareCalls.push({ token: b.token, reserveDuring: inner.reserveNow!() });
      return env.bare ? env.bare() : null;
    },
    MAX_RESPONSE_BYTES: constOf("MAX_RESPONSE_BYTES"),
    tallied: () => env.base ?? false,
    agedVisits,
    noteRead: (ok: boolean, why = "") => { outageNotes.push({ ok, why }); },
  };
  const out = await (run(...names.map((n) => scope[n])) as () => Promise<{ r: Read; failReason: string; inFlightReserve: number; fetchedInSlice: number; boardsDone: number; baseAttempted: number }>)();
  return { ...out, fetchCalls, streamCalls, bareCalls, streamed: sliceReads.streamed, bare: sliceReads.bare, rateLimited: sliceReads.rateLimited, enrolCalls, light: lightSet.has(key), deferred, oversized, failed, registry, gateAsked, stats, agedVisits, outageNotes };
}

// ── lanes ───────────────────────────────────────────────────────────────────

export interface LaneTakes {
  effColdSlice: number; effConcurrency: number; effDeepPerSlice: number; effHotSlice: number;
  effBootstrapPerSlice: number; effStalePerSlice: number; deepTake: number; retryTake: number; bootstrapTake: number;
}

/** The shipped lane-size block at a shed level. `consts` overrides a top-level constant (e.g. a rolled-back take). */
export function runLaneTakes(shedLevel: 0 | 1 | 2, consts: Record<string, number> = {}): LaneTakes {
  const span = between(RAW(), "const shedColdSlice = ", "if (shedLevel > 0) {", "the lane-size block");
  const code = transformSync(`function __probe() {\n${span}\n}`, { loader: "ts" }).code;
  const names = [...new Set(code.match(/\b[A-Z][A-Z0-9_]{2,}\b/g) ?? [])];
  const run = compile(`function __run() {
    ${span}
    return { effColdSlice, effConcurrency, effDeepPerSlice, effHotSlice, effBootstrapPerSlice, effStalePerSlice, deepTake, retryTake, bootstrapTake };
  }`, ["shedLevel", ...names]);
  const val = (n: string) => (n in consts ? consts[n] : n === "STALE_PER_SLICE" ? STALE_PER_SLICE : constOf(n));
  return (run(shedLevel, ...names.map(val)) as () => LaneTakes)();
}

export interface DeepLaneEnv {
  /** deepCursors, in the row's (insertion) order. */
  cursors: Array<[string, number]>;
  cold: number;
  coldListLen: number;
  deepTake: number;
  base?: string[];
  demand?: string[];
  bootstrap?: string[];
  inHotPhase?: boolean;
  /** Stands in for selectDeepLane (default: the shipped one). */
  select?: typeof selectDeepLane;
}
export interface DeepLaneOut {
  picked: string[];
  lane: { candidates: number; selected: number; visited: number; start: number } | null;
}

/** The shipped deep-lane block, from its declaration to the failure-state read, compiled once for many runs. */
export function deepLaneRunner(): (env: DeepLaneEnv) => DeepLaneOut {
  const span = between(RAW(), "let deepBoards: JobSource[] = [];", "const { data: bfMeta }", "the deep-lane block");
  const names = ["inHotPhase", "deepCursors", "baseSlice", "demandBoards", "bootstrapBoards", "cold", "COLD_LIST", "deepTake", "effDeepPerSlice", "selectDeepLane", "JOB_SOURCES"];
  const run = compile(`function __run() {
    ${span}
    return { picked: deepBoards.map((b) => b.token), lane: deepLane };
  }`, names);
  return (env) => runDeepLaneWith(run, names, env);
}

export const runDeepLane = (env: DeepLaneEnv): DeepLaneOut => deepLaneRunner()(env);

function runDeepLaneWith(run: ReturnType<typeof compile>, names: string[], env: DeepLaneEnv): DeepLaneOut {
  const src = (t: string) => ({ source: "workday", token: t, name: t });
  const all = new Set([...env.cursors.map(([t]) => t), ...(env.base ?? []), ...(env.demand ?? []), ...(env.bootstrap ?? [])]);
  const scope: Record<string, unknown> = {
    inHotPhase: env.inHotPhase ?? false,
    deepCursors: new Map(env.cursors),
    baseSlice: (env.base ?? []).map(src),
    demandBoards: (env.demand ?? []).map(src),
    bootstrapBoards: (env.bootstrap ?? []).map(src),
    cold: env.cold,
    COLD_LIST: { length: env.coldListLen },
    deepTake: env.deepTake,
    effDeepPerSlice: env.deepTake,
    selectDeepLane: env.select ?? selectDeepLane,
    JOB_SOURCES: [...all].map(src),
  };
  return (run(...names.map((n) => scope[n])) as () => DeepLaneOut)();
}

export interface Lanes<T> { demand: T[]; bootstrap: T[]; retry: T[]; stale: T[]; deep: T[]; base: T[]; wait?: T[] }

/** The shipped slice composition over the given lanes (the waiting oversize board, if any, first). */
export function runCompose<T>(lanes: Lanes<T>): T[] {
  const stmt = between(RAW(), "const slice = [", "];", "the slice composition", true);
  const names = ["waitBoards", "demandBoards", "bootstrapBoards", "retryBoards", "staleBoards", "deepBoards", "baseSlice"];
  const run = compile(`function __run() {\n    ${stmt}\n    return slice;\n  }`, names);
  return (run(lanes.wait ?? [], lanes.demand, lanes.bootstrap, lanes.retry, lanes.stale, lanes.deep, lanes.base) as () => T[])();
}

export interface WaitLaneEnv<T extends Board> {
  inHotPhase: boolean;
  registry: Map<string, OversizeEntry>;
  catalogue: T[];
  lanes: Lanes<T>;
}

/** The shipped wait lane: the board a cold slice streams first, from the registry, and the slice it composes. */
export function runWaitLane<T extends Board>(env: WaitLaneEnv<T>): { waitKey: string | null; slice: T[] } {
  const span = between(RAW(), "const waitKey = ", "const startIso = ", "the wait lane and the slice composition");
  const names = ["inHotPhase", "nextWaiting", "OVERSIZE_BOARDS", "demandBoards", "bootstrapBoards", "retryBoards", "staleBoards", "deepBoards", "baseSlice", "boardKeyOf", "boardByKey"];
  const run = compile(`function __run() {\n    ${span}\n    return { waitKey, slice };\n  }`, names);
  const byKey = new Map(env.catalogue.map((b) => [b.token, b]));
  const scope: Record<string, unknown> = {
    inHotPhase: env.inHotPhase, nextWaiting, OVERSIZE_BOARDS: env.registry,
    demandBoards: env.lanes.demand, bootstrapBoards: env.lanes.bootstrap, retryBoards: env.lanes.retry, staleBoards: env.lanes.stale,
    deepBoards: env.lanes.deep, baseSlice: env.lanes.base,
    boardKeyOf: (b: Board) => b.token, boardByKey: (k: string) => byKey.get(k),
  };
  return (run(...names.map((n) => scope[n])) as () => { waitKey: string | null; slice: T[] })();
}
