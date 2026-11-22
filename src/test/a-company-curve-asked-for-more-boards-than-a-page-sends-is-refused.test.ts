// @vitest-environment node
/**
 * A COMPANY CURVE ASKED FOR MORE BOARDS THAN A PAGE SENDS IS REFUSED (S10-036).
 *
 * get_company_fill_curve(text[]) is granted to anon because every board page
 * calls it, and it took any number of boards: a 25-second definer read over
 * the closure ledger that a stranger holding the publishable key could start
 * for thousands of boards at once. The pages ask for 12, then 24 at a time,
 * and at most 60 (Explore). On pglite, main's live definition
 * (20261112192000) first, then this lane's two files (20261121150900, the
 * cap; 20261121151000, the curve re-issued through it):
 *
 *   main answers anon's call for 61 boards with 61 rows (the defect);
 *   now anon's and a signed-in reader's 61 are refused with 22023 before any
 *   board is read, 60 and 24 answer, the service role's 61 answers, and a
 *   definer reader that hands the curve 200 boards of its own choosing (as
 *   get_actively_hiring_companies does, which anon may call) still answers;
 *   every board's row is the row main computed, and the body is main's with
 *   exactly its two reads of p_tokens passed through the cap.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { liveDefinitionOf } from "./helpers/live-sql";
import { definitionOf, migFile, migFiles } from "./helpers/fixed-clock-sql";
import { SUPABASE_DEFAULTS } from "./helpers/supabase-defaults";

vi.setConfig({ hookTimeout: 240_000, testTimeout: 120_000 });

const file = (prefix: string) => {
  const f = migFiles().find((x) => x.startsWith(prefix));
  if (!f) throw new Error(`no migration ${prefix}`);
  return f;
};
const MAIN = file("20261112192000_");
const CAP = file("20261121150900_");
const FIX = file("20261121151000_");

const SCHEMA = `
  SET TIME ZONE 'UTC';
  ${SUPABASE_DEFAULTS}
  CREATE TABLE public.job_board_postings (
    id text PRIMARY KEY, source text, company_token text, category text NOT NULL DEFAULT 'other',
    title text, location text, region_code text,
    posted_at timestamptz, effective_posted timestamptz, first_seen timestamptz NOT NULL DEFAULT now(),
    last_seen timestamptz, missing_since timestamptz);
  CREATE TABLE public.job_board_closures (
    posting_id text, source text, company_token text, category text NOT NULL DEFAULT '', title text,
    first_seen timestamptz, posted_at timestamptz, closed_at timestamptz NOT NULL DEFAULT now(),
    superseded boolean NOT NULL DEFAULT false, suspect boolean, batch_live_before integer, absence_basis text);
  CREATE TABLE public.job_board_exits (
    event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, posting_id text, source text,
    company_token text, category text NOT NULL DEFAULT 'other', exit_reason text NOT NULL,
    days_on_board numeric, exited_at timestamptz NOT NULL DEFAULT now(), posted_at timestamptz);
  CREATE TABLE public.job_board_company_snapshots (
    company_token text, snapshot_date date, open_roles integer, PRIMARY KEY (company_token, snapshot_date));
  CREATE TABLE public.job_board_board_observability (
    company_token text PRIMARY KEY,
    bucket text NOT NULL CHECK (bucket IN ('full_read','lap_proven','lap_pending','unprovable','unobserved')),
    lap_w0 timestamptz, as_of timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.job_board_board_watch (
    company_token text PRIMARY KEY, first_observed_on date NOT NULL, first_observed_basis text NOT NULL,
    is_censored boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.job_board_board_state (
    company_token text NOT NULL, observed_on date NOT NULL DEFAULT current_date, source text NOT NULL DEFAULT '',
    observed_at timestamptz NOT NULL DEFAULT now(), live_count integer, stored_count integer, feed_total integer,
    state text NOT NULL DEFAULT 'ok', PRIMARY KEY (company_token, observed_on));
  CREATE OR REPLACE ${liveDefinitionOf("normalize_close_title").body}
$$;
`;

/** Two watched boards with closures, re-lists and live roles, so a row is a real computation. */
const FIXTURE = ["R", "M"].map((tok) => `
  INSERT INTO public.job_board_company_snapshots VALUES ('${tok}', current_date - 30, 300);
  INSERT INTO public.job_board_board_observability (company_token, bucket) VALUES ('${tok}', 'full_read');
  INSERT INTO public.job_board_board_watch (company_token, first_observed_on, first_observed_basis) VALUES ('${tok}', current_date - 80, 'company_snapshot');
  INSERT INTO public.job_board_closures (posting_id, source, company_token, category, posted_at, first_seen, closed_at, superseded, batch_live_before, absence_basis)
  SELECT '${tok}:c' || g, 'greenhouse', '${tok}', 'engineering', now() - make_interval(days => 25 + g % 5), now() - make_interval(days => 25 + g % 5),
         now() - make_interval(days => 2 + g % 20), g % 7 = 0, 5000, 'full_read'
  FROM generate_series(1, ${tok === "R" ? 30 : 90}) g;
  INSERT INTO public.job_board_postings (id, source, company_token, category, posted_at, effective_posted, first_seen, last_seen)
  SELECT '${tok}:p' || g, 'greenhouse', '${tok}', 'engineering', now() - make_interval(days => 20 + g % 9), now() - make_interval(days => 20 + g % 9),
         now() - make_interval(days => 20 + g % 9), now()
  FROM generate_series(1, 40) g;`).join("\n");

const boards = (n: number, at = 1) => Array.from({ length: n }, (_, i) => `board-${at + i}`);
const arr = (toks: string[]) => `ARRAY[${toks.map((t) => `'${t}'`).join(", ")}]::text[]`;

type Row = Record<string, unknown>;
let db: PGlite;
let mainAnon61 = -1;
const mainRows: Record<string, Row> = {};

/** The curve, called the way PostgREST calls it, as a role. */
async function asRole(role: string, tokens: string[]): Promise<Row[]> {
  await db.exec(`SET ROLE ${role}`);
  try {
    return (await db.query<Row>(`SELECT * FROM public.get_company_fill_curve(${arr(tokens)})`)).rows;
  } finally {
    await db.exec("RESET ROLE");
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SCHEMA);
  await db.exec(FIXTURE);
  await db.exec(migFile(file("20261012120000_")));
  await db.exec(migFile(MAIN));
  mainAnon61 = (await asRole("anon", boards(61))).length;
  for (const t of ["R", "M"]) mainRows[t] = (await asRole("anon", [t]))[0];
  await db.exec(migFile(CAP));
  await db.exec(migFile(FIX));
  // A stand-in for get_actively_hiring_companies: a definer reader anon may
  // call, which picks its own boards and hands them to the curve.
  await db.exec(`
    CREATE FUNCTION public.a_reader_that_picks_its_own_boards() RETURNS bigint
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
      SELECT count(*) FROM public.get_company_fill_curve(ARRAY(SELECT 'pick-' || g FROM generate_series(1, 200) g))
    $fn$;
    GRANT EXECUTE ON FUNCTION public.a_reader_that_picks_its_own_boards() TO anon;`);
});

afterAll(async () => { try { await db.close(); } catch { /* best effort */ } });

describe("main's curve (the positive control)", () => {
  it("answers anon's call for 61 boards with 61 rows", () => {
    expect(mainAnon61).toBe(61);
    expect(Number(mainRows.R.open_roles)).toBeGreaterThan(0);
  });
});

describe("the curve now", () => {
  it("refuses anon's call for 61 boards with 22023, saying how many it answers", async () => {
    await expect(asRole("anon", boards(61))).rejects.toMatchObject({ code: "22023" });
    await expect(asRole("anon", boards(61))).rejects.toThrow(/at most 60 boards a call; this call asked for 61/);
  });

  it("refuses a signed-in reader's call for 61 boards too", async () => {
    await expect(asRole("authenticated", boards(61))).rejects.toMatchObject({ code: "22023" });
  });

  it("answers what the pages send: 12, 24 and Explore's 60", async () => {
    expect(await asRole("anon", boards(12))).toHaveLength(12);
    expect(await asRole("anon", boards(24))).toHaveLength(24);
    expect(await asRole("anon", boards(60))).toHaveLength(60);
  });

  it("answers the service role's 61, as agent-mcp and agent-runner call it", async () => {
    expect(await asRole("service_role", boards(61))).toHaveLength(61);
  });

  it("answers a definer reader that hands it 200 boards of its own choosing, called by anon", async () => {
    await db.exec("SET ROLE anon");
    try {
      const r = await db.query<{ n: number }>("SELECT public.a_reader_that_picks_its_own_boards() AS n");
      expect(Number(r.rows[0].n)).toBe(200);
    } finally {
      await db.exec("RESET ROLE");
    }
  });

  it("computes every board's row exactly as main did", async () => {
    for (const t of ["R", "M"]) expect((await asRole("anon", [t]))[0]).toEqual(mainRows[t]);
  });

  it("is main's body with exactly its two reads of p_tokens passed through the cap", () => {
    const cap = "public.fill_curve_tokens_within_cap(p_tokens, current_setting('role', true), current_query())";
    const was = definitionOf(migFile(MAIN), "get_company_fill_curve");
    const now = definitionOf(migFile(FIX), "get_company_fill_curve");
    expect(now.split(cap)).toHaveLength(3);
    expect(now.split(cap).join("p_tokens")).toBe(was);
  });

  it("keeps the page roles' grant and gives the cap none", async () => {
    const r = (await db.query<{ anon: boolean; auth: boolean; cap_anon: boolean; cap_auth: boolean }>(`
      SELECT has_function_privilege('anon', 'public.get_company_fill_curve(text[])', 'EXECUTE') AS anon,
             has_function_privilege('authenticated', 'public.get_company_fill_curve(text[])', 'EXECUTE') AS auth,
             has_function_privilege('anon', 'public.fill_curve_tokens_within_cap(text[],text,text)', 'EXECUTE') AS cap_anon,
             has_function_privilege('authenticated', 'public.fill_curve_tokens_within_cap(text[],text,text)', 'EXECUTE') AS cap_auth`)).rows[0];
    expect(r).toEqual({ anon: true, auth: true, cap_anon: false, cap_auth: false });
  });

  it("applies twice without change", async () => {
    await db.exec(migFile(CAP));
    await db.exec(migFile(FIX));
    const d = (await db.query<{ d: string }>(`SELECT obj_description('public.get_company_fill_curve(text[])'::regprocedure, 'pg_proc') AS d`)).rows[0].d;
    expect(d.split("TOKEN CAP (20261121151000)")).toHaveLength(2);
    await expect(asRole("anon", boards(61))).rejects.toMatchObject({ code: "22023" });
  });
});
