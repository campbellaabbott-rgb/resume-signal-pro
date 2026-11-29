// @vitest-environment node
/**
 * AN OVERLAPPING WAGE LOAD IS REFUSED, NOT SWAPPED (bug round of 2026-11-19,
 * lane db-guards: S10-124).
 *
 * WHAT WAS WRONG. The H-1B wage cells a seeker reads beside an employer are
 * loaded in chunks that STAGE under one run stamp; the run's last chunk
 * replaces the served period from that stage (20260925150412). The swap in
 * the live writer (20260926143012) then cleared every stage row stamped at
 * or before its own, so a newer run's swap wiped an older run that was still
 * sending, and the older run's last chunk swapped in only what it staged
 * after that: part of a period, served as the whole of it, with the
 * employers it lost answering no row. No lock held two loads apart and
 * nothing judged the size of what was swapped in.
 *
 * WHAT HOLDS NOW (20261121143000), in a real Postgres (pglite) started from
 * Supabase's default grants, replaying the wage lane's migrations and
 * driving the chunk plan the deploy builds (planLcaChunks):
 *   - a newer run's swap leaves an older run's staged chunks, so the older
 *     run's swap serves its whole period;
 *   - a run that lost chunks is REFUSED when it would swap under half the
 *     cells served for the same fiscal year (the Department's file is
 *     cumulative within a year), and the served period stays whole;
 *   - the first file of a new fiscal year, smaller by nature, is swapped in;
 *   - every call holds the one load lock until its transaction ends;
 *   - a run that stopped staging an hour ago is cleared by the next swap,
 *     and one still sending is not;
 *   - the empty-stage refusal of 20260925150412 still holds.
 * TEETH: the live writer before this lane, over the same calls, serves part
 * of a period after the overlap, swaps the short run in, holds no lock, and
 * wipes the run still sending.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { planLcaChunks } from "../../supabase/functions/layoff-filings/lca-cells";
import type { LcaCell } from "../../supabase/functions/layoff-filings/lca-cells";
import { SUPABASE_DEFAULTS } from "./helpers/supabase-defaults";

// PGLITE BOOTS A POSTGRES AND REPLAYS A MIGRATION LANE, SO ITS HOOK IS NOT A UNIT TEST.
vi.setConfig({ hookTimeout: 120_000, testTimeout: 30_000 });

const MIG = resolve(__dirname, "../../supabase/migrations");
const FILES = readdirSync(MIG).filter((f) => f.endsWith(".sql")).sort();
const byStamp = (stamp: string) => {
  const f = FILES.find((x) => x.startsWith(`${stamp}_`));
  if (!f) throw new Error(`no migration ${stamp}_*.sql`);
  return readFileSync(resolve(MIG, f), "utf8");
};
/** Found by its title, so the stamp the integrator gives it does not matter. */
const byTitle = (title: string) => {
  const f = FILES.find((x) => x.endsWith(`_${title}.sql`));
  if (!f) throw new Error(`no migration *_${title}.sql`);
  return readFileSync(resolve(MIG, f), "utf8");
};

/** The table, the first writer, the reader, the coverage columns, the staged swap, the reader that hands back coverage, the load state, the swap's WHERE. */
const LANE = ["20260923114532", "20260923114719", "20260923114903", "20260925150221", "20260925150412", "20260925150733", "20260925151044", "20260926143012"];
const FIX = "two_wage_loads_at_once_cannot_swap_each_others_stage";

type Period = { quarter: string; file: string; published: string; from: string; to: string };
const Q2: Period = { quarter: "FY2026 Q2", file: "LCA_Disclosure_Data_FY2026_Q2.xlsx", published: "2026-05-20", from: "2025-10-01", to: "2026-03-31" };
const Q3: Period = { quarter: "FY2026 Q1-Q3", file: "LCA_Disclosure_Data_FY2026_Q3.xlsx", published: "2026-08-07", from: "2025-10-01", to: "2026-06-30" };
/** The first file of the next fiscal year: one quarter of filings against the year before's four. */
const NEXT_YEAR: Period = { quarter: "FY2027 Q1", file: "LCA_Disclosure_Data_FY2027_Q1.xlsx", published: "2027-02-05", from: "2026-10-01", to: "2026-12-31" };

function cell(token: string, low: number, p: Period): LcaCell {
  return {
    company_token: token, soc_code: "15-1252", worksite_state: "CA", soc_title: "Software Developers",
    wage_low_annual: low, wage_high_annual: low + 20000, wage_median_annual: low + 10000, filings_n: 5,
    source_file: p.file, source_url: `https://www.dol.gov/media/${p.file}`,
    fiscal_quarter: p.quarter, published_on: p.published, coverage_from: p.from, coverage_to: p.to,
  };
}

/** Six employers, one cell each: three chunks of two, so a run can stop between any two. */
const TOKENS = ["aaa-widgets", "bbb-widgets", "ccc-widgets", "ddd-widgets", "eee-widgets", "fff-widgets"];
const RESIDENT = TOKENS.map((t) => cell(t, 100000, Q2));
const INCOMING = TOKENS.map((t) => cell(t, 200000, Q3));

type Row = Record<string, unknown>;
const OPEN: PGlite[] = [];
afterAll(async () => { for (const db of OPEN) { try { await db.close(); } catch { /* best effort */ } } });

async function boot(withFix: boolean): Promise<PGlite> {
  const db = new PGlite();
  OPEN.push(db);
  await db.exec(SUPABASE_DEFAULTS);
  for (const p of LANE) await db.exec(byStamp(p));
  if (withFix) {
    const sql = byTitle(FIX);
    await db.exec(sql);
    await db.exec(sql); // safe to re-run
  }
  return db;
}

/** One call to the writer, as PostgREST makes it. */
const post = (db: PGlite | { query: PGlite["query"] }, rows: LcaCell[], stamp: string, prune: boolean) =>
  db.query<Row>("SELECT * FROM public.oflc_lca_wages_load($1::jsonb, $2::timestamptz, $3)", [JSON.stringify(rows), stamp, prune]).then((r) => r.rows[0]);
const plan = (rows: LcaCell[], stamp: string) => planLcaChunks(rows, stamp, 2);
const send = async (db: PGlite, calls: ReturnType<typeof plan>) => { for (const c of calls) await post(db, c.p_rows, c.p_run_started_at, c.p_prune); };

const resident = async (db: PGlite) =>
  (await db.query<{ q: string; n: number; toks: number }>(
    "SELECT fiscal_quarter AS q, count(*)::int AS n, count(DISTINCT company_token)::int AS toks FROM public.oflc_lca_wages GROUP BY 1 ORDER BY 1",
  )).rows;
const stagedFor = async (db: PGlite, stamp: string) =>
  (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM public.oflc_lca_wages_stage WHERE run_started_at = $1::timestamptz", [stamp])).rows[0].n;
const fresh = async (db: PGlite) => {
  await db.exec("TRUNCATE public.oflc_lca_wages, public.oflc_lca_wages_stage");
  await post(db, RESIDENT, "2026-05-21T00:00:00Z", true);
};

/** The overlap: A sends two of its three chunks, B (newer) runs whole and swaps, then A sends its last. */
async function overlap(db: PGlite) {
  const a = plan(INCOMING, "2026-09-25T15:00:00Z");
  const b = plan(INCOMING, "2026-09-25T15:05:00Z");
  expect(a).toHaveLength(3);
  await send(db, a.slice(0, 2));
  await send(db, b);
  const aStaged = await stagedFor(db, "2026-09-25T15:00:00Z");
  await send(db, a.slice(2));
  return { aStaged, served: await resident(db) };
}

/** A run whose first two chunks never arrived posts its last: two cells of six, the same fiscal year. */
const shortRun = (db: PGlite) => {
  const c = plan(INCOMING, "2026-10-02T09:00:00Z");
  return post(db, c[2].p_rows, c[2].p_run_started_at, c[2].p_prune);
};

/** One call inside a transaction, and the advisory locks this session holds before it ends. */
const locksDuring = (db: PGlite) => db.transaction(async (tx) => {
  await post(tx, INCOMING.slice(0, 2), "2026-10-03T09:00:00Z", false);
  return (await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid() AND granted")).rows[0].n;
});

/** X stopped staging two hours ago; Y is still sending; Z runs whole and swaps. */
async function abandonedAndInFlight(db: PGlite) {
  await post(db, INCOMING.slice(0, 2), "2026-10-04T07:00:00Z", false);
  await db.exec("UPDATE public.oflc_lca_wages_stage SET staged_at = now() - interval '2 hours' WHERE run_started_at = '2026-10-04T07:00:00Z'");
  await post(db, INCOMING.slice(0, 2), "2026-10-04T08:59:00Z", false);
  await send(db, plan(INCOMING, "2026-10-04T09:00:00Z"));
  return { x: await stagedFor(db, "2026-10-04T07:00:00Z"), y: await stagedFor(db, "2026-10-04T08:59:00Z"), z: await stagedFor(db, "2026-10-04T09:00:00Z") };
}

describe("the fixed writer, in a real Postgres", () => {
  let db: PGlite;
  beforeAll(async () => { db = await boot(true); });

  it("a newer run's swap leaves an older run's staged chunks, and the older run's swap serves its whole period", async () => {
    await fresh(db);
    const { aStaged, served } = await overlap(db);
    expect(aStaged, "the newer run's swap wiped the older run's chunks").toBe(4);
    expect(served).toEqual([{ q: Q3.quarter, n: 6, toks: 6 }]);
    const asked = await db.query<Row>("SELECT * FROM public.get_employer_lca_wages($1::text[], NULL, NULL)", [TOKENS]);
    // Every employer the seeker can ask about answers the new period, none a null row.
    expect(asked.rows).toHaveLength(TOKENS.length);
    for (const r of asked.rows) expect(r.ow_fiscal_quarter, String(r.ow_company_token)).toBe(Q3.quarter);
    expect((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM public.oflc_lca_wages_stage")).rows[0].n).toBe(0);
  });

  it("a run that lost chunks is refused when it would swap under half the cells served for its fiscal year, and the period stays whole", async () => {
    await fresh(db);
    await send(db, plan(INCOMING, "2026-10-01T09:00:00Z"));
    expect(await resident(db)).toEqual([{ q: Q3.quarter, n: 6, toks: 6 }]);
    await expect(shortRun(db)).rejects.toThrow(/refuses to swap 2 staged cells over the 6 served for the same fiscal year \(FY2026\)/);
    expect(await resident(db)).toEqual([{ q: Q3.quarter, n: 6, toks: 6 }]);
  });

  it("the first file of a new fiscal year is smaller by nature, and is swapped in", async () => {
    await fresh(db);
    await send(db, plan(INCOMING, "2026-10-01T09:00:00Z"));
    await send(db, plan([cell("aaa-widgets", 210000, NEXT_YEAR), cell("bbb-widgets", 210000, NEXT_YEAR)], "2027-02-06T09:00:00Z"));
    expect(await resident(db)).toEqual([{ q: NEXT_YEAR.quarter, n: 2, toks: 2 }]);
  });

  it("every call holds the one load lock until its transaction ends", async () => {
    await fresh(db);
    expect(await locksDuring(db)).toBeGreaterThan(0);
  });

  it("a run that stopped staging an hour ago is cleared by the next swap, and a run still sending keeps its chunks", async () => {
    await fresh(db);
    expect(await abandonedAndInFlight(db)).toEqual({ x: 0, y: 2, z: 0 });
  });

  it("still refuses a completing call whose stage is empty, and a call with no run stamp", async () => {
    await fresh(db);
    await expect(post(db, [], "2026-10-05T09:00:00Z", true)).rejects.toThrow(/staged no rows/);
    await expect(db.query("SELECT * FROM public.oflc_lca_wages_load($1::jsonb, NULL, true)", [JSON.stringify(INCOMING)])).rejects.toThrow(/needs the run stamp/);
    expect(await resident(db)).toEqual([{ q: Q2.quarter, n: 6, toks: 6 }]);
  });

  it("only the service role can load, and loading as it works (no definer rights needed)", async () => {
    const can = await db.query<Row>(`
      SELECT has_function_privilege('anon', 'public.oflc_lca_wages_load(jsonb,timestamptz,boolean)', 'EXECUTE') AS anon,
             has_function_privilege('authenticated', 'public.oflc_lca_wages_load(jsonb,timestamptz,boolean)', 'EXECUTE') AS auth,
             has_function_privilege('service_role', 'public.oflc_lca_wages_load(jsonb,timestamptz,boolean)', 'EXECUTE') AS svc,
             (SELECT prosecdef FROM pg_proc WHERE oid = 'public.oflc_lca_wages_load(jsonb,timestamptz,boolean)'::regprocedure) AS definer`);
    expect(can.rows[0]).toEqual({ anon: false, auth: false, svc: true, definer: false });
    await fresh(db);
    await db.exec("SET ROLE service_role");
    try {
      await send(db, plan(INCOMING, "2026-10-06T09:00:00Z"));
    } finally {
      await db.exec("RESET ROLE");
    }
    expect(await resident(db)).toEqual([{ q: Q3.quarter, n: 6, toks: 6 }]);
    await db.exec("SET ROLE anon");
    try {
      await expect(post(db, INCOMING, "2026-10-06T10:00:00Z", true)).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("RESET ROLE");
    }
  });
});

describe("the check has teeth", () => {
  let db: PGlite;
  beforeAll(async () => { db = await boot(false); });

  it("TEETH: the live writer before this lane served part of a period after the overlap", async () => {
    await fresh(db);
    const { aStaged, served } = await overlap(db);
    expect(aStaged).toBe(0);
    expect(served, "the writer no longer serves the overlap's tail -- RE-ANCHOR this tooth").toEqual([{ q: Q3.quarter, n: 2, toks: 2 }]);
  });

  it("TEETH: it swapped a run that lost chunks in, held no lock, and wiped a run still sending", async () => {
    await fresh(db);
    await send(db, plan(INCOMING, "2026-10-01T09:00:00Z"));
    await shortRun(db);
    expect(await resident(db)).toEqual([{ q: Q3.quarter, n: 2, toks: 2 }]);
    expect(await locksDuring(db)).toBe(0);
    await fresh(db);
    expect(await abandonedAndInFlight(db)).toEqual({ x: 0, y: 0, z: 0 });
  });
});
