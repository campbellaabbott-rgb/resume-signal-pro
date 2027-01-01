# Owner analytics: one definition per number

Every number on the owner dashboard (`/admin/analytics`) has one definition, the same words its tooltip shows. The KPI definitions are `DEFINITIONS` in `src/pages/admin/analytics/insights.ts`; every panel definition is the `definition` prop of its `<Panel>` in `src/pages/admin/analytics/sections.tsx`. This file is generated from those two, so change them there first.

## Rules every number follows

- **Days** start at midnight in the chosen time zone (America/New_York unless the top bar says otherwise), across clock changes: a day can be 23 or 25 hours.
- **A person** is one signed-in member across all their devices, otherwise one browser (a stored visitor id, or a tab’s memory id where nothing may be stored).
- **Humans only** (on by default) leaves out rows whose user agent is a known robot or that the browser marks as automated. Robot rows are kept and marked, never dropped.
- **Searches** count only `board_search` events whose kind is `search`. Board loads with nothing chosen (`browse`) and lists other pages fill by themselves (`listing`) are left out unless **All searches** is on. Company-name suggestions while typing are never searches.
- **The previous period** is as long as the range and ends where it starts; deltas compare the two.
- **No double counts**: an event has one id made in the browser; the table keeps the first and drops any repeat (a retry, a second tab replaying the offline queue).
- **Data as of** on every card is when the dashboard read it.

## The KPI cards

- **visitors**: Distinct people with any event in the range: a signed-in member counts once across devices, else one browser. Bot-flagged rows excluded when Humans only is on. From analytics_events.
- **members**: Distinct signed-in members with any event in the range. From analytics_events.user_id.
- **sign_ups**: Accounts created in the range (auth.users.created_at). The sparkline's days are the owner's (America/New_York), as the server counts them (round 6, R6-02; an older server's are UTC).
- **searches**: Job board searches people ran on the site: a board_search event whose kind is search (typed words, a place or a filter; first page and Load more each count). Board loads with nothing chosen (browse) and lists other pages fill by themselves (listing: similar jobs, more at this employer) are left out unless All searches is on. Company-name suggestions while typing are never board searches. From analytics_events.
- **fits**: Check fits that returned a score (check_fit_scored).
- **saves**: Jobs saved to the tracker (job_saved).
- **applies**: Clicks out to an employer's application (apply_click).
- **interviews**: Tracker rows now at Interviewing or Offer, all time (user_applications.status).
- **mcp**: Connector calls in the range, every outcome (mcp_calls_daily).
- **errors**: Front-end errors and failed calls to our functions (error, fetch_failed) plus server errors (error_telemetry).

## The panels

- **What changed**: Written from the numbers above and below, no AI: a KPI moving 20% or more (and by at least 5), searches that found nothing, the biggest funnel drop, top source and country, the most frequent error, rage clicks and silent sources.
- **Every day**: Per day in the chosen time zone: distinct people, searches, Check fits, saves and apply clicks, from analytics_events.
- **Funnel events (the /analytics view)**: ab_test_events: the funnel and A/B events the site has sent since before this dashboard, per test, variant and step. The classic view keeps every chart of /analytics.
- **Checkouts started**: checkout_starts: a Stripe checkout session opened, per product and the page it was opened from.
- **Tracker stages (all time)**: user_applications: rows per status, members holding them, and rows added in the range.
- **Saved searches and job alerts**: user_job_searches (saved searches) and job_alerts (email alerts by status), all time and created in the range.
- **Scans**: scan_metrics: résumé scans per type and status, with average time and score.
- **Sign-ups**: auth.users: accounts created in the range, and all accounts.
- **Every minute**: Events per minute in the last 30 minutes, robots included. Refreshes every 15 seconds while this tab is visible.
- **Search terms → clicks, fits, saves, applies**: Per search term typed on the site: how many searches, and how many of those searches led to a result opened, a Check fit, a save or an apply click (linked by search id).
- **Searches that found nothing**: job_board_search_events whose first page had no result, by people (the site, the MCP connector, the API; never our own checks, digests or unlabelled calls): the demand we cannot answer yet. Did you mean: the board's suggestion as the site recorded it (from round 3, 2026-12-29).
- **Where a result was opened**: result_click events by their position in the list (1 = first result).
- **What people search for**: job_board_search_events first pages by term, people only, split into site, MCP and API, with the median jobs found and a link to /jobs for the term (opening it is one more site search).
- **Our own checks, not counted**: job_board_search_events with caller maintenance (scan-heartbeat's hourly probe, the board's self-check, verify probes sent with x-rb-budget: probe): one line with the count, and their terms in their own table, never in a term list.
- **Who searched**: every board call in the range by caller class (site, MCP, API, our own checks, digests, unlabelled), counted or not; the classes add up to every call.
- **Places and callers**: job_board_search_events first pages by place searched, and by caller, people only.
- **Filters and suggestions used**: filter_set, filter_removed and search_suggestion events, by element.
- **Board searches per day**: job_board_search_events first pages per day in the dashboard's zone, people only.
- **Build a funnel**: Two to five steps. A person reaches a step when they did it after the step before, in the range (a signed-in member is one person across devices). tracker:interviewing and tracker:offer are a tracker row moved to that stage.
- **Weekly retention**: People grouped by the week of their first event (the cohort); each cell is the share of that cohort with any event in the week after (week 0 is the first week). Weeks start Monday in the chosen time zone.
- **Time to first value**: From a person's first event to their first Check fit, save or apply click: the median and the 90th percentile, among the people who got there in the range.
- **Find a person or a job**: An email (a member's account), a member id, a visitor id, or a job id: every event that names it, oldest browser first.
- **Most active people**: People ranked by events in the range; a signed-in member is one row across devices. Choose one for the timeline.
- **Search → apply by source**: Per source: people, and how many of them searched, ran a Check fit, saved and clicked apply in the range.
- **Search → apply by country**: The same per country.
- **Pages viewed**: page_view events per route (the path with ids folded), people and views.
- **Most clicked elements**: click events per element: data-track name, else role and accessible name (button:Save).
- **Paths: page → next page**: Each page view and the page the same visit opened next; the widest flows first. Exits are page views with no next page in the visit.
- **Rage and dead clicks**: Rage: three clicks on one element within two seconds. Dead: a click on a button or link after which nothing on the page, no request and no address changed for a second.
- **Every event name**: Every event type recorded in the range, with people and counts.
- **Demand against supply, per search term**: First-page searches for a term by people (at least two in the range, job_board_search_events; never our own checks) against the median number of jobs those searches found. Demand per job = searches ÷ median jobs: the higher, the more the board should add for it.
- **Searches the board missed**: job_board_search_misses: searches the board logged as unanswered, by term, place and source. The log names no caller: each row is matched to the board's search event with the same words within 60 seconds; rows matched to our own checks, digests or unlabelled calls are left out and counted; unmatched rows stay, labelled 'may include our own checks'.
- **Board clicks (the board's own log)**: job_board_search_clicks: results opened and apply links followed, as the board logged them, with the average position.
- **MCP calls per day**: mcp_calls_daily: connector calls per day, every tool and outcome.
- **MCP calls per tool**: mcp_calls_daily grouped by tool, host, surface and outcome.
- **API calls per key**: api_usage joined to api_keys: calls per key (prefix, name, tier) and endpoint.
- **What agents search for**: job_board_search_events whose caller is the API or the MCP connector, by term and place.
- **Speed (Core Web Vitals, 75th percentile)**: web_vital events from real visits: the 75th percentile per page and metric. Green when under Google's 'good' line (LCP 2.5 s, INP 200 ms, CLS 0.1, FCP 1.8 s, TTFB 0.8 s).
- **Front-end errors**: error events: uncaught errors and rejected promises in visitors' browsers (message with emails and long numbers masked).
- **Failed and slow calls**: fetch_failed events: a call to one of our functions that failed or answered 4xx/5xx in the visitor's browser.
- **Server errors**: error_telemetry: errors our edge functions logged, per function and code.
- **Events per hour (last 7 days of the range)**: analytics_events per hour; a gap is an hour nothing was recorded.
- **Last row per source**: The newest row of every table this dashboard reads, against that source's normal gap.
- **Daily totals against raw rows (yesterday, UTC)**: analytics_daily (the hourly rollup) summed for yesterday against a count of yesterday's raw events. The two must be equal.
- **Outcomes checked against their own tables** (round 6): each outcome the dashboard shows beside a recount from its own table, the difference (dashboard − table, always shown) and what each side counts. Card rows (Sign-ups, its days, Checkouts started, Tracker rows added, Email alerts created, Saved searches created) are the card's number counted again by a separate query: any difference is a reader fault. Events rows (sign_up events against auth.users, purchases and Pro upgrades against paid Stripe sessions in webhook_events with test mode left out, purchase events in visits, apply clicks against job_board_search_clicks, saves and marked-Applied against tracker rows from a posting, alert sign-ups and confirmations against job_alerts, saved searches against user_job_searches) can differ for the reasons each basis names. Check fits have no table to recount (job-fit keeps no row per score). No filters; events Humans only; counts only.
- **Raw events**: Every recorded row, newest first, with every field. Filter by event name; Load older pages back.

## Lifecycle (Retention)

- **New**: first event in the range.
- **Active**: an event in the 7 days before the end of the range.
- **Quiet**: last event 7 to 14 days before the end.
- **At risk**: last event 14 to 30 days before the end.
- **Churned**: last event more than 30 days before the end.
(New and Active can overlap: a member who joined this week and came back is both.)
