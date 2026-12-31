// @vitest-environment node
/**
 * A DELETED ACCOUNT TAKES THE JOB ALERTS ITS PROVEN ADDRESS SET UP (full debug
 * round D3, 2026-12-31; migration 20261231140000).
 *
 * WHAT WAS WRONG. The Privacy page says deleting the account erases its saved
 * searches and alerts. An alert by email (job_alerts) is keyed by the address,
 * with no foreign key to auth.users, and account_erase_personal_data never
 * named the table: every alert the address set up stayed after the account was
 * deleted, the address and its searches with it. get-account-data already
 * exports those rows as part of what a delete removes.
 *
 * WHAT HOLDS NOW (pglite, from Supabase's default grants, every migration that
 * defines the eraser applied in order onto the stand-ins the other eraser
 * tests use, plus job_alerts and job_alert_sent as 20261208100000 creates the
 * columns read here):
 *   - with a proven address, the eraser deletes every alert of that address,
 *     whatever its status, and the record of what each listed;
 *   - another address's alerts stay;
 *   - with an unproven address (anyone can sign up as someone else's), they
 *     stay;
 *   - the newest eraser is this one, still a definer, service_role only;
 *   - where job_alerts is absent, the eraser applies and runs.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ERASERS, ERASER_STAND_INS, MIGRATIONS_DIR as DIR } from "./accounts-r3/eraser-stand-ins";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const NEWEST = "20261231140000_a_deleted_account_takes_the_job_alerts_its_proven_address_set_up.sql";
const A = "00000000-0000-4000-8000-0000000d3a01";
const LEAVING = "leaving@example.com";
const STAYING = "staying@example.com";

const BASE = `
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
  CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.api_keys (id uuid PRIMARY KEY, key_prefix text, name text, tier text);
`;
// The columns 20261208100000 and 20261231081000 give job_alerts that this test reads or the eraser's self-check writes.
const JOB_ALERTS = `
  CREATE TABLE public.job_alerts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL CHECK (email = lower(email) AND email ~ '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$' AND length(email) <= 254),
    params jsonb NOT NULL DEFAULT '{}'::jsonb,
    alert_key text NOT NULL,
    label text NOT NULL,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'unsubscribed')),
    kind text NOT NULL DEFAULT 'job',
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE public.job_alert_sent (
    alert_id uuid NOT NULL REFERENCES public.job_alerts(id) ON DELETE CASCADE,
    posting_id text NOT NULL,
    sent_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (alert_id, posting_id)
  );
`;

let pg: PGlite;

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(BASE + ERASER_STAND_INS + JOB_ALERTS);
  for (const f of ERASERS) await pg.exec(readFileSync(resolve(DIR, f), "utf8"));
  // The newest again: a re-run is safe.
  await pg.exec(readFileSync(resolve(DIR, ERASERS[ERASERS.length - 1]), "utf8"));
}, 180_000);
afterAll(async () => { try { await pg.close(); } catch { /* best effort */ } });

const count = async (sql: string, params: unknown[] = []) => (await pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${sql}`, params)).rows[0].n;
const erase = async (email: string, proven: boolean) => (await pg.query<{ r: Record<string, unknown> }>(
  "SELECT public.account_erase_personal_data($1, $2, $3) AS r", [A, email, proven])).rows[0].r;

beforeEach(async () => {
  await pg.exec("DELETE FROM public.job_alert_sent WHERE true; DELETE FROM public.job_alerts WHERE true; DELETE FROM public.suppressed_emails WHERE true;");
  await pg.query(`INSERT INTO public.job_alerts (email, alert_key, label, status, kind) VALUES
    ($1, 'nurse|boston', 'Nurse in Boston', 'confirmed', 'job'),
    ($1, 'data|remote', 'Data, remote', 'pending', 'job'),
    ($1, 'old|search', 'Old search', 'unsubscribed', 'job'),
    ($2, 'nurse|boston', 'Nurse in Boston', 'confirmed', 'job')`, [LEAVING, STAYING]);
  await pg.query(`INSERT INTO public.job_alert_sent (alert_id, posting_id)
    SELECT id, 'gh:acme:1' FROM public.job_alerts WHERE status = 'confirmed'`);
});

describe("account_erase_personal_data takes the alerts its proven address set up", () => {
  it("deletes every alert of the proven address, whatever its status, and what each one listed", async () => {
    const r = await erase(LEAVING, true);
    expect(await count("public.job_alerts WHERE email = $1", [LEAVING]), "a deleted account's alerts stayed, address and searches with them").toBe(0);
    expect(r.job_alerts_deleted).toBe(3);
    expect(await count("public.job_alert_sent s JOIN public.job_alerts a ON a.id = s.alert_id WHERE a.email = $1", [LEAVING])).toBe(0);
    expect(await count("public.job_alert_sent")).toBe(1);
  });

  it("keeps another address's alert and its record", async () => {
    await erase(LEAVING, true);
    expect(await count("public.job_alerts WHERE email = $1", [STAYING])).toBe(1);
    expect(await count("public.job_alert_sent s JOIN public.job_alerts a ON a.id = s.alert_id WHERE a.email = $1", [STAYING])).toBe(1);
  });

  it("keeps the alerts of an address the account never proved: anyone can sign up as someone else's address", async () => {
    const r = await erase(LEAVING, false);
    expect(await count("public.job_alerts WHERE email = $1", [LEAVING])).toBe(3);
    expect(r.job_alerts_deleted).toBe(0);
  });

  it("still adds the do-not-mail entry and keeps every earlier answer", async () => {
    const r = await erase(LEAVING, true);
    expect(r).toMatchObject({ by_address: true, do_not_mail_added: true });
    expect(await count("public.suppressed_emails WHERE email = $1", [LEAVING])).toBe(1);
    expect(Object.keys(r)).toEqual(expect.arrayContaining(["keys_revoked", "analytics_events_deleted", "lifecycle_reads_deleted", "agent_mints_unlinked"]));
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

describe("where job_alerts is not there yet", () => {
  it("every eraser applies and the newest runs, skipping the alert step", async () => {
    const bare = new PGlite();
    try {
      await bare.exec(BASE + ERASER_STAND_INS);
      for (const f of ERASERS) await bare.exec(readFileSync(resolve(DIR, f), "utf8"));
      const r = (await bare.query<{ r: Record<string, unknown> }>("SELECT public.account_erase_personal_data($1, $2, true) AS r", [A, LEAVING])).rows[0].r;
      expect(r).toMatchObject({ job_alerts_deleted: 0, by_address: true });
    } finally {
      await bare.close();
    }
  });
});
