/**
 * WHETHER A WEEK'S TAKEDOWN COUNT MAY BE PRINTED AT ALL.
 *
 * /hiring-trends printed 845,110, 870,536 and 806,570 takedowns for the weeks
 * beginning 2026-09-07, 09-14 and 09-21, beside a 90-day closure total of
 * 1,852,789 read off the same cache row. A week cannot outnumber the quarter
 * it sits inside; it did because the weekly series counted batches the
 * collector had itself flagged as possible read failures (`suspect`) and the
 * 90-day total did not. Migration 20261002113617 puts the week on the 90-day
 * rule and publishes the excluded count beside it as `closed_flagged`.
 *
 * THAT MAKES THE FIGURE CONSISTENT, NOT CORRECT, and this module is the half
 * of the fix that knows the difference. The flagged mass comes from a Workday
 * read that treats each 250-row window as the whole board; the feed-dark guard
 * catches the large batches and misses the small ones, so on those weeks the
 * admitted count still carries unflagged phantom takedowns and is missing
 * every real takedown on a flagged board. When the flagged records outnumber
 * the ones the collector could vouch for, the week describes our crawler more
 * than it describes employers, and no count beats a suspect count.
 *
 * THE RULES, IN ORDER -- the first that fires decides:
 *
 *   1. `closed` is not a finite, non-negative number      -> held, unreadable
 *   2. it reads above CLOSURE_WEEK_PLAUSIBILITY times the 90-day record's own
 *      average week: closed_90d over the days that count covers, times seven,
 *      where the days are observed_days capped at CLOSURE_RECORD_WINDOW_DAYS
 *                                                         -> held, exceeds_record
 *   3. `closed_flagged` is a number and exceeds `closed`  -> held, flagged_majority
 *   4. otherwise                                          -> published
 *
 * AN OLD FIVE-COLUMN ROW is judged by rule 2 alone, which is what makes the
 * page safe whichever of the frontend and the migration deploys first: every
 * incident week fails the ceiling on its own (806,570 against a ceiling of
 * about 329k on the 2026-10-01 record).
 *
 * THE SAME RULES RUN IN THE PRERENDER, which cannot import this file -- its
 * figure builder is sliced out of scripts/prerender-seo.mjs and evaluated
 * alone by its guard -- so closureWeekVerdict there is a mirror, and
 * a-week-of-takedowns-cannot-outnumber-its-own-quarter.test.ts runs both over
 * one grid of inputs and fails on any disagreement. A crawler and a browser
 * must never be told different things about the same week.
 *
 * The threshold is not to be relaxed to make the tile come back. It returns
 * on its own with the first clean full week.
 *
 * THE SENTENCE A HELD WEEK PRINTS IS A CLAIM ABOUT RULE 2, and it shipped
 * stating a different rule. Review of this change found the withheld copy --
 * here, in the prerender and in the page's "How we measure" entry -- telling
 * readers a week is held above twice the record's DAILY figure, while the
 * code holds it above twice the record's average WEEK: seven times higher.
 * Read literally, every week the page printed broke the rule it stated
 * (172,263 published on the 2026-10-01 record, whose daily figure doubled is
 * about 47k; the ceiling the code applies is about 329k).
 *
 * Checking that sentence against the code turned up a second gap in rule 2
 * itself. observed_days is the age of the whole closure ledger -- whose prune
 * has been off since 20261001090000 and sat at 180 days before that -- while
 * closed_90d counts 90 days. Dividing one by the other is the record's
 * average day only while the ledger is younger than 90 days (79 on
 * 2026-10-01). From about 2026-10-12 the divisor would keep growing
 * and the numerator would not, so the ceiling would sink -- at 180 days deep
 * it would sit at one average week, not two, and an ordinary busy week would
 * be withheld under a sentence saying it was more than twice the average.
 * The divisor is capped at the count's own window. Both runtimes apply the
 * cap, and a-withheld-week-states-the-rule-that-withheld-it.test.tsx parses
 * the rule out of every public sentence that states it and checks it against
 * the verdict on records younger and older than the window, so the words and
 * the arithmetic cannot drift apart again.
 */

/** How far above the closure record's own weekly average a single week may read. */
export const CLOSURE_WEEK_PLAUSIBILITY = 2;

/** The window closed_90d counts over. observed_days is the age of the whole
 *  ledger and outgrows it, so the average is taken over at most this many days. */
export const CLOSURE_RECORD_WINDOW_DAYS = 90;

export type ClosureHoldReason = "unreadable" | "exceeds_record" | "flagged_majority";

/** A hiring_trends row, old shape (no closed_flagged) or new. */
export interface ClosureWeek {
  closed?: unknown;
  closed_flagged?: unknown;
}

/** The two fields of stats_cache.ghost_stats the ceiling is drawn from. */
export interface ClosureRecord {
  closed_90d?: unknown;
  observed_days?: unknown;
}

export type ClosureVerdict =
  | { state: "published"; closed: number; flagged: number | null; ceiling: number | null }
  | { state: "held"; reason: ClosureHoldReason; closed: number | null; flagged: number | null; ceiling: number | null };

const count = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;

/** The days closed_90d actually covers: the whole record while the ledger is
 *  younger than CLOSURE_RECORD_WINDOW_DAYS, and that window once it is older.
 *  Null when observed_days is not a positive number.
 *
 *  THE CEILING WAS NOT THE ONLY PLACE THAT TOOK THE LEDGER'S AGE FOR THE
 *  COUNT'S SPAN. Two public sentences print closed_90d beside observed_days
 *  as if both measured the same stretch -- the Ghost Job Index's closure
 *  opener ("in the N days we've kept this record we've watched ...") and the
 *  /data-api hero tile ("... closures logged in N days"). Both were exact
 *  while the ledger was younger than the count's window, and both go false
 *  the day it is not (about 2026-10-12, at 79 days deep on 2026-10-01): a
 *  90-day count printed over a record of 180 days reads as everything we saw
 *  in 180, which understates the record by however much fell outside the
 *  window. Review of the ceiling fix found them. The span is one fact, so it
 *  has one definition: the ceiling divides by this, and both sentences print
 *  it, naming the record's depth beside it once the two differ. The
 *  prerender's Ghost Job Index label says the same thing in its own words
 *  ("in the last 90 days, from a record N days deep") and always has.
 *  a-ninety-day-count-names-the-days-it-covers.test.tsx reads the span out of
 *  all three, on records younger and older than the window. */
export function closureCountSpanDays(observedDays: unknown): number | null {
  const days = count(observedDays);
  return days !== null && days > 0 ? Math.min(days, CLOSURE_RECORD_WINDOW_DAYS) : null;
}

/** The most a week may read before it is refused, or null when the record cannot say. */
export function closureCeiling(record: ClosureRecord | null | undefined): number | null {
  const total = count(record?.closed_90d);
  const span = closureCountSpanDays(record?.observed_days);
  return total !== null && span !== null
    ? (total / span) * 7 * CLOSURE_WEEK_PLAUSIBILITY
    : null;
}

export function closureVerdict(
  week: ClosureWeek | null | undefined,
  record: ClosureRecord | null | undefined,
): ClosureVerdict {
  const closed = count(week?.closed);
  const flagged = count(week?.closed_flagged);
  const ceiling = closureCeiling(record);
  if (closed === null) return { state: "held", reason: "unreadable", closed, flagged, ceiling };
  if (ceiling !== null && closed > ceiling) return { state: "held", reason: "exceeds_record", closed, flagged, ceiling };
  if (flagged !== null && flagged > closed) return { state: "held", reason: "flagged_majority", closed, flagged, ceiling };
  return { state: "published", closed, flagged, ceiling };
}

/** The sentence a held week prints in place of its number. */
export function heldClosureSentence(
  v: Extract<ClosureVerdict, { state: "held" }>,
  // en-US, as /hiring-trends prints every other figure (S14X-255).
  fmt: (n: number) => string = (n) => n.toLocaleString("en-US"),
): string {
  if (v.reason === "flagged_majority") {
    return `Withheld — our collector flagged ${fmt(v.flagged ?? 0)} of the week's takedown records as possible read failures of its own, more than the ${fmt(v.closed ?? 0)} it could vouch for, so a figure here would describe our crawler rather than employers.`;
  }
  if (v.reason === "exceeds_record") {
    return "Withheld — the week reads at more than twice the average week of our own 90-day closure record.";
  }
  return "Withheld — the week's takedown count did not arrive as a number.";
}

/**
 * WHETHER A WEEK CAN BE DRAWN AT ALL: its Monday must sit inside the 30-day
 * freshness fence of the moment the rows were computed.
 *
 * The collector moves every posting dated more than FRESH_FENCE_DAYS ago to
 * the exit ledger as aged_out, so a week reaching past the fence has lost its
 * live postings for those days -- in neither the live count nor the closure
 * count. /hiring-trends drew that half-week as its oldest bar from Wednesday
 * to Sunday: 126,499 beside 235,529 / 265,495 / 267,124 (register L2-06).
 * 20261008111000 stops returning such weeks; this applies the same rule to a
 * cached row computed before it, judged against the cache's own stamp. A row
 * with no stamp is drawn as the SQL returned it; an unparseable week is not.
 */
export const FRESH_FENCE_DAYS = 30;
export function weekInsideFence(weekStart: unknown, computedAt: unknown): boolean {
  if (typeof weekStart !== "string") return false;
  const start = Date.parse(`${weekStart.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(start)) return false;
  const at = typeof computedAt === "string" ? Date.parse(computedAt) : NaN;
  if (!Number.isFinite(at)) return true;
  return start >= at - FRESH_FENCE_DAYS * 86_400_000;
}

/**
 * THE REMOTE SHARE OF A WEEK, OVER THE POPULATION ITS COUNT WAS DRAWN FROM.
 *
 * remote_new counts the week's live rows; new_postings also counts the ones
 * since closed. Dividing the first by the second printed 4% for a week whose
 * like-for-like share was higher (register L2-21). live_new (20261008111000)
 * is the live rows' own count. A row without it gets no share at all.
 */
export function remoteShareOf(week: { remote_new?: unknown; live_new?: unknown } | null | undefined): number | null {
  const remote = count(week?.remote_new);
  const live = count(week?.live_new);
  return remote !== null && live !== null && live > 0 ? remote / live : null;
}

/**
 * WHETHER A WEEK HAS STOPPED FILLING IN (indexes round 1, 2026-12-31).
 *
 * get_hiring_trends counts a posting in the week of its stated date only when
 * we first saw it within WEEK_ADMIT_DAYS of that date, so a week keeps
 * admitting postings for that many days after its Sunday ends. The page used
 * to call every week but the newest one "last week" and compare it with the
 * week before from 00:00 UTC on Monday: from Monday to Wednesday the headline
 * week was still filling in, and the change against a finished week read low
 * for that reason alone. The field table already waited out the same three
 * days ("both weeks end three days back"); the headline did not.
 *
 * A week is settled when its Monday plus seven days plus WEEK_ADMIT_DAYS is
 * at or before the moment the rows were computed (the cache's own stamp), or
 * before now for a live read that carries no stamp. An unparseable week is
 * never settled.
 */
export const WEEK_ADMIT_DAYS = 3;
export function weekSettled(weekStart: unknown, computedAt: unknown, now: number = Date.now()): boolean {
  if (typeof weekStart !== "string") return false;
  const start = Date.parse(`${weekStart.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(start)) return false;
  const stamped = typeof computedAt === "string" ? Date.parse(computedAt) : NaN;
  const at = Number.isFinite(stamped) ? stamped : now;
  return start + (7 + WEEK_ADMIT_DAYS) * 86_400_000 <= at;
}
