// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runDeepLane, runLaneTakes } from "./helpers/slice-worker";

/**
 * THE INGEST AND THE READERS SHARE ONE DATABASE.
 *
 * MEASURED 2026-08-30: a bare {limit:1} browse — the cheapest query the board
 * has — took 30.2s (page_query 29,455ms) while sliceStats read lastMs 184,951
 * and hotEma 176,371 against a healthy ~20-25s. Both numbers are one event, and
 * the rotation kept demanding its full slice the whole way down.
 *
 * Two independent defences, because they fail differently: the rotation now
 * reads its own EMA and stands down (this file), and the table is no longer
 * left on default autovacuum while taking mass UPDATE waves (the migration).
 */
const BOARD = readFileSync(resolve(__dirname, "../../supabase/functions/job-board/index.ts"), "utf8");
// The prose moved to docs/job-board-index-notes.md with the comment trim of
// 2026-12-13 (job-board's upload sits under Lovable's 4.44 MB trigger); the
// source keeps a "Rationale:" pointer to it.
const NOTES = readFileSync(resolve(__dirname, "../../docs/job-board-index-notes.md"), "utf8");
const ROTATION = readFileSync(resolve(__dirname, "../../supabase/functions/job-board/rotation.ts"), "utf8");
const VAC = readFileSync(resolve(__dirname, "../../supabase/migrations/20260830200000_the_hot_table_was_left_on_default_autovacuum.sql"), "utf8");

/** Parse one shed threshold out of the source: `const l1 = hotPhase ? A : B;`. */
const shed = (code: string, name: "l1" | "l2", hot: boolean): number => {
  const m = code.match(new RegExp(`const ${name} = hotPhase \\? ([0-9_]+) : ([0-9_]+);`));
  if (!m) throw new Error(`${name} is no longer a phase-relative literal — the shed ladder moved`);
  return Number(m[hot ? 1 : 2].replace(/_/g, ""));
};

describe("the rotation reads its own pulse and stands down", () => {
  it("derives the shed level from the EMA it already records, per phase", () => {
    // The thresholds went PHASE-RELATIVE on 2026-09-01, because one absolute
    // pair stopped fitting two phases with different healthy costs. Measured
    // that morning: hot EMA 46.5s against a 40s line, cold EMA 25.7s — so the
    // hot phase shed continuously and the cold phase never did, halving the
    // hot slice and the deep and bootstrap lanes with no incident behind it.
    // The cold tail fell to a 1,595-minute wrap against a 1,392 SLA.
    //
    // Hot slices are expensive by design since 305 giants were given wider
    // windows; the line has to sit above deliberate work and below real
    // distress, which measured 219s with 27s page queries on 2026-08-30.
    // .64 RE-DERIVED THE COLD PAIR, because these are not distress thresholds
    // at all — they are absolute slice DURATIONS, and slice duration is set by
    // SLICE_POSTING_BUDGET and CONCURRENCY as much as by the database. The old
    // cold pair was calibrated on a 26s healthy slice and the live cold EMA was
    // already 36.2s: the cold phase had drifted to 1.24x its own L1 with nobody
    // choosing that, and any budget raise pushed it over — at which point the
    // shedder cuts CONCURRENCY to 3, BELOW what the raise replaced, and latches.
    // Pinned as parsed numbers rather than a literal, with the properties that
    // make them right asserted underneath; the ARITHMETIC tie to the budget
    // lives in the-isolate-was-killed-by-one-board.
    const l1Hot = shed(BOARD, "l1", true), l1Cold = shed(BOARD, "l1", false);
    const l2Hot = shed(BOARD, "l2", true), l2Cold = shed(BOARD, "l2", false);
    expect(BOARD).toMatch(/: shedSignal\.ms > l2 \? 2/);
    expect(BOARD).toMatch(/: shedSignal\.ms > l1 \? 1/);
    expect(l2Cold, "L2 above L1, cold").toBeGreaterThan(l1Cold);
    expect(l2Hot, "L2 above L1, hot").toBeGreaterThan(l1Hot);
    // Both lines must still sit under the measured catastrophe, or the shed
    // protects nothing when it is actually needed.
    expect(l2Hot).toBeLessThan(219_000);
    expect(l2Cold).toBeLessThan(219_000);
    // AND ABOVE THE LIVE HEALTHY READING, which is the half that was missing.
    // 2026-09-06: coldEmaMs 36,210 and hotEmaMs 100,554. A line at or under the
    // healthy EMA is a permanent brownout, and the hot one is one today — named
    // in the source rather than asserted here, because the fix is a hot-slice
    // cost measurement and not a bigger number. The cold line is asserted,
    // because .64 is the change that would have broken it.
    expect(l1Cold, "the cold L1 line sits at or under the healthy cold EMA — a permanent brownout")
      .toBeGreaterThan(36_210 * 1.5);
    expect(BOARD, "the phase-appropriate EMA, not a blend").toMatch(/inHotPhase \? v\.hotEmaMs : v\.coldEmaMs/);
  });

  it("an unreadable pulse FAILS CLOSED — the exact opposite of the first version", () => {
    // The original rule here was "no measurement is not evidence of distress —
    // run at full size". Production falsified it within hours: on the most
    // distressed database the slice-stats read itself fails, so shedding
    // switched OFF at peak load and browse latency ROSE 27s->42s->66s with the
    // shedder nominally deployed. An unreadable signal now sheds to L2, a
    // genuinely absent row (fresh deploy) to L1, and only a real healthy EMA
    // runs full size.
    expect(BOARD).toMatch(/shedSignal\.kind === "unreadable" \? 2/);
    expect(BOARD).toMatch(/: shedSignal\.kind === "absent" \? 1/);
    expect(BOARD, "the shed read itself must be bounded — waiting on it is the distress it detects")
      .toMatch(/setTimeout\(\(\) => res\(SHED_READ_TIMEOUT\), 500\)/);
    expect(BOARD, "level 0 must resolve to the unshed constants")
      // .50 renamed the shed ladder to shedColdSlice: the EFFECTIVE cold take
      // is now that value capped by the slice's board budget, because the
      // cursor advances by the composed length and must not outrun the read
      // (a-cursor-that-outran-the-read.test.ts). The shed ladder itself — the
      // thing this guard is about — is unchanged.
      .toMatch(/const shedColdSlice = shedLevel === 2 \? 24 : shedLevel === 1 \? 48 : COLD_SLICE;/);
    const stripped = BOARD.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    expect(stripped, "the fail-open form must not return").not.toMatch(/return 0; \/\/ no measurement/);
  });

  it("the emergency pause exists, is honoured by force, and its resume is HELD", () => {
    const PAUSE = readFileSync(resolve(__dirname, "../../supabase/migrations/20260830230000_stop_the_ingest_until_the_database_can_breathe.sql"), "utf8");
    expect(PAUSE).toMatch(/'paused', true/);
    expect(PAUSE).toMatch(/RAISE EXCEPTION 'ingest_paused flag did not persist'/);
    // force must NOT override the pause — the code's own words.
    expect(NOTES).toMatch(/`force` does NOT override this/);
    // ARMED 2026-08-30 after six stability ticks (browse 0.4-1.1s, search
    // trending 8.7s -> 0.7s) — the held form served its purpose and the resume
    // is now an ordinary migration. The restart is guarded by the fail-closed
    // shedder above.
    const { existsSync } = require("node:fs");
    expect(existsSync(resolve(__dirname, "../../supabase/migrations/20260830240000_resume_ingest_when_healthy.sql")),
      "the armed resume migration must exist").toBe(true);
  });

  it("sheds all three costs: slice size, workers, and the deep lane first", () => {
    expect(BOARD).toMatch(/COLD_LIST\.slice\(cold, cold \+ effColdSlice\)/);
    expect(BOARD).toMatch(/inHotPhase \? HOT_CONCURRENCY : effConcurrency/);
    // The deep lane, run (.90): its take is 0 at L2, and a take of 0 selects nothing.
    expect(runLaneTakes(2).deepTake, "the deep lane is the first thing to go at L2").toBe(0);
    expect(runDeepLane({ cursors: [["a", 260]], cold: 0, coldListLen: 100, deepTake: runLaneTakes(2).deepTake }).picked).toEqual([]);
  });

  it("is safe for the cursor BY THE ARITHMETIC'S OWN CONTRACT, not by assumption", () => {
    // rotation.ts advances by the boards actually consumed and its docs forbid
    // substituting the constant — a variable slice is the case it was written
    // for. If that ever changes, adaptive shedding must be re-examined.
    expect(ROTATION).toMatch(/baseSliceLen` MUST be the number of COLD_LIST boards this hop consumed/);
    expect(BOARD, "the hop must pass the REAL slice length, never the constant")
      .not.toMatch(/baseSliceLen: COLD_SLICE/);
  });

  it("sheds the ACCELERATOR lanes too, or shedding inverts the slice", () => {
    // Cutting only baseSlice left 24 rotation boards beside a 25-board
    // bootstrap and a 5-board retry lane — the lanes consuming no cursor became
    // the majority of the hop while the freshness-bearing part took the cut.
    expect(BOARD).toMatch(/const effBootstrapPerSlice = shedLevel === 2 \? 0 : shedLevel === 1 \? 10 : BOOTSTRAP_PER_SLICE;/);
    expect(BOARD).toMatch(/const shedRetryPerSlice = shedLevel === 2 \? 0 : shedLevel === 1 \? 2 : RETRY_PER_SLICE;/);
  });

  it("the bootstrap DRAIN moves with the SELECT, or boards are discarded unfetched", () => {
    // The queue drain and the fetch selection must use the same number. If the
    // drain kept the constant while the selection shed, every shed hop would
    // discard boards from the queue that were never fetched — the "drained
    // without being filled" failure that block already documents.
    expect(BOARD).toMatch(/\.slice\(0, bootstrapTake\)/);
    expect(BOARD).toMatch(/queue: queue\.slice\(bootstrapTake\),/);
    expect(BOARD).toMatch(/drained: Math\.min\(bootstrapTake, queue\.length\),/);
    const stripped = BOARD.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    expect(stripped, "no drain site may still use the raw constant")
      .not.toMatch(/queue\.slice\(BOOTSTRAP_PER_SLICE\)/);
  });

  it("says out loud when it is running small", () => {
    expect(BOARD).toMatch(/load shedding L\$\{shedLevel\}/);
    expect(BOARD, "a deliberately small rotation must not read as a mysteriously slow one")
      .toMatch(/\[shedding L\$\{shedLevel\}\]/);
  });
});

describe("the hot table is no longer on default autovacuum", () => {
  it("tunes the thresholds that left six figures of dead tuples between passes", () => {
    expect(VAC).toMatch(/autovacuum_vacuum_scale_factor = 0\.02/);
    expect(VAC).toMatch(/autovacuum_vacuum_cost_limit = 2000/);
    expect(VAC).toMatch(/autovacuum_analyze_scale_factor = 0\.01/);
  });

  it("schedules NOTHING — scheduled VACUUMs were the previous cure that became the disease", () => {
    expect(VAC, "20260827181000 removed two runaway vacuum crons; this must not add a third")
      .not.toMatch(/cron\.schedule/);
    expect(VAC).not.toMatch(/^\s*VACUUM/m);
  });

  it("verifies itself rather than silently no-opping", () => {
    expect(VAC).toMatch(/RAISE EXCEPTION 'autovacuum tuning did not apply/);
  });
});

describe("a decoration must never hold the page", () => {
  it("the recheckedAt stamp is bounded by a deadline", () => {
    // MEASURED 2026-08-30: phaseMs.attachRecheckedAt = 15,104ms of a 30,728ms
    // response — a PK probe for ONE token, while the rows took 2s. The rows are
    // the product; a late caption is simply an absent caption.
    expect(BOARD).toMatch(/await withDeadline\(\s*\n\s*client\.from\("job_board_verifications"\)/);
    expect(BOARD).toMatch(/1_500,\s*\n\s*\) as \{ data: unknown\[\] \| null; error\?: unknown \}/);
  });

  it("the churn tables the first migration missed are tuned", () => {
    const VAC2 = readFileSync(resolve(__dirname, "../../supabase/migrations/20260830210000_the_small_hot_tables_were_missed.sql"), "utf8");
    expect(VAC2).toMatch(/'job_board_verifications'/);
    expect(VAC2, "a small table needs a small THRESHOLD, not a 20% scale factor")
      .toMatch(/autovacuum_vacuum_threshold = 200/);
    expect(VAC2, "verified_at is unindexed, so HOT updates are available with page room")
      .toMatch(/fillfactor = 70/);
    expect(VAC2, "must skip tables that do not exist rather than aborting the migration")
      .toMatch(/IF EXISTS \(SELECT 1 FROM pg_class/);
    expect(VAC2).not.toMatch(/cron\.schedule/);
  });
});

describe("sweep-3 restart findings, pinned", () => {
  it("the HOT phase has a shed lever, and the cursor advances by the effective take", () => {
    // The signal reads hotEmaMs when inHotPhase, but every lever was cold-only
    // — so the exact phase whose EMA trips the shedder ran full size (measured
    // live: 341s hot slices at shedLevel 2 while browse climbed 1s -> 3.6s).
    expect(BOARD).toMatch(/const effHotSlice = Math\.min\(shedLevel === 2 \? 3 : shedLevel === 1 \? 5 : HOT_SLICE, hotByBudget\);/);
    expect(BOARD).toMatch(/HOT_LIST\.slice\(hot, hot \+ effHotSlice\)/);
    expect(BOARD, "advancing by the constant while taking fewer skips giants' freshness")
      .toMatch(/hotSlice: effHotSlice,/);
    const stripped = BOARD.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    expect(stripped).not.toMatch(/hotSlice: HOT_SLICE,/);
  });

  it("a frozen slice-stats row is distress, not health", () => {
    // recordSliceStats runs only on COMPLETED slices — when every slice dies
    // the row freezes at its last healthy number and read L0 at peak distress.
    expect(BOARD).toMatch(/if \(rowAge > 30 \* 60_000\) return \{ kind: "stale" as const \};/);
    expect(BOARD).toMatch(/: shedSignal\.kind === "stale" \? 1/);
  });

  it("a stale reset never re-enters the hot phase that killed the pass", () => {
    expect(BOARD).toMatch(/const diedMidHot = !storedDone && hot > 0 && hot < HOT_LIST\.length;/);
    expect(BOARD).toMatch(/if \(!diedMidHot\) hot = 0;/);
  });

  it("the operator's pause is read boundedly, retried once, and loud when unreadable", () => {
    expect(BOARD).toMatch(/ingest_paused UNREADABLE twice/);
    expect(BOARD).toMatch(/setTimeout\(\(\) => res\("timeout"\), 800\)/);
  });

  it("the ONE chain_kick writer stamps 'kicked' before the fetch", () => {
    // Satisfies two findings inside the single-writer invariant: the stale
    // "paused" clears on the first post-resume kick, and liveness no longer
    // requires the parent isolate to outlive the child's entire slice.
    expect(BOARD).toMatch(/await stamp\(\{ outcome: "kicked" \}\);/);
  });
});
