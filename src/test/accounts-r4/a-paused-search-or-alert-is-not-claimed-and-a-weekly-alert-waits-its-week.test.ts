// @vitest-environment node
/**
 * ACCOUNTS ROUND 4, THE DATABASE (20261230130000), in pglite from Supabase's
 * default grants over the tables' own migrations:
 *  - a saved search paused into the future is not claimed by the digest; one
 *    whose pause has passed is; the claim's order and stamps are unchanged;
 *  - an email alert paused is not claimed; a weekly alert is not due two days
 *    after its last mail and is a week after; a daily one keeps its 20 hours;
 *  - a member writes the pause on their own search and on no one else's, and
 *    still cannot write the digest's stamps; anon writes nothing;
 *  - job_alerts stays closed to anon and authenticated, the claims stay
 *    service-role only; the file checks itself and runs twice.
 */
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrationText } from "../helpers/mail-lists-db";
import { SUPABASE_DEFAULTS } from "../helpers/supabase-defaults";

const OWNER = "00000000-0000-4000-8000-0000000c0a01";
const OTHER = "00000000-0000-4000-8000-0000000c0a02";
const PREFIX = "20261230130000_";
let db: PGlite;

async function as(role: "anon" | "authenticated" | "service_role", sql: string, params: unknown[] = []) {
  await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [role === "authenticated" ? OWNER : ""]);
  await db.exec(`SET ROLE ${role}`);
  try { return await db.query<Record<string, unknown>>(sql, params); } finally { await db.exec("RESET ROLE"); }
}
const refused = async (role: "anon" | "authenticated", sql: string, params: unknown[] = []) => {
  try { await as(role, sql, params); return null; } catch (e) { return String((e as Error).message); }
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    ${SUPABASE_DEFAULTS}
    CREATE SCHEMA auth;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
    INSERT INTO auth.users VALUES ('${OWNER}'), ('${OTHER}');
    CREATE TABLE public.user_applications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid);
    CREATE TABLE public.agent_mandates (user_id uuid PRIMARY KEY, email text, email_opt_in boolean NOT NULL DEFAULT false, email_last_sent_at timestamptz);
  `);
  await db.exec(migrationText("20260711152606_"));
  await db.exec(`
    ALTER TABLE public.user_job_searches
      ADD COLUMN digest_opt_in boolean NOT NULL DEFAULT false,
      ADD COLUMN digest_last_sent_at timestamptz,
      ADD COLUMN fit_threshold integer NOT NULL DEFAULT 0,
      ADD COLUMN digest_cadence text NOT NULL DEFAULT 'weekly',
      ADD COLUMN locale text;
  `);
  await db.exec(migrationText("20261009144000_"));
  await db.exec(migrationText("20261112162000_"));
  await db.exec(migrationText("20261208100000_"));
  await db.exec(migrationText("20261212100000_"));
  await db.exec(migrationText(PREFIX));
}, 90_000);
afterAll(async () => { await db?.close(); });

const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const ahead = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

describe("the saved-search claim", () => {
  it("skips a search paused into the future and claims one whose pause has passed", async () => {
    await db.exec("DELETE FROM public.user_job_searches");
    await db.query(`INSERT INTO public.user_job_searches (user_id, name, digest_opt_in, digest_cadence, digest_last_sent_at, digest_paused_until) VALUES
      ($1, 'paused', true, 'daily', $2, $3), ($1, 'was paused', true, 'daily', $2, $4), ($1, 'never paused', true, 'daily', NULL, NULL), ($1, 'off', false, 'daily', NULL, NULL)`,
      [OWNER, ago(48), ahead(24 * 7), ago(1)]);
    const r = await as("service_role", "SELECT sd_name FROM public.search_digest_claim_batch(10)");
    expect(r.rows.map((x) => x.sd_name).sort()).toEqual(["never paused", "was paused"]);
    const paused = await db.query<{ digest_attempted_at: string | null }>("SELECT digest_attempted_at FROM public.user_job_searches WHERE name = 'paused'");
    expect(paused.rows[0].digest_attempted_at).toBeNull();
  });
});

describe("the email-alert claim", () => {
  it("skips a paused alert, holds a weekly one inside its week, and keeps the daily rhythm", async () => {
    await db.exec("DELETE FROM public.job_alerts");
    const ins = (email: string, cadence: string, sent: string | null, paused: string | null) => db.query(
      `INSERT INTO public.job_alerts (email, alert_key, label, status, cadence, last_sent_at, paused_until) VALUES ($1, 'q=x', 'x', 'confirmed', $2, $3, $4)`,
      [email, cadence, sent, paused]);
    await ins("paused@example.com", "daily", ago(48), ahead(48));
    await ins("weekly-2d@example.com", "weekly", ago(48), null);
    await ins("weekly-7d@example.com", "weekly", ago(24 * 7), null);
    await ins("daily-21h@example.com", "daily", ago(21), null);
    await ins("daily-10h@example.com", "daily", ago(10), null);
    await ins("pause-over@example.com", "daily", ago(48), ago(2));
    const r = await as("service_role", "SELECT ja_email FROM public.job_alert_claim_batch(50)");
    expect(r.rows.map((x) => x.ja_email).sort()).toEqual(["daily-21h@example.com", "pause-over@example.com", "weekly-7d@example.com"]);
  });

  it("every existing alert keeps the daily rhythm, and a rhythm the check does not know is refused", async () => {
    const d = await db.query<{ column_default: string }>("SELECT column_default FROM information_schema.columns WHERE table_name = 'job_alerts' AND column_name = 'cadence'");
    expect(d.rows[0].column_default).toMatch(/daily/);
    await expect(db.query(`INSERT INTO public.job_alerts (email, alert_key, label, cadence) VALUES ('a@example.com', 'k', 'l', 'hourly')`)).rejects.toThrow(/job_alerts_cadence_known/);
  });
});

describe("who may write what", () => {
  it("a member pauses their own search, not another's, and still cannot write the digest's stamps", async () => {
    await db.exec("DELETE FROM public.user_job_searches");
    await db.query(`INSERT INTO public.user_job_searches (user_id, name) VALUES ($1, 'mine'), ($2, 'theirs')`, [OWNER, OTHER]);
    await as("authenticated", "UPDATE public.user_job_searches SET digest_paused_until = now() + interval '14 days'");
    const r = await db.query<{ name: string; p: boolean }>("SELECT name, digest_paused_until IS NOT NULL AS p FROM public.user_job_searches ORDER BY name");
    expect(r.rows).toEqual([{ name: "mine", p: true }, { name: "theirs", p: false }]);
    expect(await refused("authenticated", "UPDATE public.user_job_searches SET digest_attempted_at = NULL")).toMatch(/permission denied/);
    expect(await refused("anon", "UPDATE public.user_job_searches SET digest_paused_until = NULL")).toMatch(/permission denied/);
  });

  it("job_alerts and both claims stay closed to the browser roles", async () => {
    for (const role of ["anon", "authenticated"] as const) {
      expect(await refused(role, "SELECT paused_until, cadence FROM public.job_alerts")).toMatch(/permission denied/);
      expect(await refused(role, "UPDATE public.job_alerts SET paused_until = NULL")).toMatch(/permission denied/);
      expect(await refused(role, "SELECT * FROM public.job_alert_claim_batch(1)")).toMatch(/permission denied/);
      expect(await refused(role, "SELECT * FROM public.search_digest_claim_batch(1)")).toMatch(/permission denied/);
    }
  });
});

describe("the file", () => {
  it("starts with the reviewed-cron line, names nothing the runner refuses, and runs twice", async () => {
    const sql = migrationText(PREFIX);
    expect(sql.split("\n")[0]).toMatch(/^-- lovable-cron-fallback-reviewed: /);
    expect(sql).not.toMatch(/vault|secret|decrypted|cron\.schedule/i);
    await expect(db.exec(sql)).resolves.toBeTruthy();
  });
});
