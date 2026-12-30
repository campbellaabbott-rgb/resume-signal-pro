/**
 * What account_erase_personal_data's earlier bodies need in pglite, on top of
 * the analytics stand-ins (src/test/analytics-1227/db.ts), and the migrations
 * that define the eraser, oldest first. Shared by the eraser's activity tests
 * (round 2: a-deleted-account-takes-its-activity-record; round 3:
 * a-shared-browser-never-hands-one-person-anothers-activity).
 */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

export const MIGRATIONS_DIR = resolve(__dirname, "../../../supabase/migrations");
export const ERASERS = readdirSync(MIGRATIONS_DIR)
  .filter((n) => n.endsWith(".sql") && /FUNCTION public\.account_erase_personal_data\(/.test(readFileSync(resolve(MIGRATIONS_DIR, n), "utf8")))
  .sort();

// What the eraser's earlier bodies need, on top of the analytics stand-ins.
export const ERASER_STAND_INS = `
  ALTER TABLE auth.users ADD COLUMN email_confirmed_at timestamptz;
  CREATE TABLE auth.identities (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, provider text NOT NULL, identity_data jsonb NOT NULL DEFAULT '{}');
  ALTER TABLE public.api_keys ADD COLUMN key_hash text, ADD COLUMN owner_email text, ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN revoked_at timestamptz, ADD COLUMN user_id uuid, ALTER COLUMN id SET DEFAULT gen_random_uuid(),
    ALTER COLUMN tier SET DEFAULT 'trial';
  CREATE TABLE public.api_key_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL);
  CREATE TABLE public.market_pulse_subscribers (email text PRIMARY KEY);
  CREATE TABLE public.free_scan_leads (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL);
  CREATE TABLE public.email_unsubscribe_tokens (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL UNIQUE);
  CREATE TABLE public.suppressed_emails (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL UNIQUE, reason text NOT NULL, metadata jsonb);
  CREATE TABLE public.mailbox_proof_settings (id boolean PRIMARY KEY DEFAULT true, confirmation_required_since timestamptz);
  CREATE TABLE public.resume_analyses (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), share_id text NOT NULL UNIQUE DEFAULT md5(random()::text),
    resume_text text NOT NULL, analysis_result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.purchased_content (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), stripe_session_id text NOT NULL UNIQUE,
    customer_email text NOT NULL, product_type text NOT NULL, product_name text, generated_content jsonb);
  CREATE TABLE public.pro_grants (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL, product_id text NOT NULL,
    product_type text, product_name text, user_id uuid, revoked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.checkout_buyers (stripe_session_id text PRIMARY KEY, user_id uuid, checkout_function text NOT NULL DEFAULT 'x');
  CREATE TABLE public.pro_subscribers (email text PRIMARY KEY, stripe_customer_id text, status text NOT NULL DEFAULT 'inactive',
    current_period_end timestamptz, updated_at timestamptz NOT NULL DEFAULT now(), user_id uuid, cancel_at_period_end boolean);
  CREATE TABLE public.agent_subscribers (email text PRIMARY KEY, stripe_customer_id text, status text NOT NULL DEFAULT 'inactive',
    current_period_end timestamptz, updated_at timestamptz NOT NULL DEFAULT now(), user_id uuid);
  -- 20261009131000 and 20261005130000, as they create them.
  CREATE TABLE public.lifecycle_reads (user_id uuid NOT NULL, day date NOT NULL, job_id text NOT NULL, PRIMARY KEY (user_id, day, job_id));
  CREATE TABLE public.api_key_agent_mints (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id uuid NOT NULL, mint_net text,
    via text NOT NULL DEFAULT 'connect', paying boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
  -- 20261228100000's per-actor daily rollup, with the columns the eraser reads.
  CREATE TABLE public.analytics_daily_actors (day date NOT NULL, visitor_id uuid, user_id uuid, events bigint NOT NULL DEFAULT 1);
  -- 20261228100000's dirty-day marker, as it writes it (the owner's zone is UTC here).
  CREATE TABLE public.analytics_rollup_days (day date PRIMARY KEY, dirty_n bigint NOT NULL DEFAULT 0, dirty_at timestamptz);
  CREATE FUNCTION public.analytics_mark_days(p_at timestamptz[]) RETURNS void LANGUAGE sql AS $mark$
    INSERT INTO public.analytics_rollup_days AS d (day, dirty_n, dirty_at)
    SELECT DISTINCT (t AT TIME ZONE 'UTC')::date, 1, clock_timestamp() FROM unnest(p_at) AS t WHERE t IS NOT NULL
    ON CONFLICT (day) DO UPDATE SET dirty_n = d.dirty_n + 1, dirty_at = excluded.dirty_at $mark$;
`;
