// The Ghost Job Index — a public transparency page built on the board's own
// lifecycle data (open roles now + when roles actually close). Every number is
// real and computed live; nothing is invented. Closure data accrues from when we
// started logging it, so the "how fast roles close" figures fill in over time —
// we say so plainly rather than faking a history.

import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useCompanyBoardHref } from "@/lib/seo/lander-manifest";
import { useTranslation } from "react-i18next";
import { Activity, ShieldCheck, Clock, Briefcase } from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import ShareLink from "@/components/share/ShareLink";
import { LISTING_AGE_LATEST, listingAgeAnchor } from "@/lib/studies/listing-age-study";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { supabase } from "@/integrations/supabase/client";
import { readCachedFillCurve } from "@/lib/fill-curve-cache";
import { VIZ_SERIES_A } from "@/components/DataViz";
import { HowWeMeasure } from "@/components/HowWeMeasure";
import { LayoffPartitionSection } from "@/components/ghost/LayoffPartitionSection";
import { ListingAgeStudy } from "@/components/studies/ListingAgeStudy";
// One declaration of the observation-window floor, in /jobs, read by every
// surface that publishes a fourteen-day fill claim. Re-typing 21 here is how
// this table and the board start disagreeing about which fields may speak.
import { FILL_RATE_MIN_TRACKING_DAYS } from "@/pages/Jobs";
// The sources line and the audit-trail note both used to spell the platform
// list out — fifteen names in one and "and 8 more" in the other, over a board
// that serves nineteen. Both now read the one array, which also drops the
// source that serves no rows. See src/config/ats-vendors.ts.
import { SERVING_SOURCE_LIST, servingSourceSummary } from "@/config/ats-vendors";
import { VERIFY_ON_VIEW_AFTER_HOURS } from "@/lib/seo/source-copy";
import { publicSourceLabel } from "@/lib/public-source-label";
import { ghostAnswer } from "@/lib/ghost-answer";
// closed_90d counts 90 days; observed_days is the age of a ledger that is no
// longer pruned. The days the count covers are defined once, beside the
// ceiling /hiring-trends divides by the same span.
import { CLOSURE_RECORD_WINDOW_DAYS, closureCountSpanDays } from "@/lib/hiring-trends-trust";
// The leaderboard's fill share passes the same whitelist the employer page
// does (Track 1, A1/A2): a board read to its end with a watch floor, a share
// inside its own interval, and a re-post test that files fills as fills.
import { hiringRecordGate, type HiringRecordRow } from "@/lib/hiring-record-gate";

interface Stats {
  total_open: number;
  /** count(DISTINCT company_token) — FEED TOKENS, i.e. boards, not employers
   *  (PwC ships five Workday sub-sites). NO LONGER RENDERED: the tile that
   *  printed it was captioned "companies", and a board count under that word
   *  overstates employers. Kept on the type because the RPC and a cached
   *  ghost_stats row still return it. */
  total_companies: number;
  /** count(DISTINCT company) — employers, boards merged by the raw company
   *  string, the same key get_size_segments groups on. Optional: a cache row
   *  written before 20260727180000 has no such column, and the tile then
   *  shows no number rather than the larger one. */
  total_company_names?: number | null;
  closed_90d: number;
  /** Median AGE of a posting that is open right now. Still rendered — it is a
   *  fact about the board's stock, not a duration to a fill. */
  median_days_open: number | null;
  /** NO LONGER RENDERED. A median time-to-close taken over closures only, with
   *  postings that outlive the 30-day cap absent from the sample rather than
   *  censored within it. Support bounded at 30 pins it near 15 for every
   *  cohort. Kept on the type because the RPC still returns it and a stale
   *  ghost_stats cache row still carries it; the page publishes the fill curve
   *  instead. */
  median_days_to_close: number | null;
  // Share of open postings whose company states its own post date — the
  // measured basis for every age stat on this page. Optional: absent until
  // the stated-date-medians migration is applied.
  posted_coverage_pct?: number | null;
  /** When refresh_ghost_stats wrote the row: the stamp the tiles are dated by. */
  computed_at?: string | null;
  /** The pieces the writer carried forward from the run before (counts,
   *  median_days_open, closures). Returned from 20261112194000; absent before. */
  stale_parts?: string[] | null;
  /** The window the open counts were taken over (30 from 20261112194000). */
  open_window_days?: number | null;
  // Days the closure record actually spans.
  //
  // THE COLUMN WAS RENAMED AND THIS PAGE WAS NOT. `tracking_days` was returned
  // by get_ghost_job_index_stats up to 20260721260000; every signature since
  // calls it `observed_days`. The page kept reading the old name, so it has
  // been `undefined` ever since — which silently disabled BOTH things gated on
  // it: the "In the N days we've kept this record" opener fell back to its
  // vaguer form, and the time-to-close sentence, gated on `>= 21`, could never
  // be true and has not rendered once since the rename.
  //
  // Same shape as the posted_coverage_pct incident on this very page: the
  // number was fine, the field feeding the gate was gone, and the absence
  // looked exactly like a deliberately withheld stat. Both names are read
  // below, because stats_cache can still hold an old-shaped ghost_stats row.
  observed_days?: number;
  tracking_days?: number;
}
interface Leader {
  company: string;
  company_token: string;
  /** LEGACY NAME, NOT READ ANYWHERE ON THIS PAGE ANY MORE. Until
   *  20260907010000 it was a count of closure EVENTS and this page rendered it
   *  as "{{n}} filled" — the number that put 4,331 fills on an employer holding
   *  220 open roles across 11 days. It is now a count of roles, but it is still
   *  a 90-day accumulation printed beside a single-instant open count, and the
   *  figure this list ranks on is the incidence below. Kept in the type so the
   *  shape matches the RPC; deliberately unused. */
  closed_90d: number;
  open_roles: number;
  /** Actual measured window in days (ships with the genuine-fills RPC rebuild;
      absent from older cached rows — omit the fill claim then). */
  tracking_days?: number;
  // ── FROM 20260907010000, WHICH IS WHAT THIS LIST NOW STATES ──────────────
  // The RPC ranks on the cumulative-incidence fill rate at 14 days and returns
  // it on the row, with `sufficient` already applied server-side (no row can
  // come back without it). numeric arrives as a JSON number on one PostgREST
  // build and a STRING on another, so every read goes through numOr.
  /** R(14). A CEILING — renders "up to". */
  fill_incidence_14d?: number | string | null;
  /** Distinct roles that closed once and did not come back. A CEILING. */
  filled_roles_ceiling?: number | string | null;
  /** Share of the risk set carrying the employer's own posting date. */
  dated_share?: number | string | null;
}

/** COERCE AT THE BOUNDARY. `"0.42" >= 0.3` is true by string collation, for
 *  the wrong reason, and every gate below is a comparison. */
const numOr = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};
/** THE LEADERBOARD AS THE HOURLY CACHE CARRIES IT (20260909228000).
 *
 *  get_actively_hiring_companies(20) answered in 13.8-25.7s across five live
 *  runs on 2026-09-14, one of them brushing the function's own 25s header,
 *  and this page read it LIVE on every visit -- so the section that gives the
 *  page its name arrived last or not at all, while the six figures beside it
 *  came off a 0.24s cache. The refresh that writes those six now writes this
 *  as a seventh part: `{ computed_at, rows }`, carried forward whole and
 *  named in stale_parts when the hourly recomputation fails.
 *
 *  What this reader refuses, and why each refusal falls back to the live RPC
 *  rather than rendering: a missing key (the refresh has not run since the
 *  migration, or an older row is still being served); a JSON null (the first
 *  run failed with nothing to carry); a part with no stamp (a statistic names
 *  its date basis, and a list that cannot say when it was computed is not
 *  published here); an empty list (the refresh never writes one -- it carries
 *  instead -- so an empty array is a shape we do not recognise, not a
 *  finding that nobody is hiring). `carried` is the refresh's own word for
 *  it: the part is in stale_parts, so these rows are older than the row they
 *  arrived in, and the page must say so beside the date. */
export interface CachedLeaderboard {
  rows: Leader[];
  /** The part's OWN stamp -- the run that produced these rows, which on a
   *  carried run is not the run that wrote the cache row. Never the row's
   *  top-level computed_at, never ghost_stats'. */
  computedAt: string;
  carried: boolean;
}
export const readCachedLeaderboard = (cache: Record<string, unknown> | null): CachedLeaderboard | null => {
  const part = cache?.actively_hiring;
  if (!part || typeof part !== "object" || Array.isArray(part)) return null;
  const { computed_at, rows } = part as { computed_at?: unknown; rows?: unknown };
  if (typeof computed_at !== "string" || Number.isNaN(new Date(computed_at).getTime())) return null;
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const stale = Array.isArray(cache?.stale_parts) ? (cache!.stale_parts as unknown[]) : [];
  return { rows: rows as Leader[], computedAt: computed_at, carried: stale.includes("actively_hiring") };
};
/** The two columns of get_company_fill_curve this page uses to re-state the
 *  leaderboard's count on the SAME population the curve publishes.
 *
 *  WHY THE COUNT IS RE-READ RATHER THAN TRUSTED. get_actively_hiring_companies
 *  excludes only batches the collector STAMPED suspect — a column that is false
 *  on every row written before the collector guard shipped. The curve applies
 *  the retroactive proxy as well, dropping any (company_token, closed_at) batch
 *  that removed more than max(5, 0.30 × the board's current open roles). So for
 *  the ~54 days of unstamped history the two functions count different
 *  populations, and a board that answered 200 with a near-empty feed can rank
 *  first here on several hundred logged removals while /jobs/company/{token}
 *  reports that it has taken down nothing. Two of our own surfaces, opposite
 *  answers, both presented as measurements — on the page whose entire subject
 *  is whether job numbers can be trusted.
 *
 *  Where the curve answers, its count is what renders. Where it does not (RPC
 *  not deployed, request failed), the row shows open roles alone rather than a
 *  fill claim from the unguarded source. */
interface LeaderCurve extends HiringRecordRow {
  company_token: string;
  /** ONE ROW PER CLOSURE EVENT, NOT PER ROLE — the curve's own body says so:
   *  "named for a window of events and stay a window of events". This page
   *  printed it as "{{n}} filled" for weeks. It is read only to decide whether
   *  the curve answered at all; it is never rendered. */
  fills_90d: number;
  tracking_days: number;
  fill_rate_14: number | string | null;
  fill_rate_14_lo?: number | string | null;
  fill_rate_14_hi?: number | string | null;
  dated_coverage: number | string | null;
  sufficient: boolean;
}
/** THE LEADERBOARD'S FILL SHARE, THROUGH THE SHARED GATE (Track 1, A2). A
 *  row prints its share, and is ranked on it, only where the employer page
 *  would print the same share: the gate's share14 passes (a full read with a
 *  watch floor, sufficient, dated, deep enough, inside its own interval) and
 *  its ceiling is the fill share, which it stops being where the re-post test
 *  files real takedowns as re-posts (one title live at many sites) or the row
 *  cannot say. A row without a curve row prints nothing. */
export const leaderFillStatable = (g: LeaderCurve | null | undefined): boolean => {
  if (!g) return false;
  const gate = hiringRecordGate(g);
  return gate.share14.ok && gate.ceilingBasis === "fills";
};
/** One category's row from get_category_fill_curve — the Aalen–Johansen
 *  cumulative incidence of a genuine fill, per docs/hiring-health-model.md §4.
 *  This is what replaced `median_days_open` on this page. */
interface FillCurveRow {
  category: string;
  n_at_risk_14: number;
  fills_le_14: number;
  fill_rate_14: number;
  fill_rate_14_lo: number;
  fill_rate_14_hi: number;
  relist_rate_14: number;
  still_open_14: number;
  /** NULL whenever the median is not reached inside the 30-day support. */
  median_days_to_fill: number | null;
  /** true => S(30) > 0.5. Render "> 30 days"; never a number. */
  median_censored: boolean;
  dated_coverage: number;
  window_days: number;
  /** n_at_risk_14 >= 25 AND fills_le_14 >= 5 AND CI half-width <= 0.15. */
  sufficient: boolean;
  // ── STILL ADVERTISED AT DAY 30, appended by 20260909217500 ────────────────
  // Every column below is OPTIONAL on the type because the deployed RPC may
  // predate it, and every one may be NULL on a row the RPC did answer: the
  // day-30 cohort is empty by design at p_days 30, and the day-30 risk set
  // admits only postings on boards whose observability bucket is full_read or
  // lap_proven, because a takedown on a windowed board is invisible and every
  // posting there would seem to reach the cap. NULL, never 1.0, is what the
  // RPC returns when the gate admitted nothing. numeric arrives as a JSON
  // number on one PostgREST build and a STRING on another, so every read goes
  // through numOr, and the render is gated on sufficient_30 alone — see
  // day30Reading below, the one path a day-30 figure can reach the screen by.
  /** Share of the field's dated day-30 cohort that sat on boards we read to the end. */
  gate_share_30?: number | string | null;
  /** S(30): the share still advertised on reaching the cap. */
  still_open_30?: number | string | null;
  still_open_30_lo?: number | string | null;
  still_open_30_hi?: number | string | null;
  /** R(30): taken down for good. A CEILING, for the relist-dedupe reason R(14) is one. */
  taken_down_30?: number | string | null;
  /** X(30): re-listed. A FLOOR. */
  relist_rate_30?: number | string | null;
  n_at_risk_30?: number | string | null;
  /** OUR sweep's takedowns at the cap — our action, never an employer event. */
  ageouts_at_30?: number | string | null;
  /** The cohort's edges as the RPC computed them, ISO dates. Printed from the row, never typed. */
  cohort_from?: string | null;
  cohort_to?: string | null;
  /** n_at_risk_30 >= 25 AND half-width <= 0.15 AND R + X + S = 1 within 1e-6
   *  (on the server's unrounded arms) AND events_30 >= the floor below, over
   *  admitted boards. */
  sufficient_30?: boolean | null;
  /** THE POSITIVE CONTROL, PUBLISHED. Fills plus re-listings observed INSIDE
   *  the day-30 cohort at days at or before the cap — the events that move S.
   *  Our own sweep's takedowns at the cap are not in it; they are
   *  ageouts_at_30. A response that does not carry this column came from a
   *  function whose day-30 test had no positive control, and its share is
   *  withheld rather than reprinted — see day30Verdict. */
  events_30?: number | string | null;
  /** THE COUNT SPLIT, because the two license different clauses. taken_down_30
   *  is a FILL rate and relist_rate_30 a RELIST rate, both published under the
   *  same boolean as S(30) — so a cohort whose only events are relists prints
   *  "at most 0% had been taken down for good" as a measured figure while
   *  nothing was ever seen to come down. The day-14 gate refuses that shape
   *  with a floor on fills alone and a ceiling on relists against fills; the
   *  day-30 gate now does too, and these are the counts it reads. */
  fills_30?: number | string | null;
  relists_30?: number | string | null;
  /** THE RESIDUAL THE POOLED FIGURE CARRIES, disclosed rather than gated: the
   *  share of the field's ADMITTED dated day-30 cohort held by its single
   *  largest board. S(30) is a mass-weighted average over admitted boards, so a
   *  large board that cleared the events floor on a handful of events of its
   *  own still carries its whole censored mass in. A field this reads near one
   *  is one board's answer wearing a field's name. */
  top_board_share_30?: number | string | null;
  /** gate_share_30's own denominator — the field's whole dated day-30 cohort
   *  before any admission test. It is what lets a NULL reading say WHICH
   *  absence it is: nothing reached the cap, or things reached it and none of
   *  them was admitted (three tests since the watch floor, 20261002121843). */
  dated_cohort_n_30?: number | string | null;
  /** How many boards the day-30 pool holds (20261012122000): printed as
   *  "pooled over N employers whose boards we read in full". */
  admitted_boards_30?: number | string | null;
}
/** THE DAY-30 GATE, RE-APPLIED HERE RATHER THAN TRUSTED. Every one of these is
 *  a term of the server's own sufficient_30, and each is checked again on the
 *  row's published columns before a percentage reaches the screen. The reason
 *  is not distrust of the SQL: this deployment's migrations are applied by a
 *  staged runner that has been observed editing and renaming them, so "the
 *  function shipped" is a claim about behaviour, not about a file. If a build
 *  ever answers sufficient_30 = true on a cohort that produced no events, the
 *  page refuses anyway, and the numbers below are the ones the guard holds
 *  against the migration that defines the function the database runs. */
export const MIN_EVENTS_30 = 5;
/** A FLOOR ON FILLS ALONE, because two of the three shares this line publishes
 *  are a fill rate and a relist rate. Fills and relists together are what move
 *  S(30), which is why MIN_EVENTS_30 counts both; neither of those is what
 *  taken_down_30 is. */
export const MIN_FILLS_30 = 5;
export const MIN_N_AT_RISK_30 = 25;
export const MAX_HALF_WIDTH_30 = 0.15;
/** THE TERM AN ABSOLUTE WIDTH CANNOT EXPRESS. Greenwood's variance on the
 *  complementary log-log scale is about 1/D, so the interval's precision is
 *  RELATIVE to the complement while the published half-width is absolute and
 *  collapses toward zero as S approaches one, however few events produced it: a
 *  20,000-role cohort with five events publishes 0.9998 with a half-width of
 *  0.00025. So the half-width must also be no more than this share of the
 *  complement the sentence actually asserts — at most this much came down. The
 *  bar was calibrated on a full catalogue walk (2026-09-25T21:40Z): over the
 *  2,659 boards then publishing a day-30 share with S below one the ratio ran
 *  p50 0.33, p75 0.56, p90 0.92, max 3.40, and the eighteen live fields ran
 *  0.0045 to 0.0295. */
export const MAX_REL_HALF_WIDTH_30 = 0.5;
export const SUM_CHECK_TOLERANCE_30 = 0.000001;
/** THE ROUNDING THE PAGE IS HANDED. The server holds R + X + S = 1 within
 *  SUM_CHECK_TOLERANCE_30 on its UNROUNDED arms, then publishes each of the
 *  three rounded to PUBLISHED_DECIMALS_30 places, so the three this page adds
 *  can miss one by up to three half-units of the last place while the
 *  server's own identity holds. Held to SUM_CHECK_TOLERANCE_30 alone, 144 of
 *  the 612 server-sufficient rows read hourly 2026-11-16..18 (sum_check_30 = 1
 *  on every one) missed by 0.0001 either way and printed a false "did not add
 *  up" refusal that came and went hour to hour. */
export const PUBLISHED_DECIMALS_30 = 4;
export const IDENTITY_SLACK_30 = SUM_CHECK_TOLERANCE_30 + 3 * 0.5 * 10 ** -PUBLISHED_DECIMALS_30;
const identityHolds30 = (r: number, x: number, s: number): boolean => Math.abs(r + x + s - 1) <= IDENTITY_SLACK_30;
/** The columns the day-30 gate and the day-30 sentence read, and the only
 *  ones either is allowed to read. Named here, beside the row it is cut from,
 *  so the guard that forbids any other part of the page touching a raw day-30
 *  column has one place to check. */
export type Day30Row = Pick<FillCurveRow,
  "sufficient_30" | "still_open_30" | "still_open_30_lo" | "still_open_30_hi"
  | "taken_down_30" | "relist_rate_30" | "n_at_risk_30" | "cohort_from" | "cohort_to" | "events_30"
  | "fills_30" | "relists_30" | "gate_share_30" | "top_board_share_30" | "dated_cohort_n_30" | "admitted_boards_30">;
/** THE DAY-30 READING FOR ONE ROW, or null. This is the ONLY route by which a
 *  day-30 figure reaches the screen, and it renders on two conditions, not
 *  one: the RPC's own sufficiency finding is the boolean true, AND every term
 *  that finding is made of still holds when re-checked here on the row's
 *  published columns — the risk-set floor, the half-width ceiling, the
 *  identity, and, first of all, the count of events the cohort itself
 *  produced. An absent column (old RPC), a NULL (gate admitted nothing, or
 *  the cohort is empty), an explicit false, and a cohort that showed us
 *  nothing all come out as null here, and null draws nothing — no dash, no
 *  "n/a" — because a windowed board would read 1.0 by construction, an
 *  eventless one reads 1.0 with a zero-width interval, and a placeholder
 *  beside a field name reads as a finding about that field. Every number is
 *  coerced at the boundary and the cohort edges are carried through as the
 *  row states them. Why a row drew nothing is day30Verdict's answer, and the
 *  page prints it. */
export interface Day30Reading {
  /** S(30), R(30), X(30) and the interval, as whole percentages. */
  pct: number;
  lo: number;
  hi: number;
  /** Half the interval's width, in points. */
  hw: number;
  r: number;
  x: number;
  n: number;
  cohortFrom: string;
  cohortTo: string;
  /** THE POOL THE FIGURE WAS COMPUTED ON, as whole percentages, or null where
   *  the row did not publish them. `gateShare` is the share of the field's
   *  dated day-30 cohort that cleared BOTH tests — the observability bucket and
   *  the board's own events — and `topBoardShare` is how much of THAT one board
   *  holds. Both are printed beside the figure: the sentence's basis is not
   *  "boards we read to the end" any more, and a field that is one board is not
   *  a field. */
  gateShare: number | null;
  topBoardShare: number | null;
  /** How many employers' boards the pool holds; absent where the row does not say. */
  boards?: number;
}
/** ROUNDING THAT CANNOT OVERSTATE WHAT WE KNOW. Every percentage on this line
 *  is a specific kind of claim, and nearest-integer rounding turns some of them
 *  false at the edges: a share of 0.9983 printed as "100%" asserts that every
 *  role stayed up, a complement of 0.0012 printed as "at most 0%" asserts that
 *  none came down, and a half-width of 0.00055 printed as "±0 points" asserts
 *  an exact measurement. So each figure rounds in the direction its own clause
 *  can afford: a bound outward, a "±" up, and a point estimate to the nearest
 *  point but never onto an endpoint it does not actually sit on. */
const pctPoint = (v: number) => {
  const c = Math.max(0, Math.min(1, v));
  const r = Math.round(c * 100);
  if (r === 100 && c < 1) return 99;
  if (r === 0 && c > 0) return 1;
  return r;
};
const pctFloor = (v: number) => Math.floor(Math.max(0, Math.min(1, v)) * 100);
const pctCeil = (v: number) => Math.ceil(Math.max(0, Math.min(1, v)) * 100);
export const day30Reading = (row: Day30Row): Day30Reading | null => {
  if (row.sufficient_30 !== true) return null;
  const s = numOr(row.still_open_30);
  const lo = numOr(row.still_open_30_lo);
  const hi = numOr(row.still_open_30_hi);
  const r = numOr(row.taken_down_30);
  const x = numOr(row.relist_rate_30);
  const n = numOr(row.n_at_risk_30);
  if (s === null || lo === null || hi === null || r === null || x === null || n === null) return null;
  // THE POSITIVE CONTROL AND THE THREE TERMS BESIDE IT. A row whose response
  // carries no event count at all is refused outright: it was computed by a
  // function whose day-30 test could pass on a cohort that produced nothing,
  // and a share drawn from such a pool is pulled toward one in exactly the
  // accusing direction. An explicit event count below the floor is refused
  // for the same reason with the count in hand.
  const ev = numOr(row.events_30);
  if (row.events_30 === undefined || ev === null || ev < MIN_EVENTS_30) return null;
  // THE FILL TERMS. Published beside S(30) are a fill rate and a relist rate,
  // so a cohort with no fills of its own may not carry either, and a cohort
  // whose relists outnumber its fills may not carry a fill CEILING we have
  // already conceded is understated by the collector's relist dedupe. Both
  // columns must be present: a response that answers events_30 and not these
  // came from a function whose gate had neither term.
  const fl = numOr(row.fills_30);
  const rl = numOr(row.relists_30);
  if (row.fills_30 === undefined || row.relists_30 === undefined || fl === null || rl === null) return null;
  if (fl < MIN_FILLS_30 || rl > fl) return null;
  if (n < MIN_N_AT_RISK_30) return null;
  if ((hi - lo) / 2 > MAX_HALF_WIDTH_30) return null;
  // AND THE PRECISION THE SENTENCE CLAIMS, relative to the complement it is
  // about. An absolute half-width is blind exactly where the sentence is most
  // damning; see MAX_REL_HALF_WIDTH_30.
  if ((hi - lo) / 2 > MAX_REL_HALF_WIDTH_30 * (1 - s)) return null;
  if (!identityHolds30(r, x, s)) return null;
  if (typeof row.cohort_from !== "string" || typeof row.cohort_to !== "string") return null;
  if (row.cohort_from.length === 0 || row.cohort_to.length === 0) return null;
  const gs = numOr(row.gate_share_30);
  const tb = numOr(row.top_board_share_30);
  const nb = numOr(row.admitted_boards_30);
  return {
    pct: pctPoint(s), lo: pctFloor(lo), hi: pctCeil(hi), hw: pctCeil((hi - lo) / 2),
    r: pctCeil(r), x: pctFloor(x), n: Math.round(n), cohortFrom: row.cohort_from, cohortTo: row.cohort_to,
    gateShare: gs === null ? null : pctPoint(gs), topBoardShare: tb === null ? null : pctPoint(tb),
    ...(nb === null || nb <= 0 ? {} : { boards: Math.round(nb) }),
  };
};
/** WHY A ROW DREW NOTHING, in the order the terms are checked. Each of these
 *  is a sentence the page is willing to print beside the field's name, and
 *  each states an absence as an absence: "we saw nothing happen" is never
 *  rounded to "nothing happened", and a withheld share is never rendered as a
 *  zero, a dash or an "n/a". The order is deliberate — the most fundamental
 *  failure wins, so a field with no observed events is reported as having
 *  shown us nothing rather than as having too wide an interval, which is the
 *  same statement wearing a statistician's clothes. */
export const DAY30_WITHHELD_REASONS = [
  "uncontrolled", "unread", "ungated", "noEvents", "fewEvents", "noFills", "relists",
  "fewRoles", "width", "precision", "arithmetic", "undated", "declined",
] as const;
export type Day30WithheldReason = (typeof DAY30_WITHHELD_REASONS)[number];
export type Day30Verdict =
  | { state: "published"; reading: Day30Reading }
  | { state: "withheld"; reason: Day30WithheldReason };
/** THE THREE STATES, the pattern /jobs already applies to "actively hiring":
 *  published, withheld with its reason named, and — at the page level, not
 *  here — unmeasured, when the response carried no day-30 gate on any row and
 *  the whole surface stays silent. A verdict is `published` only when
 *  day30Reading returns a reading for the same row, so the sentence the page
 *  draws and the reason it would otherwise give cannot come apart. */
export const day30Verdict = (row: Day30Row): Day30Verdict => {
  const withheld = (reason: Day30WithheldReason): Day30Verdict => ({ state: "withheld", reason });
  // No published event count means the answer predates the positive control.
  // This is the one term that is about the FUNCTION rather than the field,
  // and it is checked first because nothing below it can be believed without
  // it: on a response of that shape, every other term passes vacuously.
  if (row.events_30 === undefined) return withheld("uncontrolled");
  const s = numOr(row.still_open_30);
  const lo = numOr(row.still_open_30_lo);
  const hi = numOr(row.still_open_30_hi);
  const r = numOr(row.taken_down_30);
  const x = numOr(row.relist_rate_30);
  const n = numOr(row.n_at_risk_30);
  const ev = numOr(row.events_30);
  // The gate admitted nothing: on a board we can only read part of, a takedown
  // is invisible and every posting would seem to have stayed up, so the RPC
  // returns NULL rather than 1.0 and there is nothing to report.
  if (s === null || lo === null || hi === null || r === null || x === null || n === null || ev === null) {
    // WHICH ABSENCE IT IS, from the row's own denominator. NULL day-30 columns
    // have two causes and they are different sentences: nothing of this field
    // reached the cap in this cohort at all, or things did reach it and none of
    // them passed every admission test. The gate share's denominator is
    // published precisely so the page does not have to guess, and the older
    // copy asserted the first for both — which was false about a field where a
    // board we read to the end had dated roles reach the cap and simply showed
    // us no events of its own.
    //
    // THE SENTENCE NAMES THREE TESTS, NOT TWO. Since the watch floor
    // (20261002121843) a role is admitted only if it was also posted after we
    // began reading its board, with every read of it from then on a full one,
    // and the field's stored contract says so. The copy named the two tests it
    // was written beside until 2026-10-02, so a field the floor emptied --
    // dated roles on a board read to the end that showed us events, refused
    // because we had not been watching it the whole time -- was told none of
    // its roles sat on such a board, which was false about exactly those
    // boards. The three-test sentence is true on either definition: a role
    // refused under two of the tests is refused under all three, so it stays
    // true for however long the page ships ahead of the migration. Same for
    // fewRoles below: fewer than the floor passing two means fewer passing three.
    // The keys were renamed with the meaning, so a locale left on the old
    // sentence falls back to this English rather than serving the old claim.
    const dn = numOr(row.dated_cohort_n_30);
    return withheld(dn !== null && dn > 0 ? "ungated" : "unread");
  }
  if (ev === 0) return withheld("noEvents");
  if (ev < MIN_EVENTS_30) return withheld("fewEvents");
  const fl = numOr(row.fills_30);
  const rl = numOr(row.relists_30);
  // A response carrying events_30 but neither fill count came from a function
  // whose gate had no fill term; that is the same class of answer as one with
  // no event count, so it is refused under the same reason.
  if (row.fills_30 === undefined || row.relists_30 === undefined || fl === null || rl === null) {
    return withheld("uncontrolled");
  }
  if (fl < MIN_FILLS_30) return withheld("noFills");
  if (rl > fl) return withheld("relists");
  if (n < MIN_N_AT_RISK_30) return withheld("fewRoles");
  if ((hi - lo) / 2 > MAX_HALF_WIDTH_30) return withheld("width");
  if ((hi - lo) / 2 > MAX_REL_HALF_WIDTH_30 * (1 - s)) return withheld("precision");
  if (!identityHolds30(r, x, s)) return withheld("arithmetic");
  const reading = day30Reading(row);
  if (reading) return { state: "published", reading };
  // TWO DIFFERENT REFUSALS, NOT ONE. Reaching here means every term this page
  // can check has passed. If the server also said the reading was sufficient,
  // the only thing day30Reading can still be refusing is the cohort's own
  // dates, which the sentence prints — that is not the server declining, and
  // telling a reader the reading "did not pass its own sufficiency test" when
  // it passed every term would be a second false statement beside the one the
  // refusal replaced.
  if (row.sufficient_30 === true) return withheld("undated");
  return withheld("declined");
};
/** THE SENTENCE EACH REFUSAL PRINTS. The key is spelled out per reason rather
 *  than built from the reason's name so that a reason added in code without a
 *  translation cannot fall through to a raw key on the page, and the English
 *  beside it is the inline default every other string on this page carries.
 *  Every one of these states an absence in OUR record. None of them says a
 *  field's roles stayed up, because that is the very thing we could not
 *  measure — the sentence that would be a finding is the one we are refusing
 *  to print. */
export const DAY30_REASON_KEY: Record<Day30WithheldReason, string> = {
  uncontrolled: "ghostIndex.stillUp30ReasonUncontrolled",
  unread: "ghostIndex.stillUp30ReasonUnread2",
  ungated: "ghostIndex.stillUp30ReasonUngated2",
  noEvents: "ghostIndex.stillUp30ReasonNoEvents",
  fewEvents: "ghostIndex.stillUp30ReasonFewEvents",
  noFills: "ghostIndex.stillUp30ReasonNoFills",
  relists: "ghostIndex.stillUp30ReasonRelists",
  fewRoles: "ghostIndex.stillUp30ReasonFewRoles3",
  width: "ghostIndex.stillUp30ReasonWidth",
  precision: "ghostIndex.stillUp30ReasonPrecision",
  arithmetic: "ghostIndex.stillUp30ReasonArithmetic",
  undated: "ghostIndex.stillUp30ReasonUndated",
  declined: "ghostIndex.stillUp30ReasonDeclined",
};
export const DAY30_REASON_EN: Record<Day30WithheldReason, string> = {
  uncontrolled:
    "this share has not been recomputed since we found that our day-30 test could pass on roles we had never once seen come down, so the earlier figure is withheld rather than reprinted",
  unread:
    "no dated role of this field reached our 30-day cap in this cohort at all, on any board — there is no sample here to measure, not a sample that came out badly",
  ungated:
    "dated roles of this field did reach the cap in this cohort, but none of them passed all three of our tests: sitting on a board we can read to the end, being posted after we began reading that board with every read of it from the day of posting a full one, and that board having shown us takedowns or re-listings of its own; where a board can only be read in part a role coming down is invisible to us, a role posted before we were reading its board in full could have come down without our seeing it, and where a board's own cohort showed us nothing we cannot tell that from a board we are failing to read",
  noEvents:
    "not one dated role in this cohort was seen taken down or re-listed, so there is nothing for a share to be measured against — that is what our record holds, not what the field did",
  fewEvents:
    "fewer than {{minEvents}} dated roles in this cohort were seen taken down or re-listed, too few to stand a share on",
  noFills:
    "fewer than {{minFills}} dated roles in this cohort were seen taken down for good — the events here were re-listings — and two of the three shares this line publishes are a taken-down share and a re-listed share, neither of which a cohort with no fills can stand behind",
  relists:
    "more of this cohort's roles were seen re-listed than taken down for good, and our collector records only the first re-listing of a title per day, so the taken-down share would be a ceiling resting on the smaller half of what we saw",
  fewRoles:
    "fewer than {{minN}} of its dated roles reached the cap having passed all three of our tests — on a board read to the end, posted after we began reading that board with every read of it since a full one, and on a board seen to produce events of its own",
  width:
    "the interval around the share is wider than ±{{maxHw}} points, which is too wide to print as a figure",
  precision:
    "the interval around the share is more than {{maxRel}}% as wide as the share of roles it says came down, so it does not pin that share at all — an interval can be narrow in points and still say nothing, and that is exactly what happens as the share still advertised approaches everything",
  undated:
    "the reading passed every term, but this cohort's own start and end dates were not published with it, and this sentence has no period to name without them",
  arithmetic:
    "the three shares we publish together did not add up to one on this read, so at least one of them is wrong and we cannot tell which",
  declined:
    "the reading did not pass its own sufficiency test, and the columns it published do not say which term refused it",
};
/** Whether the RPC that answered carries the day-30 columns at all. The
 *  disclosure of WHICH fields lack a reading is only true once the function
 *  that decides it has run; against an old RPC it would name every field as
 *  unread, which is a claim the response cannot support. */
export const day30ColumnPresent = (rows: Array<Pick<FillCurveRow, "sufficient_30">>): boolean =>
  rows.some((r) => typeof r.sufficient_30 === "boolean");
/** docs/hiring-health-model.md §4/§5. The horizon sits strictly inside the
 *  observable window for every dated posting; the coverage bands say what
 *  population the rate speaks for and are NOT part of `sufficient`. */
const FILL_HORIZON_DAYS = 14;
const FILL_COVERAGE_PLAIN = 0.6;
const FILL_COVERAGE_QUALIFY = 0.3;

interface AuditResult {
  at: string;
  sampled: number;
  live: number;
  gone: number;
  unknown: number;
  /** The share of `unknown` where the board answered fine and we simply could
   *  not read past our own page cap. Absent on audits written before .64. */
  pageCapped?: number;
  /** `unknown` minus `pageCapped` — probes where the fetch genuinely failed. */
  unreachable?: number;
  /** live + gone: the probes the accuracy figure below is actually computed on. */
  decided?: number;
  decidedPct?: number | null;
  accuracyPct: number | null;
  /** Rolling ~30-day history of daily audits, oldest first. */
  history?: Array<{ at: string; sampled: number; accuracyPct: number | null }>;
  /** What share of the corpus the sample actually reached, and what it missed. */
  coverage?: {
    coveredSharePct: number | null;
    /** Coverage shares come from planner estimates, not a census. */
    basis?: string;
    sourcesSampled: number;
    sourcesWithRows: number;
    missingSources: Array<{ source: string; postings: number | null; sharePct: number | null; reason: string }>;
    /** Systems whose posting count could not be read at all this run. */
    countsUnavailable?: string[];
  };
  /** Stratified per-vendor results (the audit samples every hiring system). */
  byVendor?: Record<string, { sampled: number; accuracyPct: number | null }>;
  /** Systems that looked low on the even draw and were re-checked deeper before
   *  their figure was published. `sampled` above stays the even draw. */
  deepened?: Array<{ source: string; firstPassPct: number; added: number }>;
}

const rpc = (fn: string, args?: Record<string, unknown>) =>
  (supabase as unknown as { rpc: (f: string, a?: Record<string, unknown>) => Promise<{ data: unknown }> }).rpc(fn, args);

// EVERY NUMBER AND DATE ON THIS PAGE PRINTS IN en-US (S14X-255), as the bake
// prints it: a bare toLocale call followed the browser's locale, so the same
// figure hydrated differently from the baked HTML outside the US.
const EN = "en-US";
const fmt = (n: number | null | undefined) => (typeof n === "number" ? n.toLocaleString(EN) : "—");
const stampOf = (iso: string) => new Date(iso).toLocaleString(EN);
/** A tile that has not been answered yet. Drawn INSTEAD of "—" while the
 *  stats read is in flight, so an unanswered tile cannot be mistaken for an
 *  empty one. Sized to the number it stands in for. */
const Skel = () => <span aria-hidden="true" className="inline-block h-7 w-20 rounded bg-muted animate-pulse align-middle" />;

interface FreshnessStats {
  boards: number;
  p50_min: number | null;
  p95_min: number | null;
  /** When the rollup behind these figures was computed. */
  computed_at?: string | null;
}

/** THE GHOST FIGURES' OWN STAMP, AND WHETHER THEY WERE CARRIED (S14X-160).
 *
 *  The tiles were dated by the cache row's top-level computed_at, which is
 *  when the hourly copy ran, not when refresh_ghost_stats computed the
 *  figures (live, 2026-11-15: root 03:27, ghost_stats 03:05). They are dated
 *  by the row's own computed_at, and carried when the cache names
 *  'ghost_stats' in its stale_parts (it copied the part from an earlier run)
 *  or the row names pieces its writer could not recompute (20261112194000).
 *  Before that migration the row has no stale_parts, and only the cache's
 *  word counts. */
export interface GhostStatsStamp {
  computedAt: string | null;
  carried: boolean;
  /** The row's own carried pieces; empty when only the cache said "carried". */
  parts: string[];
}
export const ghostStatsStamp = (cache: Record<string, unknown> | null, row: Stats | null): GhostStatsStamp => {
  const at = typeof row?.computed_at === "string" && !Number.isNaN(new Date(row.computed_at).getTime()) ? row.computed_at : null;
  const parts = Array.isArray(row?.stale_parts) ? row!.stale_parts!.filter((x): x is string => typeof x === "string") : [];
  const cacheStale = Array.isArray(cache?.stale_parts) ? (cache!.stale_parts as unknown[]) : [];
  return { computedAt: at, carried: Boolean(row) && (parts.length > 0 || cacheStale.includes("ghost_stats")), parts };
};
const STALE_PART_WORDS: Record<string, string> = {
  counts: "the open-role counts",
  median_days_open: "the median age",
  closures: "the closure figures",
};

/** How many runs the trend draws, the newest last. */
export const AUDIT_TREND_RUNS = 14;

/** THE RE-CHECK'S AGE (SEO-F07). It is scheduled once a day; past 36 hours the
 *  page stops saying it runs daily and says how old the newest run is. */
export const auditAgeHours = (at: string | null | undefined, now: number = Date.now()): number | null => {
  const t = typeof at === "string" ? new Date(at).getTime() : NaN;
  return Number.isFinite(t) ? (now - t) / 3_600_000 : null;
};
const ageWords = (h: number) => (h >= 48 ? `${Math.floor(h / 24)} days` : `${Math.round(h)} hours`);
/** Past this many hours since the newest run, the re-check is not called daily. */
export const AUDIT_DAILY_MAX_HOURS = 36;
/** A run's date as the page prints it beside a cadence: the UTC day, spelled so no reader can swap day and month. */
export const auditRunDate = (at: string): string =>
  new Date(at).toLocaleDateString(EN, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
/** WHAT THE PAGE MAY SAY ABOUT THE RE-CHECK'S CADENCE (CONTENT-7): "daily" only
 *  while the newest run is under AUDIT_DAILY_MAX_HOURS old; past it, that it is
 *  scheduled daily and the date of the latest run; with no run read (still
 *  loading, or a failed read), only that it is scheduled daily. */
export type AuditCadence = { kind: "daily" } | { kind: "stale"; latest: string } | { kind: "unknown" };
export const auditCadence = (at: string | null | undefined, now: number = Date.now()): AuditCadence => {
  const h = auditAgeHours(at, now);
  if (h === null) return { kind: "unknown" };
  return h > AUDIT_DAILY_MAX_HOURS ? { kind: "stale", latest: auditRunDate(at as string) } : { kind: "daily" };
};
/** The confirmed-live method line, opened by the cadence the run record supports. */
export const accuracyMethodLead = (c: AuditCadence): string =>
  c.kind === "daily"
    ? "Every day we draw ~100 served postings and re-check each at the company's own system."
    : c.kind === "stale"
      ? `The re-check is scheduled daily; latest run ${c.latest}. Each run draws ~100 served postings and re-checks each at the company's own system.`
      : "The re-check is scheduled daily. Each run draws ~100 served postings and re-checks each at the company's own system.";
/** The trend's caption: how many runs the bars are, and the dates they span (never "days": a run can be missed). */
export const auditTrendCaption = (shown: ReadonlyArray<{ at: string }>): string => {
  const n = shown.length;
  const first = n > 0 ? auditRunDate(shown[0].at) : "";
  const last = n > 0 ? auditRunDate(shown[n - 1].at) : "";
  const span = first === last ? first : `${first}–${last}`;
  return `Latest ${n} ${n === 1 ? "run" : "runs"}, ${span} — hover any bar for the dated measurement.`;
};

/** WHAT THE 90-DAY CLOSURE COUNT IS (S14X-192): rows in the closure log, not
 *  distinct roles, in the bake's own noun ("closure events"). */
export const CLOSURE_COUNT_IS = "closure events over the window (a posting that came down more than once counts each time)";

/** The "How we measure" panel the first screen's method link opens. */
export const HOW_WE_MEASURE_DETAILS_ID = "how-we-measure-details";

export default function GhostJobIndex() {
  // SEO-010: an employer link goes to its written company page, or to the
  // live board filtered to the board when the bake wrote none.
  const companyHref = useCompanyBoardHref();
  const [stats, setStats] = useState<Stats | null>(null);
  // LOADING IS NOT "NO DATA". fmt() renders "—" for a missing number, and for
  // the first several seconds of every visit every number is missing — so the
  // page opened on three dashes beside a hardcoded "30 days", indistinguishable
  // from a failed read, on a page whose subject is whether numbers can be
  // trusted. While this is true the tiles draw a skeleton instead.
  const [statsLoading, setStatsLoading] = useState(true);
  /** When refresh_ghost_stats computed the figures: the row's OWN stamp,
   *  never the cache row's (S14X-160). Null when the row carries none. */
  const [statsComputedAt, setStatsComputedAt] = useState<string | null>(null);
  /** The figures were carried forward from an earlier run, and which pieces. */
  const [statsCarried, setStatsCarried] = useState<{ carried: boolean; parts: string[] }>({ carried: false, parts: [] });
  /** Hours since those figures were computed; null when they are live. */
  const statsStaleHours = statsComputedAt
    ? (Date.now() - new Date(statsComputedAt).getTime()) / 3_600_000
    : null;
  const [leaders, setLeaders] = useState<Leader[]>([]);
  /** Guarded fill counts for the leaderboard, keyed by token. Empty until the
   *  curve answers; `curveGuardRan` says which of "not yet" and "cannot" we are
   *  in, so the rows degrade to a count-free badge rather than to a stale one. */
  const [leaderCurve, setLeaderCurve] = useState<Record<string, LeaderCurve>>({});
  const [curveGuardRan, setCurveGuardRan] = useState(false);
  /** When the leaderboard's rows were computed -- the cache part's OWN stamp.
   *  Null when the rows were read live, exactly as statsComputedAt is null
   *  for live figures: a live read has no stamp to print and borrows none. */
  const [leaderboardComputedAt, setLeaderboardComputedAt] = useState<string | null>(null);
  /** The refresh named 'actively_hiring' in stale_parts: the rows are a
   *  carry-forward from an earlier run, and the date beside them says so. */
  const [leaderboardCarried, setLeaderboardCarried] = useState(false);
  /** The cache held no leaderboard AND the live read failed. Distinguished
   *  from "no rows" so the section renders its unavailable state rather than
   *  nothing -- an absent list under a heading about who is hiring reads as
   *  a finding, and this is not one. */
  const [leadersUnavailable, setLeadersUnavailable] = useState(false);
  const leaderboardStaleHours = leaderboardComputedAt
    ? (Date.now() - new Date(leaderboardComputedAt).getTime()) / 3_600_000
    : null;
  // WAS get_employer_benchmarks — a median over "roles that stayed posted at
  // least a week", which is to say a median drawn from a window of [7, 30]
  // days by construction. It could not have come out anywhere but ~15 whatever
  // employers did, and the caption beneath it published the two things that
  // made it wrong as if they were method: the seven-day floor, and an origin
  // that fell back to our own first sighting when the employer stated no date.
  // Replaced by the fill curve, which censors rather than deletes.
  const [fillCurve, setFillCurve] = useState<FillCurveRow[]>([]);
  /** When the curve's rows were computed -- the cache part's OWN stamp, which
   *  on a carried run is older than the row it arrived in. Null until the
   *  cache answers with a usable part; there is no live read to be null for. */
  const [fillCurveComputedAt, setFillCurveComputedAt] = useState<string | null>(null);
  /** The refresh named the part in stale_parts: these rows are a carry-forward
   *  from an earlier run, and the date beside them says so. */
  const [fillCurveCarried, setFillCurveCarried] = useState(false);
  /** Which of the section's states to draw. "pending" until the cache read
   *  settles; "ready" when a stamped part came back (with or without rows);
   *  "absent" when the row carries no usable part, which the section says as
   *  "not yet computed"; "unreadable" when the row itself could not be read,
   *  which it says as a fact about our read. Never an error, never a live call. */
  const [fillCurveStatus, setFillCurveStatus] = useState<"pending" | "ready" | "absent" | "unreadable">("pending");
  const [audit, setAudit] = useState<AuditResult | null>(null);
  // Distinguishes "audit could not be read" from "not fetched yet", so the
  // page can say which rather than showing a confident blank.
  const [auditUnavailable, setAuditUnavailable] = useState(false);
  const [freshness, setFreshness] = useState<FreshnessStats | null>(null);
  // Per-vendor company-stated date coverage — the same probe the ops
  // heartbeat reads, published as a trust stat: it names exactly which
  // hiring systems state post dates and how much of the corpus that covers.
  const [dateCov, setDateCov] = useState<Array<{ source: string; total: number; datedPct: number }>>([]);

  useEffect(() => {
    (async () => {
      try {
        // Fast path: the hourly stats cache supplies the two slow aggregates
        // (ghost_stats ~4.9s live, date_coverage which otherwise 500s). The
        // fast calls (freshness, audit) run live below; the leaderboard reads
        // the cache's seventh part first (20260909228000) and goes live only
        // when that part is unusable.
        const { data: cacheRaw } = await Promise.resolve(rpc("get_stats_cache")).catch(() => ({ data: null }));
        const cache = (cacheRaw && typeof cacheRaw === "object" && !Array.isArray(cacheRaw)) ? (cacheRaw as Record<string, unknown>) : null;
        // THE FIELD CURVE COMES OFF THE SAME ROW, AND OFF NOTHING ELSE.
        //
        // This page read it live on every visit, inside the caught Promise.all
        // below: 34s on 2026-09-25, 47s at 14:xx on 2026-09-27, and a 60s
        // statement timeout with NO rows at 18:xx and 23:xx the same day --
        // which blanked the whole "by field" section exactly as an empty
        // answer would have. The hourly refresh now writes the curve as a part
        // of this row; the page reads that part through the one shared reader
        // and keeps the part's OWN stamp, so a carried copy is dated by the
        // run that computed it and not by the row it arrived in. There is
        // deliberately no live fallback: the section says "not yet computed"
        // when the part is absent and "could not be read" when the row is,
        // and never pays for the scan.
        const cachedCurve = readCachedFillCurve<FillCurveRow>(cache);
        if (cachedCurve.state === "ready") {
          setFillCurve(cachedCurve.rows);
          setFillCurveComputedAt(cachedCurve.computedAt);
          setFillCurveCarried(cachedCurve.carried);
        }
        setFillCurveStatus(cachedCurve.state);
        // THE STATS TILES DO NOT WAIT FOR THE LEADERBOARD. They used to sit
        // inside the same Promise.all as get_actively_hiring_companies, which
        // answered in 15.9s on 2026-09-10 after 20260909217000 made the fill
        // curve it calls heavier — so three numbers that had arrived in 0.24s
        // showed a skeleton for sixteen seconds. The stats read settles on its
        // own here and paints; the slower reads join below. Behaviour is
        // otherwise unchanged: the same retry, the same "—" for a failed read.
        const s = await (cache?.ghost_stats
          ? Promise.resolve({ data: [cache.ghost_stats] })
          : Promise.resolve(rpc("get_ghost_job_index_stats")).catch(() => ({ data: null })));
        {
          const early = Array.isArray(s.data) ? (s.data[0] as Stats) : null;
          // The row's own stamp goes up WITH the figures (indexes round 2):
          // the first-screen answer is dated by it, and it used to arrive only
          // after the audit, freshness and date-coverage reads had all settled.
          // Same reader, same value as the assignment further down.
          if (early) {
            const st = ghostStatsStamp(cache, early);
            setStats(early);
            setStatsComputedAt(st.computedAt);
            setStatsCarried({ carried: st.carried, parts: st.parts });
            setStatsLoading(false);
          }
        }
        // THE LEADERBOARD COMES OFF THE HOURLY CACHE, LIKE THE TILES DO.
        //
        // It sat in the Promise.all below as the one live call that took
        // 13.8-25.7s (five runs, 2026-09-14), so the section that names this
        // page painted last, or not at all when the RPC's own 25s header
        // fired. The refresh that computes the six cached parts now computes
        // this one too (20260909228000); the page reads it first, with the
        // part's OWN computed_at, and only when the cache carries no usable
        // leaderboard -- key absent, part null, unstamped or empty -- does it
        // fall back to the live RPC. That fallback is deliberately DETACHED:
        // it is not awaited by anything, so neither the tiles (already
        // painted above) nor the audit, freshness and field-curve reads below
        // wait on it. It resolves into the same state the cache would have
        // filled, minus the stamp, and a failed fallback marks the section
        // unavailable rather than leaving it absent.
        const cachedBoard = readCachedLeaderboard(cache);
        if (cachedBoard) {
          setLeaders(cachedBoard.rows);
          setLeaderboardComputedAt(cachedBoard.computedAt);
          setLeaderboardCarried(cachedBoard.carried);
        } else {
          // Promise.resolve first: a PostgREST builder is a thenable WITHOUT
          // .catch, and calling .catch on one throws synchronously.
          void Promise.resolve(rpc("get_actively_hiring_companies", { p_limit: 20 }))
            .catch(() => ({ data: null }))
            .then((l) => {
              if (Array.isArray(l.data)) setLeaders(l.data as Leader[]);
              else setLeadersUnavailable(true);
            });
        }
        const [a, f, b] = await Promise.all([
          // EVERY CALL IN THIS ARRAY CARRIES ITS OWN .catch, wrapped in
          // Promise.resolve(...).catch(() => ({ data: null })) for the reason
          // the comment two entries down records: a PostgREST thenable that
          // rejects kills the whole Promise.all, and "verified live: every tile
          // went —". The leaderboard read used to sit here bare, so a single
          // failed leaderboard read blanked total_open, total_companies and
          // median_days_open — three numbers that were sitting in the stats
          // cache the whole time. It has since left this array altogether.
          // The daily self-audit result. This was a direct table read on
          // job_board_meta, under a comment asserting the table was
          // public-read. It is not — anon gets 42501 permission denied — so
          // `audit` was ALWAYS null and the panel below (gated on `audit &&`)
          // has never rendered for a single visitor, while the methodology
          // section promised the results were "published above, unedited".
          // get_stats_cache() exists for exactly this reason; the audit now
          // has its own accessor (migration 20260727180000).
          Promise.resolve(rpc("get_audit_result")).catch(() => ({ data: null })),
          // PostgREST builders are thenables WITHOUT .catch — calling .catch on
          // one throws synchronously and would kill this whole Promise.all
          // (verified live: every tile went "—"). Promise.resolve assimilates
          // the thenable into a real Promise first.
          Promise.resolve(rpc("get_freshness_stats")).catch(() => ({ data: null })),
          // Per-vendor date coverage: the cache first (the live RPC full-scans
          // 557k rows), the live read only when the cache has no copy. It
          // joins this array so a cache miss pays for it concurrently with the
          // two reads above rather than after the stats retry below. The
          // third slot used to be the field curve read LIVE, which is the
          // 60-second timeout the cache read above exists to retire.
          cache?.date_coverage
            ? Promise.resolve({ data: cache.date_coverage })
            : Promise.resolve(rpc("get_date_coverage")).catch(() => ({ data: null })),
        ]);
        // WHEN THESE NUMBERS WERE COMPUTED, carried alongside them.
        //
        // The cache is the fast path and is normally an hour old, which nobody
        // needs told. It is not always an hour old: on 2026-08-07 it was 4.3
        // days stale, because get_ghost_job_index_stats() had started timing
        // out (57014 at 60s) as the corpus passed 590k postings, and the hourly
        // refresh had been failing silently since 2026-08-03. The page went on
        // publishing 562,873 open jobs against a real 590,870 — understating
        // its own board by 28,000 — with nothing on screen dating the claim.
        //
        // A stale statistic that names its date is honest. The same number
        // presented as current is not, and this page's entire subject is
        // whether job numbers can be trusted.
        let srow = Array.isArray(s.data) ? (s.data[0] as Stats) : null;
        // The stats RPC can time out on a cold cache and succeed warm — one
        // spaced retry turns a half-blank page into a reliably full one.
        if (!srow) {
          await new Promise((r) => setTimeout(r, 1500));
          const s2 = await rpc("get_ghost_job_index_stats");
          srow = Array.isArray(s2.data) ? (s2.data[0] as Stats) : null;
        }
        if (srow) setStats(srow);
        // Dated by the row's own computed_at, from the cache's copy and from a
        // live read alike: both serve the same precomputed row (S14X-160).
        const stamp = ghostStatsStamp(cache, srow);
        setStatsComputedAt(stamp.computedAt);
        setStatsCarried({ carried: stamp.carried, parts: stamp.parts });
        const frow = Array.isArray(f.data) ? (f.data[0] as FreshnessStats) : null;
        if (frow && typeof frow.p50_min === "number") setFreshness(frow);
        // The RPC returns the stored value directly; the old table read
        // returned a row wrapper. Accept either so a stale deploy of one half
        // still renders rather than silently blanking again.
        const araw = a.data as (AuditResult & { v?: AuditResult }) | null;
        const av = araw?.v ?? araw;
        if (av && typeof av.accuracyPct === "number") setAudit(av);
        else setAuditUnavailable(true);
        // RPC shape is (source, total, dated) — the pct is ours to compute.
        // Read above, in the Promise.all: the cache's copy or the live fallback.
        const dc = b;
        if (Array.isArray(dc.data)) {
          setDateCov((dc.data as Array<{ source: string; total: number; dated: number }>)
            .filter((r) => r && typeof r.total === "number" && r.total > 0)
            .map((r) => ({ source: r.source, total: r.total, datedPct: (Number(r.dated) / Number(r.total)) * 100 }))
            .sort((x, y) => y.total - x.total));
        }
      } catch {
        /* RPCs not deployed yet — page still renders its explainer */
      } finally {
        setStatsLoading(false);
      }
    })();
  }, []);

  // THE LEADERBOARD'S COUNT, RE-READ THROUGH THE FEED-DARK GUARD.
  //
  // Deliberately a second, later request rather than part of the batch above:
  // it depends on which tokens came back, it must never delay first paint, and
  // its failure must cost the page nothing but the fill claim itself. Twenty
  // tokens against a function budgeted for two hundred.
  useEffect(() => {
    if (leaders.length === 0) return;
    let live = true;
    void (async () => {
      const { data } = await Promise.resolve(
        rpc("get_company_fill_curve", { p_tokens: leaders.map((l) => l.company_token) }),
      ).catch(() => ({ data: null }));
      if (!live) return;
      if (!Array.isArray(data)) { setCurveGuardRan(false); return; }
      const next: Record<string, LeaderCurve> = {};
      for (const r of data as LeaderCurve[]) {
        if (r && typeof r.company_token === "string" && typeof r.fills_90d === "number") next[r.company_token] = r;
      }
      setLeaderCurve(next);
      setCurveGuardRan(true);
    })();
    return () => { live = false; };
  }, [leaders]);

  // A link or a reload that lands on #how-we-measure opens the panel, as the
  // first screen's link does: a scroll to a closed panel is not "one tap away".
  const { hash } = useLocation();
  useEffect(() => {
    if (hash !== "#how-we-measure") return;
    const d = document.getElementById(HOW_WE_MEASURE_DETAILS_ID) as HTMLDetailsElement | null;
    if (d) d.open = true;
  }, [hash]);

  const hasClosureData = !!stats && stats.closed_90d > 0;
  /** The fill-curve rows this page actually LISTS. Hoisted so the table, the
   *  censored-median count and the coverage qualifier all describe the same
   *  population — they were three separate filters over the same array, and the
   *  two captions omitted the coverage predicate the table applies, so the page
   *  could say "in 3 of these fields…" about fields the sentence above had just
   *  promised were not listed. That is the closed_90d / median_days_to_close
   *  denominator split — the defect this whole change exists to remove —
   *  rebuilt in JSX. */
  // The third predicate is the observation window, and `sufficient` cannot
  // supply it: it counts roles at risk, observed fills and interval width, none
  // of which is a statement about how deep the log is. Lifetimes are measured
  // from the employer's stated posted_at rather than from our first sighting, so
  // a field we have watched for ten days can still put 25 roles at risk at day
  // 14 and pass every server term — and this table would then print "N% filled
  // by day 14" under a caption saying we watched for ten days. window_days is
  // the RPC's OBSERVED depth (LEAST(requested, age of the oldest closure)), so
  // it is the right thing to hold against the floor /jobs declares.
  const shownCurve = fillCurve.filter((r) => r.sufficient
    && r.dated_coverage >= FILL_COVERAGE_QUALIFY
    && r.window_days >= FILL_RATE_MIN_TRACKING_DAYS);
  /** The day-30 verdict per LISTED row: published, or withheld with the term
   *  that refused it named. A withheld row draws nothing on its own line —
   *  no dash, no "n/a", no zero — and is named above the table in the group
   *  for its reason, so a reader is told which fields have no reading AND why
   *  each one has none. That grouping only runs when the RPC carried the
   *  day-30 gate at all; against a response without it, the whole surface is
   *  silent, because "we could not measure this" is itself a claim the
   *  response has to support. */
  const { t } = useTranslation();
  const day30Rows = shownCurve.map((r) => {
    const v = day30Verdict(r);
    return { r, v, d: v.state === "published" ? v.reading : null };
  });
  const anyDay30 = day30Rows.some((x) => x.d !== null);
  const day30Withheld = day30ColumnPresent(fillCurve)
    ? DAY30_WITHHELD_REASONS
        .map((reason) => ({
          reason,
          fields: day30Rows
            .filter((x) => x.v.state === "withheld" && x.v.reason === reason)
            .map((x) => x.r.category.replace(/_/g, " ")),
        }))
        .filter((g) => g.fields.length > 0)
    : [];
  const day30WithheldCount = day30Withheld.reduce((sum, g) => sum + g.fields.length, 0);
  /** The leaders this page lists. Until the guard answers, today's list in the
   *  RPC's own order; after it, only boards with a fill the guard stands behind,
   *  ORDERED BY THE SAME COUNT THAT RENDERS. Ranking on one population while
   *  printing another is how a reader ends up looking at "40 filled" above
   *  "60 filled" under a heading that says the list is ranked by fills — the
   *  leaderboard RPC ranks on a 30-day window and the curve counts 90 days, so
   *  the two orders genuinely differ. Sorting here is within the twenty rows
   *  the RPC already chose; it does not claim to be the guarded top twenty of
   *  the whole board, and the footnote does not say that it is. */
  /** THE MEASURE FOR ONE LEADER, from the row first and the curve second —
   *  the same two-source rule /explore applies, and never mixed.
   *
   *  What this replaces: `fills_90d / open_roles`, a closure-EVENT count over a
   *  stock of open roles. It is the ranking 20260907010000 exists to delete —
   *  unbounded (2,496% on the live data), with a per-employer denominator, and
   *  mixing an 11-day row with a 50-day one as if the counts were comparable.
   *  Worse, `fills_90d` is not deduped by posting_id, so a role that closed
   *  twenty times contributed twenty "fills"; ranking on it ranked churn.
   *
   *  R(14) is a share of one employer's own risk set at one fixed horizon, so
   *  every row answers the same question over the same number of days. */
  const leaderRate = (c: Leader): { rate: number; ceiling: number | null; days: number | null; coverage: number | null } | null => {
    // The gate first, on the curve row; the two-source rule below then
    // decides which source's figure prints.
    if (!leaderFillStatable(leaderCurve[c.company_token])) return null;
    const own = numOr(c.fill_incidence_14d);
    if (own !== null) {
      // The RPC gates on the curve's `sufficient` in its own WHERE and has no
      // fallback ordering, so a row carrying an incidence IS the server's
      // sufficiency finding. The coverage floor and the observation window are
      // the two halves it explicitly leaves to the caller.
      return { rate: own, ceiling: numOr(c.filled_roles_ceiling), days: c.tracking_days ?? null, coverage: numOr(c.dated_share) };
    }
    const g = leaderCurve[c.company_token];
    if (!g || g.sufficient !== true) return null;
    const r = numOr(g.fill_rate_14);
    if (r === null) return null;
    // NO COUNT FROM THIS SOURCE. fills_90d is a closure-event count and would
    // render under the word "roles"; the rate is a cohort share and survives.
    return { rate: r, ceiling: null, days: g.tracking_days ?? null, coverage: numOr(g.dated_coverage) };
  };
  /** The leaders this page lists, and the three bars they clear to be listed —
   *  the same three `shownCurve` applies to the field table ten lines above,
   *  which were never applied here. Ranked on the rate that renders. */
  // Until the curve answers (or when it fails) no row can pass the gate, so
  // the list stays in the RPC's order with no figure on any row.
  const shownLeaders = curveGuardRan
    ? leaders
        .map((c) => ({ c, m: leaderRate(c) }))
        .filter((x): x is { c: Leader; m: NonNullable<ReturnType<typeof leaderRate>> } =>
          !!x.m
          && x.m.coverage !== null && x.m.coverage >= FILL_COVERAGE_QUALIFY
          && x.m.days !== null && x.m.days >= FILL_RATE_MIN_TRACKING_DAYS)
        .sort((a, b) => b.m.rate - a.m.rate)
        .map((x) => x.c)
    : leaders;
  // Current name first, old name second. See the note on the interface: the
  // RPC renamed tracking_days -> observed_days and this page kept reading the
  // retired one, so everything gated on it went quietly dark. Reading both
  // keeps a stats_cache row written before the rename working too.
  const trackedDays = stats?.observed_days ?? stats?.tracking_days;
  // THE OPENER PRINTED THE LEDGER'S AGE AS THE COUNT'S WINDOW. closed_90d is
  // every takedown in the last 90 days; trackedDays is how long ago the first
  // one was logged, and nothing prunes the ledger any more. While the second
  // was the smaller number the sentence was exact. From about 2026-10-12 it
  // would have told a reader that the 90-day figure was everything we watched
  // over a longer record. The span printed now is the one the count covers,
  // and once the record outruns it the record's depth is said beside it,
  // separately, as the crawler's label already does. With no depth at all the
  // only span this page knows is the count's own filter, so it says that: the
  // old fallback ("since we started") claimed the whole record, the very
  // thing it could not know.
  const closureSpan = closureCountSpanDays(trackedDays);
  const closureOpener = closureSpan === null
    ? `In the last ${CLOSURE_RECORD_WINDOW_DAYS} days`
    : trackedDays !== undefined && trackedDays > closureSpan
      ? `In the last ${closureSpan} days (our record runs ${fmt(trackedDays)} days deep)`
      : `In the ${closureSpan} days we've kept this record`;

  return (
    <div className="min-h-screen bg-background">
      {/* The baked head is kept for a reader of the bake's language: its
          description is the dated figure line (GEO-1107-04). These words are
          the head of an SPA visit and of every other language. */}
      <SEO
        title={t("ghostIndex.seoTitle")}
        description={t("ghostIndex.seoDescription")}
        path="/ghost-job-index"
        preferBakedHead
      />
      <Header />
      {/* pt-24, NOT py-10: the header is a fixed h-16 bar that emits no spacer,
          so with py-10 the H1 "The Ghost Job Index" began under its blur and the
          owner could not see the title. Jobs/Explore compensate the same way.
          id + tabIndex: index.html ships href="#main-content" as the first
          focusable element of every page; this page had no target, so a keyboard
          reader's first keystroke moved nothing. */}
      <main id="main-content" tabIndex={-1} className="max-w-4xl mx-auto px-4 pt-24 pb-10 focus:outline-none">
        <div className="flex items-center gap-2 mb-2">
          <Activity className="w-6 h-6 text-primary" />
          <h1 className="text-3xl md:text-4xl font-bold">Resume Booster Ghost Job Index</h1>
        </div>
        {/* THE FIRST-SCREEN ANSWER (indexes round 2). One dated sentence: the
            index's primary measure -- listing age by the employer's own date --
            with its basis and source, the same sentence the bake prints for a
            crawler (held to it by a cross-runtime test), in the reader's
            language. No stamp, no sentence; no direction, because the row holds
            no earlier comparable reading; never a grade. The method is one tap
            away: the link opens "How we measure" and scrolls to it. */}
        {(() => {
          const ans = ghostAnswer(stats, statsComputedAt, statsCarried.parts);
          // aria-label, not an sr-only h2: a heading here would file the share
          // control, the intro and the tiles under "The short answer".
          return (
            <section aria-label={t("ghostIndex.answerLabel")} data-ghost-answer-block="" className="mb-3">
              {ans ? (
                <p data-ghost-answer="" className="text-base md:text-lg text-foreground leading-relaxed">{t(ans.key, ans.vars)}</p>
              ) : statsLoading ? (
                <div aria-hidden="true" data-ghost-answer-loading="" className="h-16 md:h-14 rounded-lg bg-muted animate-pulse" />
              ) : !stats ? (
                <p data-ghost-answer-unavailable="" className="text-sm text-muted-foreground">{t("ghostIndex.answerUnavailable")}</p>
              ) : null}
              <a
                href="#how-we-measure"
                data-ghost-method-link=""
                onClick={() => {
                  const d = document.getElementById(HOW_WE_MEASURE_DETAILS_ID) as HTMLDetailsElement | null;
                  if (d) d.open = true;
                }}
                className="inline-flex items-center gap-1 mt-1.5 text-sm font-semibold text-primary hover:underline"
              >
                {t("ghostIndex.methodLink")} <span aria-hidden="true">↓</span>
              </a>
            </section>
          );
        })()}
        {/* The site's share control (get found round 30): the page's canonical with the study edition's anchor. */}
        <ShareLink className="mb-3" hash={listingAgeAnchor(LISTING_AGE_LATEST)} />
        <p className="text-muted-foreground mb-1">
          Ghost jobs — postings that are stale, already filled, or never real — waste job seekers' time everywhere.
          This is our live, honest measure of the opposite: postings read from employers' own hiring systems, fresh, and from companies actually hiring.
        </p>
        <p className="text-xs text-muted-foreground mb-8">
          Every figure below is computed from the full lifecycle of postings on companies' <b>official</b> job boards
          ({SERVING_SOURCE_LIST}) — {t("boardSource.tailNoOld")}.
        </p>

        {/* Headline stats — always true */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="text-2xl font-bold text-foreground">{statsLoading && !stats ? <Skel /> : fmt(stats?.total_open)}</div>
            {/* "right now" WAS A CLAIM, and for four days it was a false one.
                These figures come from an hourly cache; when that cache is
                current the wording is true and saying so costs nothing. When
                the refresh has stalled — 4.3 days on 2026-08-07, while this
                tile still said "right now" — the caption has to date itself.
                A page arguing that job numbers cannot be trusted cannot be
                sloppy about its own. */}
            <div className="text-[11px] text-muted-foreground mt-0.5">
              {(statsStaleHours !== null && statsStaleHours >= 3) || (statsCarried.carried && statsComputedAt)
                ? `open roles, as of ${new Date(statsComputedAt as string).toLocaleString(EN)}`
                : "open roles right now"}
            </div>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            {/* EMPLOYERS, NOT FEEDS. This printed total_companies —
                count(DISTINCT company_token), one per feed token — under the
                word "companies", and one employer runs several feeds (76 of
                the top 1,500 do), so the number overstated employers by
                every sub-board. total_company_names is in the same payload,
                counted in the same statement under the same predicate,
                merged by the raw company string exactly as the size-segments
                page merges — so this tile and that page cannot disagree
                about what one employer is. The population is in the caption:
                a posting the board has not withdrawn, the same rule as the
                open-roles tile beside it. */}
            <div className="text-2xl font-bold text-foreground">{statsLoading && !stats ? <Skel /> : fmt(stats?.total_company_names)}</div>
            <div className="text-[11px] text-muted-foreground mt-0.5">employers with an open posting — boards merged by name</div>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="text-2xl font-bold text-success">30 days</div>
            {/* THE CAP, AND WHERE THE READING AT THE CAP IS. The second
                sentence points at the field table's day-30 line, so it may
                only appear when at least one listed field publishes that
                line; pointing a reader at a reading that is not there is the
                "published above, unedited" audit panel all over again. */}
            <div className="text-[11px] text-muted-foreground mt-0.5">
              {anyDay30
                ? t("ghostIndex.capTileWithReading", "our freshness cap — a posting whose company-stated date passes 30 days leaves the board. The share still advertised on reaching the cap is the day-30 line in the field table below.")
                : "hard freshness cap — older postings auto-dropped"}
            </div>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="text-2xl font-bold text-foreground">
              {statsLoading && !stats ? <Skel /> : stats?.median_days_open != null ? `${stats.median_days_open}d` : "—"}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5">
              median age of an open posting, by the company's own stated post date
              {stats?.posted_coverage_pct != null && (
                <> — {Math.round(stats.posted_coverage_pct)}% of postings state one; the rest are excluded, never estimated</>
              )}
              . Systems that rewrite or move that date when a posting is edited, reposted or republished are left out of the median too
            </div>
          </div>
        </div>

        {statsCarried.carried && (
          <p data-ghost-stats-carried className="text-xs text-muted-foreground -mt-5 mb-8">
            Carried forward: the latest hourly recomputation could not finish{" "}
            {statsCarried.parts.length > 0
              ? statsCarried.parts.map((x) => STALE_PART_WORDS[x] ?? x).join(", ")
              : "these figures"}
            , so {statsCarried.parts.length > 0 ? "those are" : "they are"} from an earlier run
            {statsComputedAt ? `, no newer than ${stampOf(statsComputedAt)}` : ""}.
          </p>
        )}

        {/* Measured freshness. This is no longer the number BEHIND a claim —
            since the "re-verified within a few hours" promise was retracted
            (2026-09-06) it IS the claim: llms.txt, the field landers and
            jobsPage.sourceNote all now say "the live median and 95th-percentile
            re-check ages are published on the Ghost Job Index" and point here.
            Computed from per-board verification stamps at page load. Shown only
            when measured; never an aspiration — if this block stops rendering,
            those surfaces are pointing at nothing. */}
        {freshness && (
          <p className="text-xs text-muted-foreground -mt-5 mb-8">
            {/* WHAT IT COUNTS AND WHEN (S14X-194): the rollup's boards are the
                ones holding a live posting, measured at its own stamp. */}
            Measured {freshness.computed_at ? stampOf(freshness.computed_at) : "at page load"} across{" "}
            {fmt(freshness.boards)} job boards we read that hold a live posting: the median one had been re-checked{" "}
            <b className="text-foreground">{Math.round(freshness.p50_min ?? 0)} minutes</b> before that
            {typeof freshness.p95_min === "number" && (
              <> — 95% of them within <b className="text-foreground">{(freshness.p95_min / 60).toFixed(1)} hours</b></>
            )}
            .
          </p>
        )}

        {/* The measured accuracy stat — we audit ourselves daily and publish the
            number. Shown only when a real audit result exists; never estimated. */}
        {!audit && auditUnavailable && (
          <div className="rounded-2xl border border-border bg-muted/20 p-5 mb-8">
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-1">
              <ShieldCheck className="w-4 h-4 text-muted-foreground" /> The latest self-audit could not be loaded
            </h2>
            <p className="text-sm text-muted-foreground">
              The accuracy check is scheduled daily, but we could not read its latest result to show you just now.
              We would rather say that than print a number we have not verified — so this space stays empty
              until the real one is available.
            </p>
          </div>
        )}

        {audit && (
          <div className="rounded-2xl border border-success/30 bg-success/5 p-5 mb-8">
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-1">
              <ShieldCheck className="w-4 h-4 text-success" /> We audit ourselves — here's the number
            </h2>
            <p className="text-sm text-muted-foreground">
              On {new Date(audit.at).toLocaleDateString(EN)}, we sampled <b className="text-foreground">{audit.sampled}</b>{" "}
              listings from this board — drawn evenly across hiring systems, not at random, so a single
              broken vendor cannot hide inside a large one — and re-checked each against the company's own system:{" "}
              <b className="text-success">{audit.accuracyPct}% were confirmed live at the source</b>
              {" "}({audit.live} live, {audit.gone} already taken down
              {audit.unknown > 0 && (() => {
                // TWO REASONS A PROBE DOES NOT DECIDE, and they are opposite
                // facts about the vendor. "Unreachable" means the fetch failed.
                // A page-capped feed is the other thing entirely: it answered,
                // it parsed, and it is simply larger than one read — roughly
                // 4,300 of our 44,500 boards are on capped fetchers, so this is
                // the common case and printing it as "unreachable" would be a
                // false statement about a vendor that served every request.
                const w = audit.pageCapped ?? 0;
                const u = audit.unreachable ?? (audit.unknown - w);
                const parts: string[] = [];
                if (u > 0) parts.push(`${u} we could not reach`);
                if (w > 0) parts.push(`${w} we could not decide (their feed is larger than one read)`);
                return `, ${parts.length > 0 ? parts.join(", ") : `${audit.unknown} undecided`}`;
              })()}).
              {" "}The percentage is computed only over the probes that decided
              {typeof audit.decided === "number" ? ` (${audit.decided} of ${audit.sampled}` : ""}
              {typeof audit.decided === "number" && typeof audit.decidedPct === "number" ? `, ${audit.decidedPct}%)` : typeof audit.decided === "number" ? ")" : ""}
              {" "}— undecidable probes leave the denominator rather than counting as passes.
              The handful already taken down are pruned by the next refresh cycle.{" "}
              {(() => {
                const h = auditAgeHours(audit.at);
                return h !== null && h > AUDIT_DAILY_MAX_HOURS
                  ? `This audit is scheduled to run every day, but this is the latest run on record, ${ageWords(h)} old.`
                  : "We run this audit every day.";
              })()}
            </p>
            {/* An accuracy figure that quietly skips a hiring system is a figure
                about a different board. If a stratum was missed, the number
                says so itself rather than leaving the reader to spot a gap in
                the table below. */}
            {audit.coverage && audit.coverage.missingSources.length > 0 && (
              <p className="text-sm mt-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
                <b className="text-foreground">Read this number narrowly.</b> This run reached{" "}
                <b className="text-foreground">{audit.coverage.coveredSharePct}%</b> of the board
                ({audit.coverage.sourcesSampled} of {audit.coverage.sourcesWithRows} hiring systems).
                Not covered:{" "}
                {audit.coverage.missingSources.map((m, i) => (
                  <span key={m.source}>
                    {i > 0 && ", "}
                    <b className="text-foreground">{publicSourceLabel(m.source) ?? m.source}</b>{" "}
                    ({typeof m.sharePct === "number" ? `${m.sharePct}% of postings` : "size unknown"})
                  </span>
                ))}
                . The figure above describes only the systems that were sampled, so treat it as a
                floor for those and as unmeasured for the rest.
              </p>
            )}
            {audit.coverage && audit.coverage.missingSources.length === 0 && (
              <p className="text-xs text-muted-foreground mt-2">
                This run reached every hiring system with postings on the board
                ({audit.coverage.sourcesSampled} of {audit.coverage.sourcesWithRows}).
              </p>
            )}
            {/* Per-vendor accuracy — the audit samples every hiring system
                (stratified), so a single broken vendor can't hide inside a
                healthy blended number. Shown only for real samples. */}
            {audit.byVendor && Object.keys(audit.byVendor).length > 1 && (
              <p className="text-[11px] text-muted-foreground mt-2">
                By hiring system:{" "}
                {Object.entries(audit.byVendor)
                  .filter(([, b]) => b.sampled >= 4 && typeof b.accuracyPct === "number")
                  // Each system by its own name, the federal feed by
                  // description (indexes round 2): this printed raw keys --
                  // "smartrecruiters 100%", and the federal site's key.
                  .map(([v, b]) => [publicSourceLabel(v) ?? v, b] as const)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([v, b]) => `${v} ${b.accuracyPct}%`)
                  .join(" · ")}
              </p>
            )}
            {/* An even draw gives each system only ~6 probes, where one dead
                listing swings the figure 17 points. Any system that looked low
                is re-drawn deeper before we publish its number — so the reader
                is told which figures rest on a bigger sample than the rest,
                rather than seeing two differently-earned numbers side by side. */}
            {(audit.deepened?.length ?? 0) > 0 && (
              <p className="text-[11px] text-muted-foreground mt-1">
                {audit.deepened!.map((d) => `${publicSourceLabel(d.source) ?? d.source} looked low (${d.firstPassPct}%) on the even draw, so we re-checked ${d.added} more of its listings before publishing the figure above`).join("; ")}.
              </p>
            )}
            {/* The daily-audit trend — only once there are at least two real
                audits to show. Every bar is a published, dated measurement. */}
            {(audit.history?.length ?? 0) >= 2 && (
              <div className="mt-3">
                <div className="flex items-end gap-0.5">
                  {audit.history!.slice(-AUDIT_TREND_RUNS).map((h) => (
                    <div
                      key={h.at}
                      className="w-5 rounded-t"
                      style={{ height: `${Math.max(6, Math.round((h.accuracyPct ?? 0) * 0.4))}px`, backgroundColor: VIZ_SERIES_A }}
                      title={`${new Date(h.at).toLocaleDateString(EN)}: ${h.accuracyPct ?? "—"}% of ${h.sampled} sampled confirmed live`}
                    />
                  ))}
                </div>
                <p className="text-[11px] text-muted-foreground mt-1.5" data-audit-trend-caption="">
                  {auditTrendCaption(audit.history!.slice(-AUDIT_TREND_RUNS))}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Closure-derived stats — the moat, staged honestly */}
        <div className="rounded-2xl border border-border bg-card p-5 mb-8">
          <h2 className="text-lg font-semibold flex items-center gap-2 mb-1">
            <Clock className="w-4 h-4 text-primary" /> Do these companies take their roles down?
          </h2>
          {hasClosureData ? (
            <p className="text-sm text-muted-foreground">
              {closureOpener} we've
              logged <b className="text-foreground">{fmt(stats?.closed_90d)}</b> closure events
              across the board. Postings that never close are exactly the ghost jobs we drop.{" "}
              {/* WHAT THIS NUMBER COUNTS, SAID ON THE PAGE.
                  It held NEITHER a superseded test nor a suspect test until
                  20260906094000 added both to the cache arm that builds it, so
                  it was the one closure figure in the system that counted a
                  dark feed's several hundred logged removals as takedowns while
                  every other surface excluded them. It now holds out re-listings
                  and the batches the collector stamped at the time.
                  ONE DIFFERENCE REMAINS, and it is worth a clause rather than a
                  silence: the field figures below also apply the retroactive
                  proxy, which catches dark batches in the ~54 days of history
                  written before the collector stamped anything. This headline
                  cannot — it is a single board-wide count with no per-employer
                  open-roles denominator to compare a batch against. So the two
                  can still differ, in one direction, for one stated reason. */}
              <span className="text-muted-foreground/80">
                That count is {CLOSURE_COUNT_IS}: same-title re-listings and batches we flagged as bad feeds
                at the time are excluded. The per-field figures below go one step further and also drop batches we can
                only recognise in hindsight, from before we started stamping them — so where the two differ, this one
                is the larger.
              </span>
              {/* THE MEDIAN IS GONE, AND NAMING ITS WINDOW WAS NOT ENOUGH.
                  This sentence used to add "among roles that close within 30
                  days of being posted, a typical one goes in about N days",
                  with the window stated so the reader could discount it. The
                  disclosure was true and the number was still not a fact about
                  hiring. Two things guaranteed it:
                    1. The observable support is bounded at both ends. The board
                       drops a posting once its stated date passes 30 days, and
                       every fill surface then required the posting to have
                       stood a week before it counted. A median drawn from a
                       window of [7, 30] lands near 15 whatever employers do —
                       measured 2026-09-06, eighteen categories spanning
                       nursing, law, retail and ML research agreed to within
                       1.4 days over ~600k closures. That is not signal.
                    2. Roles that outlived the cap were not censored, they were
                       ABSENT. Dropping the slowest cases and taking a median of
                       what remains is truncation, not censoring, and it biases
                       the answer down without bound.
                  What replaces it is below: the share of roles taken down for
                  good — down and not re-listed — by day 14, with roles still
                  up and roles that passed the cap counted as unfinished rather
                  than deleted. That is R(14), the fill arm alone; the share
                  that left the board at all is larger by the relist rate,
                  which is published in its own column. Where fewer than half
                  had been taken down for good by day 30 there is no median to
                  give, and we say that instead of manufacturing one. */}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">{t("ghostIndex.closureRecordYoung")}</p>
          )}
        </div>

        {/* THE TAKE-DOWN LEADERBOARD. Headed "Actively hiring right now" until
            2026-09-09, retitled "Most roles taken down and not re-listed" that
            morning, and headed "Actively hiring" again by owner decision the
            same day — with the measurement stated in the heading itself and
            the paragraph below naming both the exclusion and what is not yet
            counted. It ranks the share of an employer's roles we WATCHED come
            down and stay down, so a board we cannot read to the end produces
            no closures, cannot rank at all, and must not be captioned as
            though it were not hiring; and no count of NEW postings is in it
            yet — that joins once the openings series holds enough days.
            `shownLeaders` is the list once the guard has answered: a board
            whose logged takedowns were all in feed-dark batches has no fills
            to rank and is not listed. The leaderboard's own RPC cannot make
            that cut — it excludes only batches the collector stamped, and
            nothing before the collector guard shipped is stamped — so ranking
            on it alone put "N filled" beside boards the company page says took
            nothing down. Note the RPC also requires 100+ open roles to appear
            here, so the proxy's threshold is at least 30 removals in one pass:
            a genuine hiring class is not what this drops. */}
        {shownLeaders.length > 0 && (
          <div className="mb-8">
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-3">
              <Briefcase className="w-4 h-4 text-primary" /> Actively hiring
              <span className="text-xs font-normal text-muted-foreground">— measured as roles taken down and not re-listed</span>
            </h2>
            {/* THE LEADERBOARD'S OWN DATE. These rows come off the hourly
                cache with the stamp of the run that computed THEM, which on a
                carried run is not the run that wrote the row and can sit
                hours behind the tiles above. So the line prints
                leaderboardComputedAt and nothing else: not the row's
                computed_at, not the tiles' statsComputedAt. A live read has
                no stamp and prints no line. When the refresh named the part
                stale the sentence says "carried" beside the date, because an
                older list served under a fresh-looking heading is the shape
                the stats tiles were caught in for four days in August. */}
            {leaderboardComputedAt && (
              <p className="text-[11px] text-muted-foreground mb-2">
                {`Ranking as of ${new Date(leaderboardComputedAt).toLocaleString(EN)}`}
                {leaderboardCarried
                  ? " — carried forward from that earlier run: the latest hourly recomputation of this ranking did not finish, so these rows date from that earlier run, not from the latest hourly refresh."
                  : " — recomputed hourly; the open-roles count on each row is from the same run."}
              </p>
            )}
            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              {shownLeaders.map((c, i) => (
                <Link
                  key={c.company_token}
                  to={companyHref(c.company_token)}
                  className={`flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40 transition-colors ${i > 0 ? "border-t border-border/60" : ""}`}
                >
                  <span className="text-xs text-muted-foreground w-5 shrink-0">{i + 1}</span>
                  <span className="flex-1 text-sm font-medium text-foreground truncate">{c.company}</span>
                  {(() => {
                    // THE FIGURE IS THE RATE, AND IT IS THE ONE THE LIST IS
                    // ORDERED BY. What was here: "{{n}} filled in {{d}}d
                    // tracked", from get_company_fill_curve's fills_90d — a
                    // count of closure EVENTS with no posting_id dedupe, which
                    // rendered "6406 filled in 11d tracked · 420 open now" for
                    // an employer that would have to fill 582 roles a day for
                    // it to be true. Ranking and rendering are one quantity
                    // now, and the count is dropped rather than corrected: a
                    // 90-day accumulation printed beside a single-instant open
                    // count invites a division that is not a rate of anything.
                    const m = leaderRate(c);
                    if (!m || m.days === null) return null;
                    const pct = Math.round(Math.max(0, Math.min(1, m.rate)) * 100);
                    return (
                      <span className="text-[11px] text-success font-semibold shrink-0">
                        up to {pct}% came down within {FILL_HORIZON_DAYS}d, in {m.days}d tracked
                      </span>
                    );
                  })()}
                  {/* "now" is the tiles' rule applied here: true off a
                      cache under three hours old, and dropped once the list
                      is older than that or carried, when the count is dated
                      by the line above instead. */}
                  <span className="text-[11px] text-muted-foreground shrink-0 w-24 text-right">
                    {leaderboardCarried || (leaderboardStaleHours !== null && leaderboardStaleHours >= 3)
                      ? `${c.open_roles} open then`
                      : `${c.open_roles} open now`}
                  </span>
                </Link>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground mt-2">
              Ranked by the share of each employer's own roles — dated by the employer — that came off the board
              within {FILL_HORIZON_DAYS} days and did not come back, with a role that returns counted as a
              re-listing rather than a fill and roles still up counted as unfinished rather than dropped. That is
              one question over one horizon for every row, which a count of takedowns divided by roles open today
              is not: that ratio is unbounded, has a different denominator for every company, and was putting a
              50-day row beside an 11-day one as though their counts were comparable. Boards where fewer than{" "}
              {Math.round(FILL_COVERAGE_QUALIFY * 100)}% of roles carry a company-stated date, or that we have
              watched for fewer than {FILL_RATE_MIN_TRACKING_DAYS} days, or whose sample is too thin to give a
              stable estimate, are not ranked on a fill claim at all. Each is re-read through the same feed-dark
              guard the field figures use, so a board that answered with a near-empty feed is not credited with
              taking its whole board down in one second. Every figure reads “up to”: our collector records only
              the first re-listing of a title per day and discards the rest, so re-listings we never saw are
              missing from the pool the share is computed over. It is a share, not a duration — nothing here
              claims how fast those roles moved. And the exclusion this list cannot show you: a board too
              big for us to read in one visit produces no observable closure at all until we complete a
              provable full pass over it, so the largest paginated employers on the board — several of them
              with thousands of open roles — are absent from this ranking by construction rather than by
              inactivity. The heading says “Actively hiring”, and here that means exactly one observed thing:
              roles we watched taken down and not re-listed. A takedown is not a hire — a filled role, a
              cancelled one and a withdrawn one look identical from here — and how many new roles an employer
              is posting is no part of this ranking: that is read per board on /jobs, beside each employer,
              as a rate with its own gates, and it stays there. The employers above are the ones whose
              takedowns we could see, not the ones hiring most.
            </p>
          </div>
        )}
        {/* THE SECTION'S UNAVAILABLE STATE, rendered instead of nothing. The
            cache carried no usable leaderboard and the live read failed, so
            there is no list; but a heading about who is hiring that simply
            does not appear is indistinguishable from a page that found
            nobody, and this page's subject is whether numbers can be
            trusted. Same heading, so the reader knows which section is
            missing; a sentence that says we could not read the list, which is
            not a finding about anyone. Not shown for a list the live read
            answered EMPTY -- that is an answer, and the section stays absent
            as it always has. */}
        {shownLeaders.length === 0 && leadersUnavailable && (
          <div className="mb-8">
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-3">
              <Briefcase className="w-4 h-4 text-primary" /> Actively hiring
              <span className="text-xs font-normal text-muted-foreground">— measured as roles taken down and not re-listed</span>
            </h2>
            <p className="text-sm text-muted-foreground">
              This ranking is unavailable at the moment: the hourly cache holds no copy of it and the live
              recomputation did not answer. That is a fact about our read, not about any employer — an
              unreadable list is not an empty one.
            </p>
          </div>
        )}

        {/* HOW FAST ROLES COME DOWN, BY FIELD — the fill curve, not a median.
            This slot used to hold "Fastest measured fills": a per-employer
            median over roles that had stood at least seven days, measured from
            the employer's stated date OR from our own first sighting where the
            employer stated none. Three defects in one list. The seven-day floor
            deleted the fast fills the ranking claimed to find. The coalesced
            origin meant a role that had been up for two months before we found
            it read as newborn. And roles that outlived our 30-day cap left the
            sample entirely instead of counting as unfinished, so the slowest
            employers looked fastest.
            What is published now is R(14) from the Aalen-Johansen cumulative
            incidence: of the roles a field posted, the share taken down for
            good by day 14, with re-listings held out as a competing event —
            so the figure is the fill arm alone, strictly smaller than the
            share that left the board — and with roles still up, and roles that
            passed the cap, counted as unfinished rather than dropped. Every row states its own interval,
            its own sample, and the share of that field's roles that carry a
            company-stated posting date. Rows the estimator cannot stand behind
            are not shown at all. */}
        {shownCurve.length > 0 && (
          <div className="mb-8">
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-3">
              <Briefcase className="w-4 h-4 text-primary" /> {t("ghostIndex.fillCurveTitle")}
            </h2>
            {/* THE CURVE'S OWN DATE. These rows come off the hourly cache with
                the stamp of the run that computed THEM, which on a carried run
                is not the run that wrote the row and can sit hours behind the
                tiles above. So the line prints fillCurveComputedAt and nothing
                else: not the row's computed_at, not the tiles' statsComputedAt,
                not the leaderboard's. When the refresh named the part stale
                the sentence says "carried" beside the date, because an older
                table served under a fresh-looking heading is the shape the
                stats tiles were caught in for four days in August. */}
            {fillCurveComputedAt && (
              <p className="text-[11px] text-muted-foreground mb-2">
                {`Field figures as of ${new Date(fillCurveComputedAt).toLocaleString(EN)}`}
                {fillCurveCarried
                  ? " — carried forward from that earlier run: the latest hourly recomputation of these figures did not finish, so every row here dates from that earlier run, not from the latest hourly refresh."
                  : " — recomputed hourly from our own lifecycle log; every row here is from the same run."}
              </p>
            )}
            {/* WHICH LISTED FIELDS HAVE NO DAY-30 LINE, AND WHY EACH HAS NONE,
                said once, and only when the RPC carried the gate that decides
                it. This used to be one sentence giving one reason for every
                withheld field — "too few of their dated roles reached the
                cap" — which was a guess about most of them and, since the
                positive control landed, wrong about all of them: what is
                missing today is not roles but observed events. A refusal
                printed under the wrong reason is a second false statement
                beside the one it replaced, so each group now carries the term
                that actually refused it. */}
            {day30Withheld.length > 0 && (
              <div className="text-[11px] text-muted-foreground mb-2">
                <p>
                  {t("ghostIndex.stillUp30WithheldLead",
                    "{{n}} of the {{total}} fields listed here have no reading of the share still advertised at our 30-day cap. Each is withheld for a stated reason — an absence in our own record, never a finding about the field.",
                    { n: day30WithheldCount, total: shownCurve.length })}
                </p>
                <ul className="mt-1 space-y-0.5">
                  {day30Withheld.map((g) => (
                    <li key={g.reason}>
                      {t("ghostIndex.stillUp30WithheldGroup", "{{fields}} — {{reason}}.", {
                        fields: g.fields.join(", "),
                        reason: t(DAY30_REASON_KEY[g.reason], DAY30_REASON_EN[g.reason], {
                          minEvents: MIN_EVENTS_30, minFills: MIN_FILLS_30, minN: MIN_N_AT_RISK_30,
                          maxHw: Math.round(MAX_HALF_WIDTH_30 * 100),
                          maxRel: Math.round(MAX_REL_HALF_WIDTH_30 * 100),
                        }),
                      })}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              {[...day30Rows]
                .sort((x, y) => y.r.fill_rate_14 - x.r.fill_rate_14)
                .map(({ r, d }, i) => (
                  <div key={r.category} className={i > 0 ? "border-t border-border/60" : ""}>
                  <div className="flex items-center gap-3 px-4 py-2.5">
                    <span className="text-xs text-muted-foreground w-5 shrink-0">{i + 1}</span>
                    <span className="flex-1 text-sm font-medium text-foreground truncate">{r.category.replace(/_/g, " ")}</span>
                    {/* R(14), NOT 1 − S(14). This prints the cumulative
                        incidence of a FILL, with same-title re-listings held
                        out as a competing event — so it is strictly smaller
                        than the share of roles that left the board, by exactly
                        the relist rate. "down by day 14" named the composite
                        and published the component: a field with R(14) = 0.30
                        and X(14) = 0.25 had 55% of its roles off the board and
                        this said 30%. The share that left is 1 − still_open_14
                        and is stated in the caption; the number here is the
                        share taken down for good, which is not a hire (the
                        method text says so), and the row says it in the
                        reader's own locale. */}
                    <span className="text-[11px] text-success font-semibold shrink-0">
                      {t("ghostIndex.fillRowTakenDown", "{{pct}}% taken down and not re-listed by day {{days}}", {
                        pct: Math.round(r.fill_rate_14 * 100), days: FILL_HORIZON_DAYS,
                      })}
                    </span>
                    {/* The competing event, rendered rather than fetched and
                        dropped. It is a FLOOR: the collector logs at most one
                        superseded closure per title per employer per day, so
                        the true recycling share is at least this. Without it
                        on screen the reader has no way to see that the fill
                        figure beside it is the smaller half of what left. */}
                    <span className="text-[11px] text-muted-foreground shrink-0 w-16 text-right hidden sm:inline">
                      {t("ghostIndex.fillRowRelisted", "≥{{pct}}% re-listed", { pct: Math.round(r.relist_rate_14 * 100) })}
                    </span>
                    <span className="text-[11px] text-muted-foreground shrink-0 w-32 text-right">
                      {t("ghostIndex.fillRowInterval", "{{lo}}–{{hi}}% · {{n}} tracked", {
                        lo: Math.round(r.fill_rate_14_lo * 100), hi: Math.round(r.fill_rate_14_hi * 100), n: r.n_at_risk_14.toLocaleString(EN),
                      })}
                    </span>
                  </div>
                  {/* STILL ADVERTISED AT DAY 30 — S(30) with its interval,
                      R(30) as a ceiling and X(30) as a floor, drawn only when the row's
                      own sufficiency finding is true, which is the one thing
                      day30Reading checks. The cohort's edges are the row's:
                      the floor is the date our exit log began holding what
                      the estimator needs, and it retires itself as the window
                      moves, so a typed date here would go stale by itself.
                      ISO dates are printed as the RPC states them — parsing a
                      date-only string lands at UTC midnight and shifts a day
                      in every western timezone. */}
                  {d && (
                    <p className="px-4 pb-2.5 pl-12 text-[11px] text-muted-foreground -mt-1">
                      {/* A NEW KEY, NOT AN EDIT TO THE OLD ONE. The basis
                          clause is what changed, and a locale VALUE beats an
                          inline default — editing stillUp30Row in place would
                          leave eight languages stating a basis that is no
                          longer the basis. It is not "boards we read to the
                          end" any more: it is boards we read to the end WHOSE
                          OWN COHORT PRODUCED EVENTS, which is a narrower pool,
                          and the narrowing is precisely what moves a field off
                          a contaminated figure. So the sentence names both
                          terms and prints how much of the field's dated cohort
                          survived them — and, when the row says so, how much of
                          THAT one board holds, because a share computed almost
                          entirely on one employer is that employer's answer
                          wearing a field's name. */}
                      {/* ADMISSION BY EVIDENCE FROM BEFORE THE COHORT
                          (20261012122000): the pool is the boards read to the
                          end that showed takedowns in the 90 days before the
                          cohort, no longer the boards whose own cohort
                          produced events, so the basis clause is a new key
                          (stillUp30Row3) and the pool's size is printed. */}
                      {t("ghostIndex.stillUp30Row3",
                        "{{pct}}% of dated {{field}} roles posted {{cohortFrom}} to {{cohortTo}} were still advertised when they reached our 30-day cap (n={{n}}, ±{{hw}} points); at most {{r}}% had been taken down for good and at least {{x}}% re-listed. Counted only on boards we read to the end that showed us takedowns in the 90 days before this cohort began.",
                        { pct: d.pct, field: r.category.replace(/_/g, " "), cohortFrom: d.cohortFrom, cohortTo: d.cohortTo, n: d.n.toLocaleString(EN), hw: d.hw, r: d.r, x: d.x })}
                      {typeof d.boards === "number" && (
                        <>
                          {" "}
                          {t("ghostIndex.stillUp30Boards",
                            "Pooled over {{n}} employers whose boards we read in full.",
                            { n: d.boards!.toLocaleString(EN) })}
                        </>
                      )}
                      {d.gateShare !== null && (
                        <>
                          {" "}
                          {t("ghostIndex.stillUp30Pool",
                            "That is {{gateShare}}% of the dated roles of this field that reached the cap at all.",
                            { gateShare: d.gateShare })}
                        </>
                      )}
                      {d.topBoardShare !== null && (
                        <>
                          {" "}
                          {t("ghostIndex.stillUp30TopBoard",
                            "{{topBoardShare}}% of what it was counted on is one company's board.",
                            { topBoardShare: d.topBoardShare })}
                        </>
                      )}
                    </p>
                  )}
                  </div>
                ))}
            </div>
            <p className="text-[11px] text-muted-foreground mt-2">
              Share of a field's roles <strong>taken down for good</strong> — down and not re-listed — within{" "}
              {FILL_HORIZON_DAYS} days of the date the company itself published, never our discovery date. A role that
              comes down and goes straight back up under the same title is counted as a re-listing, in the column
              beside it, and never as a fill; the two together are the share that left the board at all, and the fill
              figure alone is always the smaller of the two. Roles still up, and roles that passed our 30-day cap, are
              counted as unfinished rather than left out; leaving them out is what made the old figure come out the
              same in every field. The range beside each figure is a 95% interval from Greenwood's formula carried
              across by the observed fill share — an approximation, exact only where that share holds steady over the
              window. Fields whose record is too thin to stand behind, where fewer than{" "}
              {Math.round(FILL_COVERAGE_QUALIFY * 100)}% of roles carry a company-stated date, or where we have watched
              the field for fewer than {FILL_RATE_MIN_TRACKING_DAYS} days — too short a window to answer a{" "}
              {FILL_HORIZON_DAYS}-day question — are not listed.{" "}
              {/* BOTH CAPTIONS COUNT THE LISTED ROWS AND NOTHING ELSE. They
                  used to filter `fillCurve` on `sufficient` alone while the
                  table filtered on sufficiency AND coverage, so this sentence
                  could report "in 3 of these fields…" about three fields the
                  sentence above had just said were not listed. */}
              {/* WHAT median_censored MEASURES, said as measured. It is true
                  when R(30) — the share taken down for good by day 30 — is
                  below one half, so the median time to a fill is not reached
                  inside our record. It is NOT the share still advertised at
                  the cap: a field can have R(30) = 0.45 with 30% re-listed and
                  only 25% still up. That share is the day-30 line on each row
                  above, and it has its own name. */}
              {shownCurve.some((r) => r.median_censored) && (
                <>
                  In{" "}
                  <strong>{shownCurve.filter((r) => r.median_censored).length}</strong>{" "}
                  of the fields listed here fewer than half the roles we tracked had been taken down for good by day 30,
                  so there is no typical time to a fill to give for them — only "more than 30 days", which is where our
                  own record ends.{" "}
                </>
              )}
              {shownCurve.some((r) => r.dated_coverage < FILL_COVERAGE_PLAIN) && (
                <>
                  Some fields listed here state a posting date on well under all of their roles; the figure speaks only
                  for the share that do.{" "}
                </>
              )}
              Measured from our own lifecycle log over the last {shownCurve[0]?.window_days ?? 90} days — never an estimate.
            </p>
          </div>
        )}

        {/* THE SECTION'S TWO EMPTY STATES, said as what they are. The table
            above renders only from a cached, stamped copy of the curve. When
            the row carries no such part the heading stays and the sentence
            says the refresh has not published one yet; when the row itself
            could not be read the sentence says that instead. Neither is a
            finding about any field and neither is an error: this page argues
            that job numbers must say what they rest on, and a section that
            vanished on a timeout said nothing at all. */}
        {(fillCurveStatus === "absent" || fillCurveStatus === "unreadable") && (
          <div className="mb-8">
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-3">
              <Briefcase className="w-4 h-4 text-primary" /> {t("ghostIndex.fillCurveTitle")}
            </h2>
            <p className="text-sm text-muted-foreground">
              {fillCurveStatus === "absent"
                ? "These figures have not been computed yet: the hourly refresh that builds them from our lifecycle log has not published a copy since this reading was added. That is an absence in our own record, not a finding about any field."
                : "These figures could not be read just now: the hourly cache that carries them did not answer. That is a fact about our read, not about any field — an unreadable table is not an empty one."}
            </p>
          </div>
        )}

        {/* Roles at employers with a recent layoff filing: the day-30 chain
            partitioned on a qualifying filing, rendered in its unavailable
            state with its reason until both arms clear the gate. Its own
            component, its own reader, no ratio. */}
        <LayoffPartitionSection />

        {/* THE METHOD, TOGETHER AND LAST (indexes round 2): "How we measure"
            sat between the self-audit and the takedown record, a closed panel
            in the middle of the findings. It is now here with the method box,
            under one target the first screen links to. */}
        <section id="how-we-measure" tabIndex={-1} className="scroll-mt-24 focus:outline-none">
          <HowWeMeasure
            id={HOW_WE_MEASURE_DETAILS_ID}
            items={[
              { term: "Open roles", method: `A live count of postings currently served from companies' official hiring systems (${servingSourceSummary()}) — each ${t("boardSource.notCopied")}. Postings a feed stops serving are removed after a confirmation pass.` },
              { term: "30-day freshness cap", method: "Postings whose company-stated date is older than 30 days are dropped at ingestion AND filtered at read time — the board cannot serve a stale posting even mid-sweep. Undated postings can't be judged old, so they're kept and simply show no age. Past the cap a posting is deleted, not watched, so nothing on this page says how long postings stay up beyond it. What can be measured is how many reach it: for each field, the share of dated roles from a stated posting window that were still advertised when they reached day 30, with its interval, and beside it the share taken down for good (a ceiling: a takedown we have not yet seen re-listed counts there) and the share re-listed (a floor). The three sum to one before each is rounded to the nearest point, so the printed figures can add to one more or less than a hundred. The pool that line is computed over is narrower than the table above it, in two steps, and the line says how much of the field survived both. First, it is counted only on boards we read to the end — on a board we can only read part of, a takedown is invisible and every posting would seem to reach the cap. Second: of those boards, only the ones that logged at least five takedowns, in any field, in the 90 days before the cohort began. The rule reads evidence from before the cohort and never the cohort's own events: a board that can show us nothing would yield a share of one by construction rather than by measurement, and admitting a board because its own roles came down during the cohort selected on the outcome (on 753 sampled full-read boards the boards that rule left out read 0.892 still up at day 30 against 0.435 for those it kept). A board first watched too recently to have that history waits until it has it, and the line says how many company job boards it is pooled over. What it cannot fix is weighting: the share is an average over the roles that remain, so one very large board with only a handful of events of its own still pulls it, and where the row tells us so we print how much of the figure sits on a single company's board. Fields with no line are named above the table, each with the term that withheld it, and never with a zero. A role still advertised at day 30 is a fact about that posting, not proof of anything about the employer: a role can be genuinely open for longer than a month." },
              { term: "Median posting age", method: "Computed only from postings whose company states its own post date (the coverage share is shown next to the number). Undated postings are excluded from age stats, never estimated. We never use our own discovery time as a posting age." },
              { term: t("ghostIndex.fillTerm"), method: t("ghostIndex.fillMethod") },
              { term: "Confirmed-live accuracy", method: `${accuracyMethodLead(auditCadence(audit?.at))} Draws are spread evenly across hiring systems rather than taken at random from the corpus, so a small vendor is checked as hard as a large one — which also means the blended figure weights systems equally, not by how many postings each contributes. Per-vendor results are published unedited alongside it, including runs that fail or miss a system. The percentage is a share of the probes that DECIDED, and the count it was computed on is printed beside it: a probe we could not reach, and a probe on a feed larger than one read of ours, both leave the denominator instead of being scored either way. That exclusion is not a rounding detail — around a tenth of our boards page short of the vendor's own advertised total, and on those a posting's absence from our read is evidence about our page cap, not about the employer. Saying 'we could not decide' is the only honest answer there, and it is why this figure is published with its own basis attached.` },
              { term: "Re-verification freshness", method: "Every board carries a verification stamp from the refresh loop; the median and 95th-percentile ages shown are computed from those stamps at page load — a measurement, not a promise." },
            ]}
          />
        {/* Methodology */}
        <div className="rounded-2xl border border-border bg-muted/30 p-5">
          <h2 className="text-sm font-semibold mb-2 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-success" /> How we measure it
          </h2>
          <ul className="text-[13px] text-muted-foreground space-y-1.5">
            <li>· {t("boardSource.sentence")}</li>
            <li>· Any role whose <em>stated</em> posting date passes 30 days is automatically dropped, so dated ghost/pipeline postings other boards leave up for months never appear. Postings whose company publishes no date cannot be judged old — those we keep, and they show no age rather than a guessed one.</li>
            <li>· {t("ghostIndex.methodRemoval")}</li>
            <li>· {t("ghostIndex.methodRecheck", { hours: VERIFY_ON_VIEW_AFTER_HOURS })}</li>
          </ul>
          {/* Date-provenance table: which hiring systems state their own post
              dates, measured live from the corpus. Undated postings never show
              an age here — and the "posted today / this week" filters cover
              only the date-stating share below. Saying so IS the feature. */}
          {dateCov.length > 0 && (
            <div className="mt-4">
              <p className="text-[13px] font-semibold text-foreground mb-1.5">Which postings carry a real posted date?</p>
              <p className="text-[11px] text-muted-foreground mb-2">
                Only dates companies state themselves count — we never invent one from when we first saw a posting.
                Postings without a stated date show no age anywhere on the board, and date filters simply don't include them.
              </p>
              <div className="overflow-x-auto">
                <table className="text-[12px] text-muted-foreground w-full max-w-md">
                  <thead>
                    <tr className="text-left border-b border-border/60">
                      <th className="py-1 pr-4 font-medium">Hiring system</th>
                      <th className="py-1 pr-4 font-medium text-right">Open postings</th>
                      <th className="py-1 font-medium text-right">State a post date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dateCov.map((r) => (
                      <tr key={r.source} className="border-b border-border/30 last:border-0">
                        {/* The system's own name, never its raw key through CSS
                            capitalize ("Smartrecruiters", "Ukg"), and the federal
                            feed by description (indexes round 1). */}
                        <td className="py-1 pr-4 text-foreground">{publicSourceLabel(r.source) ?? r.source}</td>
                        <td className="py-1 pr-4 text-right">{fmt(r.total)}</td>
                        <td className="py-1 text-right">{Math.round(r.datedPct)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-4">
            <Link to="/jobs" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
              Browse the live board →
            </Link>
            <Link to="/entry-level-index" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
              The Entry-Level Index
            </Link>
            <Link to="/hiring-trends" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
              Weekly hiring trends
            </Link>
          </div>
        </div>
        </section>
        {/* The dated listing-age study (get found round 23): a stored reading, no takedown figure. */}
        <ListingAgeStudy />
      </main>
      <Footer />
    </div>
  );
}
