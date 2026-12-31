-- GET FOUND WEEKLY REPORT, READ-ONLY (get-found round 41).
--
-- Paste into the Supabase SQL editor and run. It only reads: one SELECT over
-- analytics_get_found (migration 20261231040000), a STABLE function, which
-- Postgres refuses to let write anything. It answers one row per line of the
-- report for the last 7 days, the 7 before them and the last 28 days, each
-- ending now: the totals, then each source and each landing page.
--
-- For the whole report as text, uncomment the second query below, run it, copy
-- its three "answer" cells into files and run:
--   node scripts/get-found-weekly-report.mjs --json week.json prev.json 28d.json
-- (or run the script with RB_ADMIN_KEY set, which asks the dashboard itself).
-- Bots are left out, as on the dashboard; '{"humans_only": false}' counts them.

WITH w(win, ord, a) AS (
  SELECT 'last 7 days', 1, public.analytics_get_found(now() - interval '7 days', now(), '{}'::jsonb, 50)
  UNION ALL SELECT 'the 7 before', 2, public.analytics_get_found(now() - interval '14 days', now() - interval '7 days', '{}'::jsonb, 50)
  UNION ALL SELECT 'last 28 days', 3, public.analytics_get_found(now() - interval '28 days', now(), '{}'::jsonb, 50)
), lines AS (
  SELECT w.ord, w.win, 0 AS part, 0 AS n, 'Totals' AS "row", w.a->'totals' AS r FROM w
  UNION ALL
  SELECT w.ord, w.win, 1, x.n, 'Source: ' || (x.r->>'label'), x.r FROM w, jsonb_array_elements(w.a->'by_group') WITH ORDINALITY x(r, n)
  UNION ALL
  SELECT w.ord, w.win, 2, x.n, 'Landing page: ' || (x.r->>'label'), x.r FROM w, jsonb_array_elements(w.a->'by_family') WITH ORDINALITY x(r, n)
)
SELECT win AS "window", "row",
       (r->>'visits')::bigint AS visits, (r->>'people')::bigint AS people, (r->>'searched')::bigint AS searched,
       (r->>'alert_signups')::bigint AS alert_signups, (r->>'alert_confirmed')::bigint AS confirmed,
       (r->>'shared')::bigint AS shared, (r->>'applied')::bigint AS apply_clicks, (r->>'signed_up')::bigint AS account_sign_ups
  FROM lines
 ORDER BY ord, part, n;

-- The three answers whole (referring sites, what no visit owns, the alerts
-- table's own count), for the script's --json:
-- SELECT public.analytics_get_found(now() - interval '7 days', now(), '{}'::jsonb, 50) AS answer
-- UNION ALL SELECT public.analytics_get_found(now() - interval '14 days', now() - interval '7 days', '{}'::jsonb, 50)
-- UNION ALL SELECT public.analytics_get_found(now() - interval '28 days', now(), '{}'::jsonb, 50);
--
-- Round 43 (migration 20261231060000): the last 7 days against the 7 before,
-- per source and per landing page, and the referring hosts new this week; its
-- answer is the script's fourth --json file:
-- SELECT public.analytics_get_found_week(now(), '{}'::jsonb) AS answer;
