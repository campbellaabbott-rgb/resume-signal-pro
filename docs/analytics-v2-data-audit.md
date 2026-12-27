# Analytics v2: every number checked

Branch `feat/1227-analytics-andata`, stacked on v1 (`feat/1227-user-analytics`, PR #183).
SQL: `supabase/migrations/20261228100000_analytics_v2_every_number_checked.sql` (v1's file is never edited).
Functions: `analytics-dashboard.2026-12-28.1`, `track-event.2026-12-28.1`.

## How the numbers are checked

- `src/test/analytics-v2-data/oracle.ts` recomputes every reader from the raw rows in plain JS,
  from the definitions below, plus a model of the writer (dedupe by id, Accept moves a tab's rows,
  a sign-in back-fills the browser's rows).
- `src/test/analytics-v2-data/generate.ts` makes seeded random activity: browsers, members (one on
  two devices, sign-in mid-session, sign-out later), robots, cookieless EU tabs that Accept or never
  do, sessions either side of midnight in New York, Berlin and UTC across the 2026-03-08 clock
  change, events at the same millisecond, zero-result searches, later pages of one search, resent
  batches and a shuffled arrival order.
- `every-reader-equals-the-oracle-on-random-activity.test.ts`: the first half of the batches arrive
  under v1 alone with v1's rollup run, then v2 is applied twice, then the rest arrive. In three phases
  (days the rollup has not caught up with; every day rolled up; late rows, resends and a back-fill
  onto rolled-up days) every reader equals the oracle exactly, under every filter (source, country,
  device, signed_in, humans_only, tz, all_searches) and over ranges that do and do not start at
  midnight, and the rollup equals a recount of the raw rows. CI runs one seed over a sample of
  range × filter pairs (~30 s); `ANALYTICS_DEEP=1` runs three seeds over all 24 pairs.
- `each-v1-number-that-was-wrong-is-right-in-v2.test.ts`: one case per finding, asserting v1's
  answer is the wrong one and v2's the right one.

## Findings register

| id | view | what was wrong in v1 | fix | proving test |
|---|---|---|---|---|
| A-01 | overview.rollup / analytics_daily_series | The rollup counted UTC days while overview.daily counts the owner's (New York) days: every evening after 7-8pm ET landed on the next day in the trend. | analytics_daily (and analytics_daily_actors) are keyed by the owner's day; every held day rebuilt once at apply. | each-v1… A-01; oracle test daily_series |
| A-02 | analytics_daily_series.visitors/members | Summed the per-segment distinct counts, so a browser that changed source, device, country or signed-in state in a day counted once per segment. | analytics_daily_actors: one row per day × browser × member × segment; distinct counts over it. | A-02; oracle daily_series/series |
| A-03 | analytics_daily_series.searches | Counted every board_search (board loads with nothing chosen, lists other pages fill), unlike overview.searches. | `searches` column in the rollup with the overview's rule; all_searches switches to every board_search. | A-03 |
| A-04 | analytics_daily_series | The hourly job rebuilt only today and yesterday (UTC); a late event (the offline queue keeps 7 days), a sign-in back-fill or an Accept that moved rows on an older day left that day wrong forever, and the last hour was always missing. | analytics_rollup_days keeps a change counter per day that the writer bumps; a day is read from the rollup only when its counter equals the one the rollup saw, else from raw rows; the hourly job rebuilds up to 60 changed days. | A-04; oracle "late" phase |
| A-05 | overview.returning_visitors (analytics_visitors.first_seen) | After Accept, the stored browser kept the Accept's time as first seen, though it took the tab's earlier rows; it was "new" in a range that started between them. Its count and last seen were also short. | The writer carries first/last seen and count to the stored browser; the apply recomputes them for every browser from its rows. | A-05; oracle "table holds…" |
| A-06 | paths, frustration, health, actors, searches, agents, existing, insights | Lists were ordered by count only, so ties at the LIMIT and the order of rows at the same instant depended on the plan. | Ties broken by key, rows ordered by (at, seq, event_id). | oracle test (set comparison + ordering) |
| A-07 | searches.board.trend | Grouped by UTC day. | Grouped in the filter's zone. | A-07 |
| A-08 | agents, existing.board_rollup | A range ending at midnight UTC also read the next day of the daily tables. | Read days from the range's first instant to its last (end − 1 µs). | A-08 |
| A-09 | insights.conversion.by_source / by_country, actors.source_class/country/device | A person was counted under max(source_class), the alphabetically last source they had in the range (and max(country)…). | by_source/by_country: the person's first event in the range (first touch). actors: source from the first event, country/device/visitor from the latest. | A-09; oracle insights/actors |
| A-10 | paths.exits / moves | A page view with no route mid-visit was counted as an exit (and the move into it dropped). | Exit = last page view of the session; moves include null routes. | A-06/A-10 |
| A-11 | raw ("Load older") | Strict `before` time cursor skipped rows sharing the last row's time. | New `raw_page` view: keyset cursor on (at, event_id). `raw` itself is unchanged. | A-11; oracle raw_page |
| A-12 | existing.sign_ups.daily | UTC days. | Owner's days (`tz` field added). mcp_calls_daily, api_usage and job_board_search_rollup are stored as UTC days by their writers and stay UTC. | A-12 |
| A-13 | handler: overview.rollup | The dashboard asked daily_series for `range.to.slice(0,10)` (a UTC date): after 7pm ET it asked for tomorrow, and a range ending at midnight asked for one day too many. | daysOf(): the filter zone's days from the first to the last instant. | the-dashboard-answers… A-13 |
| C-01 | track-event validate: target_id | The six-digit mask turned numeric posting ids into "[number]" and cut uuids apart, so top target_id, lookup by job id and journeys could not name a job. | target_id of kind job/company/search kept as sent when it is id-shaped (no space, no @); other kinds masked as before. | every-field… board search |
| C-02 | client core.ts | An event larger than a batch was sent alone, refused 413, and dropped. | Events over 8,000 chars are queued with props `{truncated: true}`. | every-field… C-02 |
| C-03 | client core.ts | The bounded queue (500) pushed out events while offline with no trace. | Counted; reported as `track_queue_dropped {dropped}` once a send gets through; freshness.client_dropped_24h. | every-field… C-03 |
| C-04 | track-event validate: props | The mask cut most uuids in props apart, including Accept's `from_visitor`, so the writer's join matched nothing and the tab's rows never joined the stored browser. | A props string that is exactly a uuid is kept (lowercased). | every-field… C-04 |

Checked and found right in v1 (oracle-equal on random data): overview totals and daily, top (every
dim), funnel, retention, frustration, health, searches.site, time to value, lifecycle, raw, the
writer's dedupe and stitch.

Not changed, by decision:

- `all.previous` stays the window of the same length ending at the range's start, cut at the same
  time of day (not midnight-aligned). The owner-day comparison is `series.previous_days` /
  `series.previous_totals` / `series.change`.
- Filters apply to every reader over analytics_events. They do not apply to the readers over other
  tables (searches.board, agents, existing, insights.demand, lifecycle, quality, live, freshness).

## Contract for the UI

Every request: `POST analytics-dashboard`, header `x-admin-key`, body
`{view, from?, to?, filter?, args?}`; `from`/`to` ISO instants (default the last 7 days, at most
400 days apart); `filter` `{source?, country?, device?, signed_in?: "yes"|"no", humans_only?: bool
(default true), tz?: zone (default America/New_York), all_searches?: bool}`. Answer
`{view, range, data, build}`; 400 on a bad argument; 502 when the reader fails (a v2 view called
before the v2 migration is applied answers 502 with the missing function's name; in `all` it
appears under `errors[<key>]`).

Days below are calendar days in the filter's zone. "In scope" means the event is in [from, to) and
matches the filter. Order inside a list is as stated.

**series** — args none. Every day the range touches, zeros included, and the same number of days
just before.
```
{ tz, from_day, to_day, previous_from_day, previous_to_day,
  days: [{day, events, visitors, members, actors, page_views, searches, clicks, applies, fits, saves, errors, sign_ups}],   // by day
  previous_days: [same],
  totals: {events, visitors, …}, previous_totals: {…},      // distinct counts over the whole period, not sums of days
  change: {events: 0.25 | null, …} }                         // (cur−prev)/prev, 4 places; null when prev = 0
```

**cohorts** — args `{weeks?: 1-26 (8)}`. Cohort = first event ever (unfiltered, all time) in the
range, and an in-scope event in the range; weeks start Monday.
```
{ tz, weeks, cohorts: [{cohort: "YYYY-MM-DD", size, retention: [{week: 0..weeks, active, complete: bool}]}] }
```

**zero_searches** — args `{limit?}`. A searcher-run search on its first page with results 0. Next =
the first non-passive event after it in the same session, not a later page of the same search.
```
{ searches, zero, zero_share | null, actors,
  outcomes: [{outcome: "searched_again"|"opened_a_job"|"changed_the_search"|"went_to_another_page"|"other"|"ended", n}],
  next_events: [{name | "(none)", n}],
  terms: [{q, location, n, actors, searched_again, opened_a_job, ended}],      // n desc
  refinements: [{q, next_q, n, next_zero}] }
```

**pages** — args `{limit?}`. Sessions with a page view in scope; entry = first page view, exit =
last; bounce = one page view and nothing done but passive events.
```
{ sessions, bounces, bounce_rate | null,
  entries: [{route, sessions, bounces, bounce_rate}],
  exits: [{route, sessions, views, exit_rate}],
  pages: [{route, views, sessions, entries, exits}] }
```

**session_lengths** — args none. Seconds from a session's first to last in-scope event.
```
{ sessions, median_s, p90_s, mean_s, events_per_session_median,
  buckets: [{bucket: "under 1s"|"1-10s"|"10-30s"|"30-60s"|"1-3m"|"3-10m"|"10-30m"|"30m+", lo_s, hi_s | null, sessions}],
  pages_per_session: [{pages: 0..10 (10 = 10+), sessions}] }
```

**sessions** — args `{limit?: 1-1000 (100)}`. One row per visit with an in-scope event.
```
{ sessions, with_page_view, bounces, bounce_rate | null,        // rate over sessions with a page view
  by_source: [{key, sessions, bounces, median_s}], by_device: [same],
  distribution: <session_lengths answer>,
  list: [{session_id, actor, visitor_id, user_id, started_at, ended_at, duration_s, events, pages,
          entry | null, exit | null, bounced, source_class, device, country}] }     // started_at desc
```
(source, device, country: the session's first event.)

**conversion** — args `{dim?: source_class|country|device|landing|utm_source|utm_medium|utm_campaign|referrer|browser|os|language (source_class), limit?}`.
Each person under the value of their first in-scope event in the range.
```
{ dim, rows: [{key | "(none)", actors, searched, opened, fitted, saved, applied, signed_up, apply_rate, sign_up_rate}] }   // actors desc
```

**journeys** — args `{kind?: "sign_up"|"checkout" (sign_up), limit?}`. sign_up: each person's first
in-scope sign_up in the range; checkout: each browser's first checkout_starts row in the range.
"Before" = every event of that person strictly earlier, unfiltered.
```
{ kind, converters, median_minutes | null, median_sessions | null,
  by_source: [{key, n}], by_landing: [{key, n}], common_steps: [{name, actors}],
  journeys: [{actor, user_id, visitor_id, at, first_at, minutes_to, events_before, sessions_before, searches_before,
              first_source, first_route, first_referrer, last_steps: [{name, route, at}]}] }   // at desc; last 12 non-passive steps, oldest first
```

**freshness** — args none; no range or filter.
```
{ as_of, last_event_at, last_received_at, receive_lag_s,
  rollup: {last_rolled_at, lag_s, stale_days, oldest_stale_day, days},
  ingest_24h: {batches, events, recorded, duplicate, limited},
  ingest_hours: [{hour, batches, events, recorded, duplicate, limited}],    // last 48 hours, hourly tally kept by the writer since v2
  client_retries_24h, client_dropped_24h,
  status: "ok"|"silent"|"rollup_behind"|"empty" }
```
Not counted: batches track-event refused before the database (400/413/429 from the minute limiter,
500 when the writer failed) — those are in the function's logs only.

**raw_page** — args `{name?, before_at?, before_id?, limit?}`. Newest first; pass the previous answer's
`next` back as `before_at`/`before_id`; `next` is null on an empty page.
```
{ events: [<row as raw>], next: {before_at, before_id} | null }
```

**all** adds keys `series, sessions, pages, zero_searches, cohorts, conversion, freshness` beside
every v1 key.

**Changed values, same shapes:** overview.rollup (days now the filter zone's, exact),
insights.conversion (first touch), actors.source_class/country/device/visitor_id,
paths.exits/moves, searches.board.trend days, searches.site gains `search_events`,
existing.sign_ups gains `tz` and owner-day `daily`, rollup_check gains `rollup_actors`, `clean`,
`rolled_at`, `tz` (its `day` is now an owner's day).

## Open / not verified

- Not run against production data (production is read-only to this work and no rows were read).
  Speed is argued from the plans' shape (BRIN on at and received_at, the per-day lateral scans, the
  rollup) and was not measured at a million rows.
- The writer now bumps one analytics_rollup_days row and one analytics_ingest_hours row per batch;
  concurrent batches for the same day serialise on those rows for the length of one ingest.
- `SET statement_timeout` as a function attribute bounds the statements inside the reader, not the
  caller's statement that started it.
- A browser shared by two members: analytics_visitors keeps the latest member; per-event user_id
  is right, and every v2 reader reads events.
