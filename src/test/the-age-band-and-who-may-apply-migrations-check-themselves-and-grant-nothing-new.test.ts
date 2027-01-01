// @vitest-environment node
/**
 * THE AGE-BAND AND WHO-MAY-APPLY MIGRATIONS CHECK THEMSELVES AND GRANT NOTHING NEW (board .104).
 *
 * 20261119100000 adds five nullable integer band columns to job_board_board_state; 20261119110000 adds
 * who_may_apply text and hiring_paths text[] to job_board_postings. Both are catalog-only ADD COLUMNs under a
 * five-second lock wait, outside a transaction, and both end in a DO block that raises unless every column
 * exists with its type and neither anon nor authenticated can touch it.
 *
 * Supabase's default privileges give anon and authenticated every privilege on a new table, so this runs in
 * PGlite from those defaults: the two tables are created the way Supabase creates them, and only the
 * migrations take the access away (the state table's whole grant; the postings table's SELECT, which the key
 * wall 20260827130000 revoked in production and a fresh database would still hold).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { migration } from "./helpers/agent-db";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const BANDS = "20261119100000_a_board_counts_the_listed_roles_its_window_left_out_by_age.sql";
const WHO = "20261119110000_a_federal_posting_keeps_who_may_apply.sql";
const BAND_COLS = ["aged_31_60", "aged_61_90", "aged_91_180", "aged_over_180", "aged_undated"];
/** The closing self-check of a migration: its last DO block. */
const selfCheck = (file: string) => { const sql = migration(file); return sql.slice(sql.lastIndexOf("DO $$")); };

let db: PGlite;
const one = async <T>(sql: string) => (await db.query<T>(sql)).rows[0];

beforeAll(async () => {
  db = new PGlite();
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;");
  await db.exec("ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;");
  await db.exec(`
    CREATE TABLE public.job_board_board_state (
      company_token text NOT NULL, source text, observed_on date NOT NULL DEFAULT current_date, observed_at timestamptz,
      live_count integer, stored_count integer, feed_total integer, state text, PRIMARY KEY (company_token, observed_on));
    ALTER TABLE public.job_board_board_state ENABLE ROW LEVEL SECURITY;
    CREATE TABLE public.job_board_postings (id text PRIMARY KEY, source text, company_token text, title text, closes_at timestamptz);
    INSERT INTO public.job_board_postings (id, source, company_token, title) VALUES ('usajobs:usajobs:1', 'usajobs', 'usajobs', 'Nurse');
  `);
  for (let i = 0; i < 2; i++) {
    await db.exec(migration(BANDS));
    await db.exec(migration(WHO));
  }
}, 120_000);
afterAll(async () => { await db?.close(); });

describe("the files are what the deploy rules ask", () => {
  for (const file of [BANDS, WHO]) {
    it(`${file.slice(0, 14)}: the reviewed header, a five-second lock wait, no transaction, and nothing but nullable ADD COLUMNs`, () => {
      const sql = migration(file);
      const lines = sql.split("\n");
      expect(lines.slice(0, 2)).toEqual(["-- lovable-cron-fallback-reviewed: no cron; adds nullable columns only (reviewed 2026-11-19).", "--"]);
      expect(sql).toContain("SET lock_timeout = '5s';");
      const code = sql.replace(/--[^\n]*/g, "");
      expect(code).not.toMatch(/\b(BEGIN|COMMIT)\s*;/i);
      expect(code).not.toMatch(/\bCREATE\s+(OR\s+REPLACE\s+)?(TABLE|VIEW|FUNCTION|MATERIALIZED)\b/i);
      for (const add of code.match(/ADD COLUMN[^;]*;/g) ?? []) expect(add, add).not.toMatch(/\b(DEFAULT|NOT NULL|CHECK|REFERENCES)\b/i);
      expect((code.match(/ADD COLUMN IF NOT EXISTS/g) ?? []).length).toBe(file === BANDS ? 5 : 2);
    });
  }
});

describe("the columns land with their types, re-runnably", () => {
  it("five integer bands on the state table, and who may apply as text and text[] on postings", async () => {
    const cols = (await db.query<{ column_name: string; data_type: string; udt_name: string; is_nullable: string }>(
      `SELECT column_name, data_type, udt_name, is_nullable FROM information_schema.columns
        WHERE table_schema = 'public' AND column_name IN ('${[...BAND_COLS, "who_may_apply", "hiring_paths"].join("','")}') ORDER BY column_name`)).rows;
    expect(Object.fromEntries(cols.map((c) => [c.column_name, [c.udt_name, c.is_nullable]]))).toEqual({
      aged_31_60: ["int4", "YES"], aged_61_90: ["int4", "YES"], aged_91_180: ["int4", "YES"], aged_over_180: ["int4", "YES"], aged_undated: ["int4", "YES"],
      who_may_apply: ["text", "YES"], hiring_paths: ["_text", "YES"],
    });
    expect(await one("SELECT who_may_apply, hiring_paths FROM public.job_board_postings")).toEqual({ who_may_apply: null, hiring_paths: null });
  });
});

describe("nothing new is granted, and the defaults are taken back", () => {
  it("anon and authenticated hold nothing on the state table, and the service role keeps it", async () => {
    for (const r of ["anon", "authenticated"]) {
      for (const p of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
        expect((await one<{ ok: boolean }>(`SELECT has_table_privilege('${r}', 'public.job_board_board_state', '${p}') AS ok`))!.ok, `${r} ${p}`).toBe(false);
      }
      for (const c of BAND_COLS) expect((await one<{ ok: boolean }>(`SELECT has_column_privilege('${r}', 'public.job_board_board_state', '${c}', 'SELECT') AS ok`))!.ok, `${r} ${c}`).toBe(false);
    }
    expect((await one<{ ok: boolean }>("SELECT has_table_privilege('service_role', 'public.job_board_board_state', 'INSERT') AS ok"))!.ok).toBe(true);
  });

  it("neither can read postings or either new column; the service role still can", async () => {
    for (const r of ["anon", "authenticated"]) {
      expect((await one<{ ok: boolean }>(`SELECT has_table_privilege('${r}', 'public.job_board_postings', 'SELECT') AS ok`))!.ok, r).toBe(false);
      for (const c of ["who_may_apply", "hiring_paths"]) expect((await one<{ ok: boolean }>(`SELECT has_column_privilege('${r}', 'public.job_board_postings', '${c}', 'SELECT') AS ok`))!.ok, `${r} ${c}`).toBe(false);
    }
    expect((await one<{ ok: boolean }>("SELECT has_column_privilege('service_role', 'public.job_board_postings', 'who_may_apply', 'SELECT') AS ok"))!.ok).toBe(true);
  });
});

describe("has teeth: each self-check raises on what it guards", () => {
  it("a band column authenticated can read stops 20261119100000", async () => {
    await db.exec("GRANT SELECT (aged_over_180) ON public.job_board_board_state TO authenticated;");
    await expect(db.exec(selfCheck(BANDS))).rejects.toThrow(/authenticated holds SELECT on job_board_board_state\.aged_over_180/);
    await db.exec("REVOKE SELECT (aged_over_180) ON public.job_board_board_state FROM authenticated;");
    await db.exec(selfCheck(BANDS));
  });

  it("table SELECT for anon on postings stops 20261119110000's check, and the file itself takes it back", async () => {
    await db.exec("GRANT SELECT ON public.job_board_postings TO anon;");
    await expect(db.exec(selfCheck(WHO))).rejects.toThrow(/anon can read job_board_postings\.who_may_apply/);
    await db.exec(migration(WHO));
    expect((await one<{ ok: boolean }>("SELECT has_table_privilege('anon', 'public.job_board_postings', 'SELECT') AS ok"))!.ok).toBe(false);
  });

  it("a missing column stops each", async () => {
    const fresh = new PGlite();
    try {
      await fresh.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;");
      await fresh.exec("CREATE TABLE public.job_board_board_state (company_token text); CREATE TABLE public.job_board_postings (id text);");
      await expect(fresh.exec(selfCheck(BANDS))).rejects.toThrow(/aged_31_60 is missing or not integer/);
      await expect(fresh.exec(selfCheck(WHO))).rejects.toThrow(/who_may_apply is missing or not text/);
    } finally { await fresh.close(); }
  });
});
