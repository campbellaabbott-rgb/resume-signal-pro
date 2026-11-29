// @vitest-environment node
/**
 * A FREE ACCOUNT CANNOT LIFT ITS OWN TRACKER CAP (bug round of 2026-11-19,
 * lane db-guards: S8-103).
 *
 * WHAT WAS WRONG. The tracker holds at most 2,000 rows a member added
 * (20261009131000, 20261009134200): owner_row_cap counts the rows whose
 * written_by is not 'service', so the agent's tracker mirror does not use
 * up the member's room. written_by was stamped on INSERT only, and the
 * member holds UPDATE on every column with a policy that checks only that
 * the row is theirs. So a free account could save 2,000 rows, PATCH them to
 * written_by 'service', save 2,000 more, and repeat: storage without limit
 * for one account.
 *
 * WHAT HOLDS NOW (20261121141000): a BEFORE UPDATE OF written_by trigger
 * keeps the old value unless the caller is the service role.
 *
 * WHAT THIS FILE HOLDS, in a real Postgres (pglite) started from Supabase's
 * default grants, with auth.uid() and auth.role() read from the request
 * claims as Supabase's are, the tracker's grants and row policies as
 * 20260704160023 writes them, the two cap migrations, then this lane's
 * (whose self-check runs on a row that exists). The member's calls are made
 * as PostgREST makes them, under SET ROLE authenticated:
 *   - at 2,000 rows, a PATCH of every row to 'service' leaves them the
 *     member's, and the 2,001st save is still refused;
 *   - the member's other edits go through and keep who wrote the row;
 *   - an upsert's update arm cannot restamp a row either;
 *   - the service role (the agent's mirror) still can;
 *   - a stranger (anon) is refused the table, which its members still read;
 *   - TEETH: with the cap migrations alone, the same PATCH lets the
 *     2,001st save in, and anon's read answers no row instead of a refusal.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { sqlCodeOf } from "./helpers/strip-comments";
import { SUPABASE_DEFAULTS } from "./helpers/supabase-defaults";

// PGLITE BOOTS A POSTGRES, AND 2,000 ROWS GO THROUGH THE CAP TRIGGER.
vi.setConfig({ hookTimeout: 180_000, testTimeout: 60_000 });

const MIG = resolve(__dirname, "../../supabase/migrations");
const FILES = readdirSync(MIG).filter((f) => f.endsWith(".sql")).sort();
const read = (f: string) => readFileSync(resolve(MIG, f), "utf8");
/** Every file from 20261009131000 on that defines the cap or the closure-date guard, as the cap's own test applies them. */
const CAP_FILES = FILES.filter((f) => f >= "20261009131000"
  && /FUNCTION\s+(?:public\.)?(owner_row_cap|user_applications_served_posting_undated|undate_served_tracker_rows)\s*\(/i.test(sqlCodeOf(read(f))));
/** Found by its title, so the stamp the integrator gives it does not matter. */
const FIX_FILE = FILES.find((f) => f.endsWith("_an_owner_cannot_restamp_a_tracked_row_as_the_services.sql"));
/** The tracker's grants and its four row policies, as 20260704160023 writes them. */
const TRACKER_ACL = (() => {
  const f = FILES.find((x) => x.startsWith("20260704160023_"));
  const m = f && /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.user_applications TO authenticated;[\s\S]*?CREATE POLICY "users delete own applications"[\s\S]*?;/.exec(sqlCodeOf(read(f)));
  if (!m) throw new Error("the tracker's grants and policies were not found in 20260704160023");
  return m[0];
})();

const U1 = "00000000-0000-4000-8000-0000000000c1";
const SEEDED = "00000000-0000-4000-8000-0000000000c2";

const STAND_INS = `
  ${SUPABASE_DEFAULTS}
  CREATE SCHEMA auth;
  GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
    SELECT coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
  CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
    SELECT coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'))::text $$;
  CREATE TABLE public.user_applications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, company text NOT NULL DEFAULT '', role text NOT NULL DEFAULT '',
    label text, location text, status text, job_id text, apply_url text, job_posting text, fit_missing jsonb, kit jsonb,
    posting_closed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
  CREATE UNIQUE INDEX user_applications_user_job_uniq ON public.user_applications (user_id, job_id);
  CREATE TABLE public.user_scans (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, resume_text text);
  CREATE TABLE public.agent_learned_answers (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id uuid NOT NULL, question_key text NOT NULL,
    question_label text NOT NULL DEFAULT '', answer_kind text NOT NULL DEFAULT 'fill', answer_value text NOT NULL DEFAULT '',
    UNIQUE (user_id, question_key));
  CREATE TABLE public.shortlist_candidates (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, file_name text);
  CREATE TABLE public.agent_submissions (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id uuid, posting_id text, status text);
  CREATE TABLE public.job_board_postings (
    id text PRIMARY KEY, company_token text, title text, posted_at timestamptz, first_seen timestamptz, missing_since timestamptz);
  CREATE TABLE public.job_board_closures (
    posting_id text NOT NULL, closed_at timestamptz NOT NULL, posted_at timestamptz, first_seen timestamptz,
    company_token text, title text, absence_basis text, superseded boolean NOT NULL DEFAULT false, suspect boolean NOT NULL DEFAULT false);
`;

const OPEN: PGlite[] = [];
afterAll(async () => { for (const db of OPEN) { try { await db.close(); } catch { /* best effort */ } } });

/** The request claims PostgREST sets, and the role it switches to. `owner` sets the claims and stays the table's owner. */
async function as(db: PGlite, role: "authenticated" | "service_role" | "owner", uid: string | null = null) {
  await db.exec("RESET ROLE");
  const claim = role === "owner" ? "authenticated" : role;
  await db.query(
    "SELECT set_config('request.jwt.claims', $1, false), set_config('request.jwt.claim.role', $2, false), set_config('request.jwt.claim.sub', $3, false)",
    [JSON.stringify(uid ? { role: claim, sub: uid } : { role: claim }), claim, uid ?? ""],
  );
  if (role !== "owner") await db.exec(`SET ROLE ${role}`);
}

async function boot(withFix: boolean): Promise<PGlite> {
  const db = new PGlite();
  OPEN.push(db);
  await db.exec(STAND_INS);
  await db.exec(TRACKER_ACL);
  for (const f of CAP_FILES) await db.exec(read(f));
  if (withFix) {
    expect(FIX_FILE, "this lane's migration is missing").toBeDefined();
    // A row of the agent's mirror already there, for the migration's own check to exercise.
    await as(db, "service_role");
    await db.exec(`INSERT INTO public.user_applications (user_id, company, job_id) VALUES ('${SEEDED}', 'Mirror', 'gh:mirror:1')`);
    await db.exec("RESET ROLE");
    const sql = read(FIX_FILE!);
    await db.exec(sql);
    await db.exec(sql); // safe to re-run
  }
  await db.exec("RESET ROLE");
  return db;
}

/** The member's own 2,000 rows. Written with the member's claims by the table's owner, so the 2,000 cap checks skip row security; every call after this is the member's own. */
async function fill(db: PGlite) {
  await as(db, "service_role");
  await db.exec(`DELETE FROM public.user_applications WHERE user_id = '${U1}'`);
  await as(db, "owner", U1);
  await db.exec(`INSERT INTO public.user_applications (user_id, company, job_id) SELECT '${U1}', 'Mine', 'gh:mine:' || g FROM generate_series(1, 2000) g`);
  await as(db, "authenticated", U1);
}

const one = (db: PGlite, job: string) =>
  db.exec(`INSERT INTO public.user_applications (user_id, company, job_id) VALUES ('${U1}', 'Mine', '${job}')`);
const writers = async (db: PGlite) =>
  (await db.query<{ written_by: string | null; n: number }>(
    `SELECT written_by, count(*)::int AS n FROM public.user_applications WHERE user_id = '${U1}' GROUP BY 1 ORDER BY 1`,
  )).rows;

describe("with the keeper, the cap holds", () => {
  let db: PGlite;
  beforeAll(async () => { db = await boot(true); });
  afterAll(async () => { await db.exec("RESET ROLE"); });

  it("the migration's own check ran on the mirror's row and left it as it was", async () => {
    await as(db, "service_role");
    const r = await db.query<{ written_by: string }>(`SELECT written_by FROM public.user_applications WHERE user_id = '${SEEDED}'`);
    expect(r.rows).toEqual([{ written_by: "service" }]);
  });

  it("at 2,000 rows, a PATCH of every row to 'service' leaves them the member's, and the 2,001st save is still refused", async () => {
    await fill(db);
    await expect(one(db, "gh:mine:over")).rejects.toThrow(/most it can/);
    const patched = await db.query(`UPDATE public.user_applications SET written_by = 'service' WHERE user_id = '${U1}'`);
    expect(patched.affectedRows, "the member's PATCH reached no row: the policy, not the keeper, stopped it").toBe(2000);
    expect(await writers(db)).toEqual([{ written_by: "client", n: 2000 }]);
    await expect(one(db, "gh:mine:over")).rejects.toThrow(/most it can/);
  });

  it("the member's other edits go through and keep who wrote the row", async () => {
    await fill(db);
    await db.exec(`UPDATE public.user_applications SET status = 'interviewing', written_by = 'service' WHERE user_id = '${U1}' AND job_id = 'gh:mine:7'`);
    const r = await db.query<{ status: string; written_by: string }>(`SELECT status, written_by FROM public.user_applications WHERE user_id = '${U1}' AND job_id = 'gh:mine:7'`);
    expect(r.rows).toEqual([{ status: "interviewing", written_by: "client" }]);
  });

  it("an upsert's update arm cannot restamp a row either", async () => {
    await fill(db);
    await db.exec(`INSERT INTO public.user_applications (user_id, company, job_id) VALUES ('${U1}', 'Mine', 'gh:mine:9')
                   ON CONFLICT (user_id, job_id) DO UPDATE SET written_by = 'service', status = 'offer'`);
    const r = await db.query<{ status: string; written_by: string }>(`SELECT status, written_by FROM public.user_applications WHERE user_id = '${U1}' AND job_id = 'gh:mine:9'`);
    expect(r.rows).toEqual([{ status: "offer", written_by: "client" }]);
    await expect(one(db, "gh:mine:over")).rejects.toThrow(/most it can/);
  });

  it("the service role, which writes the agent's mirror, can still mark a row as its own", async () => {
    await fill(db);
    await as(db, "service_role");
    await db.exec(`UPDATE public.user_applications SET written_by = 'service' WHERE user_id = '${U1}' AND job_id = 'gh:mine:1'`);
    expect(await writers(db)).toEqual([{ written_by: "client", n: 1999 }, { written_by: "service", n: 1 }]);
  });

  it("a stranger's read or write of the tracker is refused, and its members still read their own rows", async () => {
    await fill(db);
    await db.exec("RESET ROLE");
    await db.exec("SET ROLE anon");
    try {
      await expect(db.query("SELECT id FROM public.user_applications LIMIT 1")).rejects.toThrow(/permission denied/);
      await expect(db.exec(`INSERT INTO public.user_applications (user_id, company, job_id) VALUES ('${U1}', 'Stranger', 'gh:anon:1')`)).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("RESET ROLE");
    }
    await as(db, "authenticated", U1);
    const mine = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM public.user_applications");
    expect(mine.rows[0].n).toBe(2000);
    await db.exec("RESET ROLE");
  });

  it("the keeper is a trigger no client role can call, and runs with its caller's rights", async () => {
    await db.exec("RESET ROLE");
    const r = await db.query<Record<string, boolean>>(`
      SELECT has_function_privilege('anon', 'public.user_applications_written_by_kept()', 'EXECUTE') AS anon,
             has_function_privilege('authenticated', 'public.user_applications_written_by_kept()', 'EXECUTE') AS auth,
             (SELECT prosecdef FROM pg_proc WHERE oid = 'public.user_applications_written_by_kept()'::regprocedure) AS definer`);
    expect(r.rows[0]).toEqual({ anon: false, auth: false, definer: false });
  });
});

describe("the check has teeth", () => {
  it("TEETH: with the cap migrations alone, the member's PATCH to 'service' lets the 2,001st save in", async () => {
    const db = await boot(false);
    await fill(db);
    await expect(one(db, "gh:mine:over")).rejects.toThrow(/most it can/);
    await db.exec(`UPDATE public.user_applications SET written_by = 'service' WHERE user_id = '${U1}'`);
    expect(await writers(db), "the cap migrations now keep written_by themselves -- RE-ANCHOR this tooth").toEqual([{ written_by: "service", n: 2000 }]);
    await one(db, "gh:mine:over");
    await db.exec("RESET ROLE");
    const n = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.user_applications WHERE user_id = '${U1}'`);
    expect(n.rows[0].n).toBe(2001);
  });

  it("TEETH: with the cap migrations alone, a stranger's read of the tracker is answered with no row, not refused", async () => {
    const db = await boot(false);
    await fill(db);
    await db.exec("RESET ROLE");
    await db.exec("SET ROLE anon");
    try {
      const r = await db.query("SELECT id FROM public.user_applications LIMIT 1");
      expect(r.rows, "anon holds nothing on main's tracker now -- RE-ANCHOR this tooth").toEqual([]);
    } finally {
      await db.exec("RESET ROLE");
    }
  });
});
