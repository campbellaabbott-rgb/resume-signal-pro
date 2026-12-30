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


## Round 2: the capture census and sent against stored (2026-12-29)

Branch: `feat/1227-analytics-andata` is now the programme's one branch: origin/main merged, then
`feat/1227-analytics-anui` (UI v2) merged in (no conflicts), and the UI wired to round 1's v2 views.
SQL stays in `20261228100000_analytics_v2_every_number_checked.sql` (still unapplied).
Functions: `analytics-dashboard.2026-12-29.1`, `track-event.2026-12-29.1`.

### The census

`src/test/analytics-v2-data/census.ts` parses every `.tsx` under `src/` (TypeScript's parser) and
finds, for every element that reacts to a person, whether autocapture's document listeners can see
and name it. `the-capture-census-finds-no-silent-element.test.ts` fails on any finding not in the
written ALLOWLIST, proves each rule on the shape it names, and holds the census's role and
search-name lists equal to autocapture's. `census.json` (in `src/pages/admin/analytics/`) is what the
dashboard shows; refresh with `UPDATE_CENSUS=1`; the test compares its judged parts (silent count,
kinds, allowlist, the files whose typed values are recorded), not the element count, which moves
with every edit.

Kinds: **unrecorded** (a pointer handler on an element INTERACTIVE does not match), **nameless**
(icon-only button/link, no label: records as `button:`), **search_value** (a box that feeds a search
with no mark, so its words are not recorded), **private_value** (a box marked as a search box whose
value is a person's own record), **unknown** (a third-party component's handler).

First run (372 files, 1,532 interactive elements): 27 findings.

| id | kind | where | fix |
|---|---|---|---|
| K-01 | unrecorded | IndustryConfidenceIndicator (expand), JobSelector (job card), SampleReportPreview (expand), SmartProductRecommendations (Card), JobsCommandPalette ×2 (backdrop dialogs) | `data-track` with a stable name |
| K-02 | unrecorded | Account.tsx `<main onClick={onLinkClick}>` | allowlisted: a delegate; each link records itself |
| K-03 | nameless | ProductSelectionModal ×2 (info buttons), ScanPackPurchase ×2 (+/− icon buttons), three tooltip help icons (EnhancedAnalysisDisplay, FreeKeywordResults, MetricCardsGrid) | `data-track` (help icons also `data-track-hover`) |
| K-04 | nameless | Affiliates SelectTrigger | false positive (SelectValue is text); the census learnt it |
| K-05 | search_value | Jobs.tsx (plain-language box, location ×2), JobsCommandPalette, MorningQueuePanel (roles, places), JobAlertsPage (place), JobWidgetPage (role words, place) | `data-track-value` |
| K-06 | search_value | ResumeBuilder contact location, ExperienceEditor location | allowlisted: résumé content, never recorded (see C-05) |
| C-05 | privacy | autocapture `isSearchField` | see below |
| C-06 | naming | autocapture `elementName` read the nearest ancestor's `data-track`, so a tracked card renamed every button inside it | only the control's own `data-track` |

After: 0 silent, 14 findings allowed by 12 written exceptions (the owner's pages, the ui primitives
themselves, the delegate, the résumé fields), 16 boxes in 9 files record their typed value.

**C-05 (legal line).** `isSearchField` matched any field whose name, id, label or placeholder
*contained* a search word. The résumé builder's `builder-contact-location` and every experience
row's `…-company` and `…-location` ids contained one, so a person's home town and employers were
recorded as they typed them, against the owner's rule (no typed values but search and filter
boxes). And the board's boxes, recognised only by a translated label, stopped recording their words
in every language but English. Now a box is a search box only by an explicit mark:
`data-track-value`, `type=search`, `role=searchbox|combobox`, or a name/id that is exactly
q/query/search/keyword(s)/location/where/place; the sensitive and personal-autocomplete fences still
win over any mark. Proof: `a-fixed-element-records-and-no-own-record-is-a-search.test.ts`. Rows
already stored with such values: production was not read; a deletion query is an owner decision
(below).

### Sent against stored

- Page (`core.ts`): every batch's ctx starts with `sent` = its event ids. A batch refused for good
  (400/413) is counted and reported as `track_send_refused {events, batches, by_status}` after the
  next stored send, never on a refusal (a refused report would loop).
- track-event (`validate.ts`, `handler.ts`): a refusal names its reason and the events the batch
  declared (read from the head of a body too large to parse). Refusals are summed in memory and
  written by `analytics_ingest_refused` at most once per reason per 10 s per isolate (a refused
  burst is not a burst of writes; an isolate stopped mid-window loses ≤10 s of refusal counts, so the
  tally is a floor). The writer gets `p_meta {sent, invalid}`; if the database does not take p_meta
  yet (function deployed before the migration), the batch is written without it.
- SQL: `analytics_ingest_hours` gains `sent, sent_batches, sent_gap, invalid`;
  `analytics_ingest_refusals (hour, reason, batches, events)`; `analytics_tally` and
  `analytics_ingest` gain `p_meta` (the old argument lists are dropped first, so there is still one
  writer; a 3-argument call still resolves); `analytics_capture(p_from, p_to)`; freshness gains
  `refused_24h` (round 1's open item); `track_send_refused` and `track_queue_dropped` are passive.

**Definitions** (analytics_capture, hours starting in [hour of from, to)):
sent_total = Σ sent (a page's own count; an older page's batch = what arrived) − limited (the hour
cap: the page sends those again) + events in batches refused for good + track_queue_dropped;
stored = recorded + duplicate; lost = sent_total − stored = invalid + sent_gap + refused for good +
queue dropped; loss_pct = lost ÷ sent_total, null when nothing was sent. Retried refusals
(minute_limit, write_failed, the hour cap) are listed, not lost. A resend counts each time it
arrives (in sent and as a duplicate).

```
capture: { from, to, basis, hours, first_hour, last_hour,
  arrived: {batches, declared_batches, sent, events, recorded, duplicate, limited, invalid, sent_gap},
  refused: [{reason, batches, events, final}], refused_final: {batches, events}, refused_retried: {batches, events},
  client: {queue_dropped, send_refused_events, send_refused_batches, retries},
  sent_total, stored, lost, loss_pct | null, lost_by: {invalid, sent_gap, refused, queue_dropped},
  lag: {events, median_s, p90_s, p99_s, max_s, late_1h}, last_received_at, receive_lag_s }
```
`all` gains `capture`.

### UI

- Data quality opens with **Capture health**: loss % (with lost of sent, and a check that the parts
  add up), stored, batches refused for good, the census's silent count; where lost events went;
  refusals by reason (lost / sent again); arrival lag, newest arrival, rollup lag and status; the
  census's allowlist and the files that record typed values. Basis chips: every caller, robots
  included, filters don't apply, whole hours.
- Overview: **Visits** reads `all.sessions` (tiles, length buckets in order with quiet ones 0, by
  source/device, latest visits drilling to the person); Sign-ups lay the owner's days when the
  server says `tz` and name the zone.
- Raw events page on `raw_page`'s keyset cursor (and fall back to v1's `raw` only when the server
  lacks it, saying so). UI v2's pager never offered "Load older" (asked for 100 rows, offered more
  only at 400): fixed.

### Tests (round 2)

`the-capture-census-finds-no-silent-element`, `a-fixed-element-records-and-no-own-record-is-a-search`,
`sent-against-stored-every-lost-event-is-counted` (end to end page → track-event → PGlite),
`capture-health-and-the-v2-views-in-every-state` (empty, one row, huge, slow, failed, absent);
updated: the dashboard-views test (capture), the zero/no-data test (Visits), the track-event bounds
test (refusals are tallied, events still not written).

### Open after round 2 (for the reviewer and the owner)

- Rows already stored by C-05: `analytics_events` rows named `search_input`/`form_submit` whose
  element is a builder field may hold résumé locations or employers. Not read (production is
  read-only here). Owner decision: a one-off DELETE/UPDATE of those props.
- The census is a source scan: an element whose handler arrives through a spread, or whose search
  state is set through a callback name it does not know, is not judged (`spread` count shown).
- Icon-only controls fixed with `data-track` still have no accessible name for a screen reader
  (needs translated aria-labels in 9 locales): an a11y follow-up, not an analytics one.
- JobAlertsPage's role box has `autocomplete=organization-title`, so it is never a search box even
  marked; its words reach the server as the alert itself.

## Round 2 review (independent, 2026-12-29)

Verdict: PASS after fixes. No HIGH finding; three MEDIUM fixed here; LOW items listed.

Checked and holding: every `data-track-value` (9 boxes: the board, the command palette, the morning
queue's role/place, job alerts' place, the widget's role/place) and every other way `isSearchField`
says yes (`type=search`: board/explore/company/follow boxes; `role=combobox`: only Jobs.tsx; exact
names: only HomeSearchHero's `q`/`location`) is a search or filter box. The owner's lookup box (which
takes an email) is on /admin, which `track()` never records. No password, payment or work-authorisation
field records a value (ApplyProfilePanel's three-way answers render only with the agent on, and a click
there records "radio:Yes", not the question). `track_send_refused` and `ctx.sent` carry counts only.
`analytics_ingest_refused` is a SECURITY DEFINER with `search_path` set, revoked from PUBLIC, anon and
authenticated by the migration's loop and held there by its self-check; it stores only the nine
reasons. One `analytics_ingest` (the 3-argument one is dropped first), so PostgREST is never
ambiguous; an old track-event's 3-argument call resolves to it through the default. The migration
is still unapplied, so extending it is safe. Account round 2's migrations (20261229100000,
20261229110000) sort after this one and share no name.

| id | sev | finding | fix |
|---|---|---|---|
| R2-1 | MEDIUM | `ctx.sent` was believed up to 1,000 (and a too-large body's head up to 9,999): one forged batch of 1 event could add 999 "lost" events; a declared 0 made `sent_gap` negative and hid real losses in the hour. | validate.ts `sentOf` takes 0..MAX_EVENTS only (declaredSent too); `analytics_tally` raises a declared count below what arrived to what arrived. Test: "a forged count can neither hide a loss nor add one". |
| R2-2 | MEDIUM | An hour-capped batch (429, which the page sends again) tallied its invalid events and declared gap as lost on every capped attempt, then again when stored. | The capped branch tallies `{sent: v_n}` (net 0); the stored attempt counts them once. |
| R2-3 | MEDIUM (load) | With track-event deployed before the migration, every batch cost two writer calls (p_meta refused, then the retry). | The isolate remembers the refusal for META_RETRY_MS (5 min), then tries p_meta again. Test extended. |
| R2-4 | LOW | `too_many` counts the forged array's length (a 64 KB body of `0,` is ~30k "refused events"). Anyone can already post events; listed, not fixed. | — |
| R2-5 | LOW | `analytics_capture` sorts every event in the range for the lag percentiles, and runs in `all`. Small at today's volume; sample it if the table grows past a few million rows a range. | — |
| R2-6 | LOW | Raw events: "Load older" reads the name box as typed now, not as last shown, so an unsubmitted edit pages a different filter. | — |
| R2-7 | LOW | The refusal tally is awaited inside the request (at most once per 10 s per isolate); a slow database adds that wait to one visitor's beacon. | — |
| R2-8 | cross-branch | Account round 2 deletes an erased account's `analytics_events` and `analytics_daily_actors` but does not mark those days dirty, so `rollup_check` will show rollup ≠ raw for them, and the next rebuild of the day (this migration's repair loop, or any dirty mark) drops the "kept" `analytics_daily` totals anyway. Theirs to settle: call `analytics_mark_days` on the deleted events' times when it exists, or accept and document. | not edited (their worktree) |

Census: deterministic (a source scan, no clock), and cheap: the three files it ran with took 2.3 s of test time together (4.4 s wall, under load); it fails an unrelated PR only when that PR adds a
silent element or a new box whose value is recorded (census.json's `valued_files` must then be
refreshed with UPDATE_CENSUS=1 — intended: it is the legal line's inventory).

## Round 3: every search number is people's (2026-12-29)

Why: the owner read "desinger: 164 searches, zero results" off the dashboard as lost demand. It was
scan-heartbeat's hourly filter-contract probe (`scan-heartbeat/index.ts` ~1636, `{companies:["stripe"],
q:"desinger"}`, meant to be empty). The board's self-check (`job-board/index.ts` ~7470, `filter-audit`)
adds about 27 runs a week to ten terms plus `nurse` paged up to four times, and verify/diagnostic
probes add more. All of them are already stored as `caller = 'maintenance'`: `resolveCaller`
(`job-board/index.ts:2066`) files a service-role bearer and any request with `x-rb-budget: probe` as
maintenance, so probe traffic is not stored separately. Only the readers ignored the label.

Who is a person (`analytics_search_counted`): caller `web` (the site), `mcp`, `api`. Not counted:
`maintenance` (our own checks), `digest` (send-search-digest replaying a saved search) and NULL
(unattributed: the column's own contract says a NULL is not a browser and must never be counted as
one). `p_filter.search_callers = 'all'` counts everyone (the dashboard function passes it through; the
UI does not offer it yet).

| id | sev | finding | fix |
|---|---|---|---|
| R3-01 | HIGH | `analytics_searches` board half (`top_terms`, `zero_terms`, `places`, `trend`, `total`) counted every caller, our own checks included. | People only by default; `own_checks`, `not_counted`, `all_calls` and `by_class` (every class, counted or not, sums to `all_calls`); `own_check_terms` lists what our checks searched. |
| R3-02 | MEDIUM | `coalesce(caller, 'site')` filed unattributed calls as the site, and `agent_terms` (`caller <> 'site'`) listed the real site (`web`) as an agent. | `analytics_search_class`: web→site, mcp, api, maintenance→own_checks, digest, NULL→unlabelled; `agent_terms` is mcp and api only. |
| R3-03 | MEDIUM | Board term counts counted every page: a Load more (and the self-check's four `nurse` pages) was another search. | A search is its first page (`offset_n = 0`), as in `job_board_search_rollup.searches`; `requests` keeps every page. |
| R3-04 | HIGH | `analytics_insights.demand` (Jobs demand → demand against supply) counted every caller. | People only. |
| R3-05 | MEDIUM | `job_board_search_misses` has no caller (its insert is in frozen job-board), so our probes' misses were "demand". | `analytics_existing.board_misses`: each miss matched to the nearest first-page search event with the same words (first 120 characters, case and edge spaces ignored) within ±60 s; people kept, own checks / digest / unlabelled left out and counted (`board_misses_split`), unmatched kept and labelled "may include our own checks". Proper fix after the freeze: write caller on the miss insert. |
| R3-06 | LOW | `analytics_existing.board_rollup` summed every caller (not drawn on any card). | `caller IN ('web','mcp','api')`. |
| R3-07 | LOW | The board trend is in the filter's zone (A-07) but the card laid it on UTC days and labelled them UTC. | Laid on the zone's days, labelled "Day". |
| R3-08 | feature | Zero-result terms had no "did you mean". The board returns `didYouMean` but stores it nowhere. | The page now records it on `board_search` (`props.did_you_mean`, `src/lib/analytics/board.ts`); `analytics_searches.zero_terms` and `analytics_zero_searches.terms` carry the latest one per term. Site searches only, from this deploy on. |

Other figures checked for probe traffic (item 4):
- Page events (`analytics_events`): no verify script posts to track-event (99-user-analytics-1227.sh says so;
  only a GET region probe). The curl lanes fetch HTML and run no script, so they record nothing. The two
  Playwright scripts (`verify-home-pricing-rendered.mjs`, `seo-lab-font-check.mjs`) run the page, but under
  automation `navigator.webdriver` is true and headless Chrome says HeadlessChrome. track-event marks both
  `is_bot` (`ua.ts` botVerdict), and every reader's default `humans_only` leaves them out.
- Not separable: a check run by hand in the owner's own Chrome (the live click-through technique) records as
  a person, like any other owner visit. So does each "Jobs we have now" link the owner opens: it is one site
  search. Owner visits have no marker today; a later round could tag the owner's browser.
- `job_board_search_clicks` (Board clicks) names no caller; the probes send no click, so it is left as is.
- MCP (`mcp_calls_daily`) and API (`api_usage`) are per-caller tables already; our verify probes of the MCP
  are in them (`host` names them where the probe sets one): not changed here.

UI: Searches has "Board searches by people" (site · MCP · API), the line "N searches by our own checks, not
counted" (plus digests/unlabelled when any), What people search for (site/MCP/API columns, median jobs,
"Jobs we have now" → `/jobs?q=…&location=…`), Searches that found nothing (with Did you mean), Who searched
(every class, counted or not, and the calls total), What our own checks searched. A server before this
migration is named ("still counts every caller"); a split that does not add up says so. Jobs demand: people
only, a jobs-now link, and the miss log's match line. Pure helpers in `src/pages/admin/analytics/searches.ts`.

Tests (round 3): `src/test/analytics-v2-data/a-search-by-our-own-checks-is-never-a-persons.test.ts` (PGlite:
a maintenance row is in no list and in `own_checks` once; the split adds up three ways; `search_callers=all`;
demand; miss matching; rollup; did-you-mean; grants) and
`src/test/analytics-v2-ui/the-searches-panel-counts-people-in-every-state.test.tsx` (empty, one row, huge,
failed, pre-round-3 server, a split that does not add up; the miss log matched and unknown). A-07's case now
writes a `web` row (an unlabelled one is no longer counted).

Owner steps: apply 20261228100000 (still the one unapplied migration) and redeploy analytics-dashboard
(2026-12-29.2); the site's next publish carries the did-you-mean capture. Then the before/after check
(findings SQL 1): `desinger` drops out of the top terms, and the maintenance line shows about 168 a week.

## Round 3 review (independent, 2026-12-29)

Reviewed `69693380e..c30371150` against job-board on origin/main (read-only). Verdict: **pass with fixes**.
The claims hold:
- People = callers web, mcp, api. `resolveCaller` (`job-board/index.ts:2066`) writes only `web`, `api`, `mcp`, `digest`, `maintenance` or NULL.
  scan-heartbeat's `desinger` probe sends a service-role bearer plus `searchCallerHeader('maintenance')`. The
  filter-audit self-check sends `caller: "maintenance"` with the service key; its ten QUERY_CASES are `registered nurse`,
  `software engineer`, `data scientist`, `occupational therapist`, `veterinary technician`, `barista`, `zzzqqxnonsensequery`
  and three more. The owner's 12-29 "most searched" list is largely those, so excluding maintenance is the right default.
- First page: `offset_n` is `NOT NULL DEFAULT 0` and comes from the request's offset. Keyset-cursor paging only exists for
  empty-q browses, and the page sends the offset with the cursor, so `coalesce(offset_n, 0) = 0` drops no first page.
- The ±60 s miss join is a `LATERAL … LIMIT 1` per miss, so there is no fan-out and no double count. It range-scans
  `job_board_search_events_at_idx` for 120 s per miss. `job_board_search_misses` (no `at` index) is retained 30 days, so its
  scan is bounded.
- Per-caller totals add up: `by_class` sums to `all_calls`, and counted calls plus `not_counted` equal `all_calls`.
- The trend groups by `(at AT TIME ZONE tz)::date`, which is DST-correct, and is laid on the zone's days.
- The new helpers are invoker IMMUTABLE SQL with no table reads. The `analytics\_%` REVOKE loop and the self-check cover
  them. The self-check's new block is pure, so it passes on an empty database.
- `board_rollup` now filters `caller IN ('web','mcp','api')`. The rollup files NULL under `'unknown'`, so that bucket is
  correctly excluded. No card reads it.

| id | sev | finding | fix |
|---|---|---|---|
| R3R-01 | MEDIUM | `search_callers = 'all'` passed through the function but nothing in the UI could send it. The owner could not see the term lists with every caller, and Jobs demand would have said "people" even when every caller was counted. | "Every board caller" checkbox (`?callers=all`), a filter chip, `Filter.search_callers`. Jobs demand's basis and definition follow the filter. |
| R3R-02 | MEDIUM | `did_you_mean` is built from the typed words with one token swapped (`earnedDym = qText.replace(tok, w)`), so it is typed text in all but one word. It was stored unmasked and untrimmed. | `mask(didYouMean.trim()).slice(0, 120)`, like every typed value autocapture records. |
| R3R-03 | LOW | `analytics_zero_searches.terms.did_you_mean` was `max()` (alphabetical), not "the latest" as the register says. | `(array_agg(… ORDER BY at DESC, event_id DESC) FILTER (WHERE … IS NOT NULL))[1]`. |
| R3R-04 | LOW, open | A ranked-route miss stores `qText` (normalised: phrase terms, compound words joined), not `body.q`. Those misses can fail the words match and land in "unmatched" (shown, labelled "may include our checks"). | Not fixed: the proper fix is writing caller on the miss insert after the job-board freeze (R3-05). |
| R3R-05 | LOW, open | `board_search.props.q` (pre-existing, rounds 1–2) is not passed through `mask()`, while `search_input` values are. | Not changed here: q is the join key to the board's own log. Owner or legal call. |
| R3R-06 | LOW, open | Under `search_callers=all` the miss split still uses the people rule. The board-total tile's "site · MCP · API" sub-line does not sum to the total. The drill panel still says "people". | Labelled enough for an investigation view. Not changed. |
| R3R-07 | LOW, open | MCP verify probes call the board as `mcp` and count as people. | Same as round 3's note on `mcp_calls_daily`. Needs the probe to send `x-rb-budget: probe` through agent-mcp. |
| R3R-08 | info | The helpers have no `SET search_path` (the Supabase linter may flag it). They read no table, and a SET would stop them being inlined in per-row scans. | Left as is. |

No HIGH finding. The analytics-dashboard build is `2026-12-29.2` in both handler.ts and index.ts, and no edge code changed in
this review.

## Round 4: a shared browser never hands one person's searches to the next (2026-12-29)

From the accounts round-2 reviewer. SQL stays in `20261228100000_analytics_v2_every_number_checked.sql` (still unapplied,
so extended in place). Functions: `track-event.2026-12-29.2`.

**The problem.** `analytics_ingest`'s stitch gave every earlier signed-out row (user_id NULL) of a browser (visitor_id) to
whoever signed in next on it, with no time or visit limit. On a shared computer (library, family, job centre, which is
where many of our seekers search), person X's signed-out searches showed up in member Y's "My activity" and export, and
went with Y's account delete.

**The rule chosen.** Within one visit (`session_id`, which ends after thirty idle minutes, src/lib/visit.ts) on one browser,
the signed-out rows go to the visit's **first member** (the member on its earliest signed-in row). Only rows from before
the visit's first `sign_out`, or its first row of a different member, are moved, and none later than the batch doing
the stitch. A row that already names a member is never touched (`user_id IS NULL` only). Every signed-in batch re-runs the
stitch, so a signed-out batch of the same visit that arrives late still joins.

Why this rule and not the alternatives:
- *Same session only* (the brief's first option) still hands over everything signed-out in a visit. After Z signs out,
  X searches, and Y signs in, X's rows would go to Y. Taking only the stretch before the visit's first member and before
  any sign-out closes that.
- *After the browser's last sign-out or last other account* (the brief's alternative) still crosses visits. X's
  signed-out search last week on a library PC nobody signed into since would go to Y today. Same-visit is narrower.
- The owner's sign-up funnel (signed-out visit → sign-up in the same visit) is exactly what is kept. The funnel readers
  (`analytics_conversion`, `analytics_journeys`, `analytics_cohorts`) see the same rows they did for that path.

**Trade-offs (what the owner loses, and what is left open).**
- A member who searched signed out in an earlier visit, and signs in on a later one, no longer gets those searches.
  Their signed-out visits stay counted as a browser (`v:` actor), so a cohort's "first seen" for that member is the
  sign-in visit, not the earlier one. That is fewer cross-visit funnels, which is the cost of not mis-attributing them.
- Residual: if X searches signed out and walks away, and Y sits down **within thirty idle minutes** and signs in without
  anyone signing out, the visit is one session and X's rows go to Y. The browser cannot tell two people apart without a
  sign-out. That window is now one idle half-hour instead of forever.
- Out-of-order delivery across two accounts in one visit: if Y's batch is stored before Z's earlier one, Y is the
  visit's first member when the stitch runs. This is rare: the page sends one session's batches in order.
- `analytics_visitors.user_id` still names the browser's latest member, as before. **The accounts branch
  (`feat/1229-account-erase-export`, 20261229100000/20261229110000) still reads and erases every `user_id IS NULL` row
  of every browser whose `analytics_visitors` row names the account.** That path still exposes X's rows to Y and
  erases them with Y's account, whatever this stitch does. Since this round, a member's own signed-out rows that belong to
  them carry their `user_id`. The accounts branch should read and erase by `user_id` alone, and drop the
  by-browser arm of `account_erase_personal_data`, `my_activity` and `analytics_daily_actors`. Not edited here (another
  branch).
- Rows already stitched under the old rule: none in production (analytics is not deployed yet), so no back-fix is needed.

**Indexes.** `analytics_daily_actors_user (user_id) WHERE user_id IS NOT NULL` and `analytics_daily_actors_visitor
(visitor_id) WHERE user_id IS NULL AND visitor_id IS NOT NULL` are added `IF NOT EXISTS`. The names and definitions are
character for character the accounts branch's, so whichever migration applies first wins and the other is a no-op. The
stitch's own lookups use the existing `analytics_events_session (session_id, at)`.

**The member cache (reviewer LOW).** track-event trusted a token's member for five minutes per isolate, so a deleted
account could be recorded under its id for up to five minutes. Now `MEMBER_CACHE_MS = 60_000`. That is one auth
lookup per token per minute per isolate, which is cheap at our traffic. A per-batch deletion check would cost a lookup
on every batch, and the DB-side check (nulling a `user_id` with no `auth.users` row) would make the writer depend on
auth. So the bound is one minute, documented, and not zero.

**Copy.** The privacy page's sign-in line said "including this browser's earlier events". In all nine locales it now
says signed-out events from earlier in the same visit, never from an earlier visit (`src/i18n/shards/analytics-privacy`).

| id | sev | finding | fix |
|---|---|---|---|
| R4-01 | HIGH | The stitch handed every earlier signed-out row of a browser to the next member, across visits and people. | Same visit, first member only, before a sign-out or another member. Self-check case in the migration. |
| R4-02 | MEDIUM | `analytics_daily_actors` had no member or browser index, so the account eraser would scan it. | Two partial indexes, identical to the accounts branch's. |
| R4-03 | LOW | A deleted account could be recorded for 5 minutes (member cache). | 1 minute (`MEMBER_CACHE_MS`). |
| R4-04 | MEDIUM, open (accounts branch) | The export and erase read every signed-out row of a browser whose visitor row names the account. | Hand to the accounts branch: read and erase by `user_id` only. |
| R4-05 | LOW | The privacy copy promised the old cross-visit join. | Nine locales updated. |

### Tests (round 4)
- `src/test/analytics-v2-data/a-shared-browser-never-hands-one-persons-searches-to-the-next.test.ts` (PGlite, the v2
  migration applied twice). Cases: a new visit takes none of X's rows; the same-visit sign-up funnel stitches, including a
  late batch; after a sign-out or another member nothing moves; rows naming another member are never re-assigned;
  a batch with no visit id stitches nothing; both indexes exist with the accounts branch's definitions; the
  member cache asks again after one minute.
- The oracle's writer model (`oracle.ts ingestModel`) follows the same rule, so the random-activity equality test checks
  every reader against it.
