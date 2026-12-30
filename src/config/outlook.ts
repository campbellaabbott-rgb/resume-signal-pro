// THE COMPANY OUTLOOK'S NUMBERS AND OPEN OWNER DECISIONS, SPELLED ONCE.
//
// The Outlook (owner direction 2026-12-30) gives a job seeker dated, sourced
// facts about a posting's employer: each with its date, its source, a plain
// direction and the count it rests on. Never a grade, score or rating of our
// own; negatives always shown when held.
//
// The reader is public.employer_outlook(p_token, p_layoff_days,
// p_fall_is_caution) in
//   supabase/migrations/20261230120000_an_outlook_is_dated_facts_and_never_a_grade.sql
// Its constants and parameter defaults mirror this file; a test reads both and
// fails on drift. The round-4 hook passes OUTLOOK_LAYOFF_DAYS and
// OUTLOOK_FALL_IS_CAUTION as the reader's arguments, so an owner answer to O1 or
// O2 flips here without a migration.
//
// Kept a pure module: no React, no supabase.

/** O1 (open; round-2 recommendation): the Outlook lists layoff filings dated
 *  within this many days. The board chip keeps its own 90 (src/config/layoffs.ts).
 *  The reader clamps any value to 1..OUTLOOK_LAYOFF_DAYS_MAX. */
export const OUTLOOK_LAYOFF_DAYS = 365;

/** The prune keeps filings 365 days, so the reader never looks further back. */
export const OUTLOOK_LAYOFF_DAYS_MAX = 365;

/** O2 (open; recommended yes): a fall in open roles that clears the rise's own
 *  bars, mirrored, is a caution. false returns it as context, uncounted. */
export const OUTLOOK_FALL_IS_CAUTION = true;

/** O3 (open; recommended keep out): automated agents, search renderers
 *  included, are sent no Outlook read. Read by the round-4 hook. */
export const OUTLOOK_READ_FOR_AUTOMATED_AGENTS = false;

/** The summary counts growth and caution facts dated within this many days. */
export const OUTLOOK_SUMMARY_DAYS = 365;

/** At most this many layoff filings are returned; the total is always returned and counted. */
export const OUTLOOK_LAYOFF_ROWS_MAX = 50;

/** A fall is the rise's bars mirrored (get_company_growth: net >= 4 AND rate >= 0.25). */
export const OUTLOOK_FALL_MIN_NET = 4;
export const OUTLOOK_FALL_MIN_RATE = 0.25;

/** Pay stated k of n prints only on n >= this many served roles. */
export const OUTLOOK_PAY_MIN_ROLES = 5;

/** The cached takedown-record row is read only while it is this fresh. */
export const OUTLOOK_RECORD_FRESH_HOURS = 6;

/** Past these, the layoff count is not complete and the summary says so. */
export const OUTLOOK_SEC_CADENCE_HOURS = 6;
export const OUTLOOK_WARN_CADENCE_DAYS = 3;
