/**
 * A FRESH SUPABASE-SHAPED DATABASE WITH THE ANALYTICS MIGRATION APPLIED.
 *
 * Supabase's own default grants (every new table and function granted to
 * anon and authenticated: project_supabase_default_grants), the auth schema,
 * a pg_cron stand-in, and stand-ins for every older table the dashboard
 * reads, with the columns it reads. Then the migration, twice, the way a
 * re-run would apply it.
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const MIGRATION = "20261227100000_every_touch_the_site_records_is_one_row_only_the_owner_reads.sql";
export const migrationSql = (): string => readFileSync(resolve(__dirname, "../../../supabase/migrations", MIGRATION), "utf8");

export const STAND_INS = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
  GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, created_at timestamptz NOT NULL DEFAULT now());
  CREATE SCHEMA cron;
  CREATE TABLE cron.job (jobid bigserial PRIMARY KEY, jobname text UNIQUE, schedule text, command text);
  CREATE FUNCTION cron.schedule(a text, b text, c text) RETURNS bigint LANGUAGE sql AS $$
    INSERT INTO cron.job (jobname, schedule, command) VALUES (a, b, c)
    ON CONFLICT (jobname) DO UPDATE SET schedule = excluded.schedule, command = excluded.command RETURNING jobid $$;
  CREATE TABLE public.ab_test_events (id bigserial PRIMARY KEY, test_name text, variant text, event_type text, visitor_id text, metadata jsonb, created_at timestamptz DEFAULT now());
  CREATE TABLE public.checkout_starts (id bigserial PRIMARY KEY, stripe_session_id text, visitor_id text, product_type text, amount_cents int, origin_path text, created_at timestamptz DEFAULT now());
  CREATE TABLE public.error_telemetry (id bigserial PRIMARY KEY, error_code text, error_type text, error_message text, http_status int, function_name text, created_at timestamptz DEFAULT now());
  CREATE TABLE public.scan_metrics (id bigserial PRIMARY KEY, scan_type text, status text, duration_ms int, response_score int, visitor_id text, created_at timestamptz DEFAULT now());
  CREATE TABLE public.user_job_searches (id bigserial PRIMARY KEY, user_id uuid, name text, params jsonb, created_at timestamptz DEFAULT now());
  CREATE TABLE public.job_alerts (id bigserial PRIMARY KEY, email text, status text, created_at timestamptz DEFAULT now());
  CREATE TABLE public.user_applications (id bigserial PRIMARY KEY, user_id uuid, job_id text, status text, status_changed_at timestamptz, created_at timestamptz DEFAULT now());
  CREATE TABLE public.job_board_search_events (id bigserial PRIMARY KEY, search_id uuid, q text, location text, filters jsonb, route text, rescued boolean, results int, total int, offset_n int, at timestamptz DEFAULT now(), caller text, shown int, took_ms int);
  CREATE TABLE public.job_board_search_clicks (id bigserial PRIMARY KEY, search_id uuid, posting_id text, q text, position int, kind text, at timestamptz DEFAULT now());
  CREATE TABLE public.job_board_search_misses (id bigserial PRIMARY KEY, q text, location text, filters jsonb, src text, at timestamptz DEFAULT now());
  CREATE TABLE public.job_board_search_rollup (day date, route text, caller text, searches int, zero_results int, clicked_searches int, distinct_queries int);
  CREATE TABLE public.mcp_calls_daily (day date, host text, surface text, tool text, outcome text, calls int);
  CREATE TABLE public.api_keys (id uuid PRIMARY KEY, key_prefix text, name text, tier text);
  CREATE TABLE public.api_usage (key_id uuid, day date, endpoint text, calls int);
`;

export async function freshDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(STAND_INS);
  const sql = migrationSql();
  await db.exec(sql);
  await db.exec(sql);
  return db;
}

export async function one<T = unknown>(db: PGlite, sql: string, params: unknown[] = []): Promise<T> {
  const r = await db.query<{ x: T }>(sql, params);
  return r.rows[0]?.x as T;
}

/** Feed rows the way track-event does (analytics_ingest, the service role's call). */
export async function ingest(db: PGlite, rows: unknown[], bucket = "b-test", cap = 100_000): Promise<{ recorded: number; duplicate: number; limited: number }> {
  return one(db, "SELECT public.analytics_ingest($1::jsonb, $2, $3) AS x", [JSON.stringify(rows), bucket, cap]);
}
