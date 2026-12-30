// @vitest-environment node
/**
 * A DELETED ACCOUNT TAKES ITS ACTIVITY RECORD (accounts-tools round 2, H1 and
 * M1, 2026-12-29; migration 20261229100000).
 *
 * WHAT WAS WRONG. 20261227100000 joins every page view, click and search to
 * the member (and the browser's earlier events once they sign in), and keeps
 * one row per browser naming the member. account_erase_personal_data predates
 * both tables, so deleting the account left the whole record keyed to the old
 * user id, while Privacy says event records are kept "until you delete your
 * account". lifecycle_reads and api_key_agent_mints were never erased either.
 *
 * Run in pglite from Supabase's default grants: the real analytics migration
 * (its rows written by its own analytics_ingest, stitching included), then
 * every migration that defines the eraser, in order, the newest twice, onto
 * the stand-ins the other eraser tests use.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { STAND_INS as ANALYTICS_STAND_INS, migrationSql as analyticsSql } from "./analytics-1227/db";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const DIR = resolve(__dirname, "../../supabase/migrations");
const ERASERS = readdirSync(DIR)
  .filter((n) => n.endsWith(".sql") && /FUNCTION public\.account_erase_personal_data\(/.test(readFileSync(resolve(DIR, n), "utf8")))
  .sort();
const NEWEST = "20261229100000_a_deleted_account_takes_its_activity_record.sql";

// What the eraser's earlier bodies need, on top of the analytics stand-ins.
const ERASER_STAND_INS = `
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

const A = "00000000-0000-4000-8000-0000000ac001";
const B = "00000000-0000-4000-8000-0000000ac002";
const SHARED_BROWSER = "00000000-0000-4000-8000-0000000bb001";
const A_PHONE = "00000000-0000-4000-8000-0000000bb002";
const STRANGER = "00000000-0000-4000-8000-0000000bb003";
const NIL = "00000000-0000-0000-0000-000000000000";
let pg: PGlite;
let seq = 0;

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(ANALYTICS_STAND_INS);
  await pg.exec(ERASER_STAND_INS);
  await pg.exec(analyticsSql());
  for (const f of ERASERS) await pg.exec(readFileSync(resolve(DIR, f), "utf8"));
  await pg.exec(readFileSync(resolve(DIR, ERASERS[ERASERS.length - 1]), "utf8"));
}, 180_000);
afterAll(async () => { try { await pg.close(); } catch { /* best effort */ } });

const uuid = () => `00000000-0000-4000-8000-${(++seq).toString(16).padStart(12, "0")}`;
const ev = (visitor: string | null, user: string | null, name = "page_view", props: Record<string, unknown> = {}) =>
  ({ event_id: uuid(), at: new Date(Date.now() - 3_600_000 + seq * 1000).toISOString(), name, route: "/jobs", visitor_id: visitor, user_id: user, props });
const ingest = async (rows: unknown[]) =>
  pg.query("SELECT public.analytics_ingest($1::jsonb, 'b-test', 100000)", [JSON.stringify(rows)]);
const count = async (sql: string, params: unknown[] = []) => (await pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${sql}`, params)).rows[0].n;
const erase = async (user: string) => (await pg.query<{ r: Record<string, unknown> }>(
  "SELECT public.account_erase_personal_data($1, $2, false) AS r", [user, "leaving@example.com"])).rows[0].r;

beforeEach(async () => {
  await pg.exec(`DELETE FROM public.analytics_events WHERE true; DELETE FROM public.analytics_visitors WHERE true;
    DELETE FROM public.analytics_daily_actors WHERE true; DELETE FROM public.lifecycle_reads WHERE true;
    DELETE FROM public.api_key_agent_mints WHERE true; DELETE FROM public.analytics_rollup_days WHERE true;`);
  // A browses the shared browser signed out, then signs in: the earlier rows are stitched to A.
  await ingest([ev(SHARED_BROWSER, null), ev(SHARED_BROWSER, null, "board_search", { q: "nurse", kind: "search" })]);
  await ingest([ev(SHARED_BROWSER, A, "job_saved")]);
  // B signs in on the same browser later: the browser row now names B, and
  // what the browser does after B signs out is B's browser's.
  await ingest([ev(SHARED_BROWSER, B, "check_fit_scored")]);
  await ingest([ev(SHARED_BROWSER, null)]);
  // A on a phone, then the phone signed out; and a stranger who never signed in.
  await ingest([ev(A_PHONE, A), ev(A_PHONE, A, "apply_click")]);
  await ingest([ev(A_PHONE, null)]);
  await ingest([ev(STRANGER, null), ev(STRANGER, null)]);
  await pg.query(`INSERT INTO public.analytics_daily_actors (day, visitor_id, user_id) VALUES
    (current_date, $1, $3), (current_date, $1, NULL), (current_date, $1, $4), (current_date, $2, NULL), (current_date, $5, NULL)`,
    [SHARED_BROWSER, STRANGER, A, B, A_PHONE]);
  await pg.query(`INSERT INTO public.lifecycle_reads (user_id, day, job_id) VALUES ($1, current_date, 'j1'), ($1, current_date, 'j2'), ($2, current_date, 'j1')`, [A, B]);
  await pg.query(`INSERT INTO public.api_key_agent_mints (user_id, mint_net, created_at) VALUES
    ($1, 'net-a', now() - interval '3 days'), ($1, 'net-a', now() - interval '2 hours'), ($2, 'net-a', now() - interval '1 hour')`, [A, B]);
});

describe("account_erase_personal_data takes the activity record", () => {
  it("the stitching put A's signed-out rows on A, so the record is what the erase must take", async () => {
    expect(await count("public.analytics_events WHERE user_id = $1", [A])).toBe(5);
    expect(await count("public.analytics_events WHERE user_id IS NULL AND visitor_id = $1", [A_PHONE])).toBe(1);
    const owner = async (v: string) => (await pg.query<{ u: string }>("SELECT user_id::text AS u FROM public.analytics_visitors WHERE visitor_id = $1", [v])).rows[0].u;
    expect(await owner(A_PHONE)).toBe(A);
    expect(await owner(SHARED_BROWSER)).toBe(B);
  });

  it("deletes A's events, A's browser's anonymous ones and A's browser row; B's, B's browser's and the stranger's stay", async () => {
    const r = await erase(A);
    expect(await count("public.analytics_events WHERE user_id = $1", [A])).toBe(0);
    expect(await count("public.analytics_events WHERE visitor_id = $1", [A_PHONE])).toBe(0);
    expect(await count("public.analytics_events WHERE user_id = $1", [B])).toBe(1);
    expect(await count("public.analytics_events WHERE user_id IS NULL AND visitor_id = $1", [SHARED_BROWSER])).toBe(1);
    expect(await count("public.analytics_events WHERE visitor_id = $1", [STRANGER])).toBe(2);
    expect(await count("public.analytics_visitors WHERE visitor_id = $1", [A_PHONE])).toBe(0);
    expect(await count("public.analytics_visitors WHERE visitor_id IN ($1, $2)", [SHARED_BROWSER, STRANGER])).toBe(2);
    expect(r).toMatchObject({ analytics_events_deleted: 6, analytics_visitors_deleted: 1, analytics_actor_days_deleted: 2 });
    // The per-actor rollup: A's row and the phone's anonymous row go; the rest stay.
    expect(await count("public.analytics_daily_actors")).toBe(3);
    expect(await count("public.analytics_daily_actors WHERE user_id = $1 OR visitor_id = $2", [A, A_PHONE])).toBe(0);
  });

  it("deletes A's closure reads, and A's old mints, and unlinks A's mints of the last day so the limits still count them", async () => {
    const r = await erase(A);
    expect(await count("public.lifecycle_reads WHERE user_id = $1", [A])).toBe(0);
    expect(await count("public.lifecycle_reads WHERE user_id = $1", [B])).toBe(1);
    expect(await count("public.api_key_agent_mints WHERE user_id = $1", [A])).toBe(0);
    expect(await count("public.api_key_agent_mints WHERE user_id = $1", [NIL])).toBe(1);
    expect(await count("public.api_key_agent_mints WHERE mint_net = 'net-a' AND created_at > now() - interval '24 hours'")).toBe(2);
    expect(r).toMatchObject({ lifecycle_reads_deleted: 2, agent_mints_deleted: 1, agent_mints_unlinked: 1 });
  });

  it("round 2 review: an unlinked mint past its day goes at the next erase; one still counting stays", async () => {
    await pg.query(`INSERT INTO public.api_key_agent_mints (user_id, mint_net, created_at) VALUES
      ($1, 'net-old', now() - interval '5 days'), ($1, 'net-new', now() - interval '3 hours')`, [NIL]);
    await erase(B);
    expect(await count("public.api_key_agent_mints WHERE mint_net = 'net-old'")).toBe(0);
    expect(await count("public.api_key_agent_mints WHERE mint_net = 'net-new' AND user_id = $1", [NIL])).toBe(1);
    // B's own mint of the last hour is unlinked and still counted.
    expect(await count("public.api_key_agent_mints WHERE user_id = $1", [B])).toBe(0);
    expect(await count("public.api_key_agent_mints WHERE mint_net = 'net-a' AND created_at > now() - interval '24 hours'")).toBe(2);
  });

  it("round 2 review: the per-actor rollup is indexed by member and by browser for the erase", async () => {
    const { rows } = await pg.query<{ i: string }>("SELECT indexname AS i FROM pg_indexes WHERE tablename = 'analytics_daily_actors' ORDER BY 1");
    expect(rows.map((r) => r.i)).toEqual(expect.arrayContaining(["analytics_daily_actors_user", "analytics_daily_actors_visitor"]));
  });

  it("marks the days of the erased events changed, so the rollup rebuilds them (R2-8)", async () => {
    const days = (await pg.query<{ d: string }>(`SELECT DISTINCT (e.at AT TIME ZONE 'UTC')::date::text AS d FROM public.analytics_events e
      WHERE e.user_id = $1 OR (e.user_id IS NULL AND e.visitor_id = $2) ORDER BY 1`, [A, A_PHONE])).rows.map((r) => r.d);
    expect(days.length).toBeGreaterThan(0);
    await erase(A);
    const marked = (await pg.query<{ d: string }>("SELECT day::text AS d FROM public.analytics_rollup_days WHERE dirty_n > 0 ORDER BY 1")).rows.map((r) => r.d);
    expect(marked).toEqual(days);
    // An erase that finds no events marks nothing.
    await pg.exec("DELETE FROM public.analytics_rollup_days WHERE true;");
    await erase(A);
    expect(await count("public.analytics_rollup_days")).toBe(0);
  });

  it("keeps every earlier step: its keys are revoked and its plan cache row goes", async () => {
    await pg.query("INSERT INTO public.api_keys (id, key_hash, key_prefix, name, owner_email, user_id) VALUES (gen_random_uuid(), 'h-a', 'rbk_a', 'x', 'a@example.com', $1)", [A]);
    await pg.query("INSERT INTO public.pro_subscribers (email, stripe_customer_id, status, user_id) VALUES ('a-cache@example.com', NULL, 'inactive', $1)", [A]);
    const r = await erase(A);
    expect(r).toMatchObject({ keys_revoked: 1, pro_cache_rows_deleted: 1 });
    expect(await count("public.api_keys WHERE user_id = $1 AND revoked_at IS NULL", [A])).toBe(0);
  });

  it("a second erase finds nothing more, and an account with no record erases cleanly", async () => {
    await erase(A);
    expect(await erase(A)).toMatchObject({ analytics_events_deleted: 0, analytics_visitors_deleted: 0, lifecycle_reads_deleted: 0, agent_mints_deleted: 0, agent_mints_unlinked: 0 });
    expect(await erase("00000000-0000-4000-8000-0000000ac0ff")).toMatchObject({ analytics_events_deleted: 0 });
  });

  it("is the newest eraser, still a definer with a fixed search_path, refused to both client roles", async () => {
    expect(ERASERS[ERASERS.length - 1]).toBe(NEWEST);
    const { rows } = await pg.query<{ d: boolean; a: boolean; u: boolean; s: boolean; cfg: string[] }>(
      `SELECT p.prosecdef AS d, has_function_privilege('anon', p.oid, 'EXECUTE') AS a,
              has_function_privilege('authenticated', p.oid, 'EXECUTE') AS u, has_function_privilege('service_role', p.oid, 'EXECUTE') AS s,
              p.proconfig AS cfg
         FROM pg_proc p WHERE p.oid = 'public.account_erase_personal_data(uuid,text,boolean)'::regprocedure`);
    expect(rows[0]).toMatchObject({ d: true, a: false, u: false, s: true });
    expect(rows[0].cfg.some((c) => c.startsWith("search_path="))).toBe(true);
  });
});

describe("where the analytics tables are not there yet", () => {
  it("every eraser applies and the newest runs, skipping the activity steps", async () => {
    const bare = new PGlite();
    try {
      await bare.exec(`
        CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
        CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, created_at timestamptz NOT NULL DEFAULT now());
        CREATE TABLE public.api_keys (id uuid PRIMARY KEY, key_prefix text, name text, tier text);
        ${ERASER_STAND_INS.replace(/CREATE TABLE public\.(lifecycle_reads|api_key_agent_mints|analytics_daily_actors)[^;]*;/g, "")}`);
      for (const f of ERASERS) await bare.exec(readFileSync(resolve(DIR, f), "utf8"));
      const r = (await bare.query<{ r: Record<string, unknown> }>("SELECT public.account_erase_personal_data($1, 'x@example.com', false) AS r", [A])).rows[0].r;
      expect(r).toMatchObject({ analytics_events_deleted: 0, analytics_visitors_deleted: 0, lifecycle_reads_deleted: 0, agent_mints_unlinked: 0 });
    } finally {
      await bare.close();
    }
  });
});
