// @vitest-environment node
/**
 * THE GHOST INDEX AGE MEDIAN COUNTS ONLY DATES THAT GIVE AN AGE (20261231020000).
 *
 * /ghost-job-index prints median_days_open as the median age "by the
 * company's own stated post date", and refresh_ghost_stats took it over every
 * dated posting, including the systems whose date moves on an edit, a repost
 * or a republish: the listing gives no age from those (REDATING_SOURCES), the
 * headline did. On pglite, the live writer (20261112194000) then this file:
 *   greenhouse: five postings dated 10 days ago;
 *   workday:    four dated 20 days ago ("posted N days ago": it stays);
 *   ukg:        six dated 2 days ago (the date an edit rewrote);
 *   ashby:      three dated 1 day ago (a republish moved it).
 * The live writer's median over all eighteen is 6.0 days; the new one's,
 * over the nine whose date gives an age, is 10.0. Nothing else in the row moves.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { REDATING_SOURCES } from "@/lib/listing/age";
import { FEED_DATE_MOVES_ON_EDIT, REPUBLISH_MOVES_DATE } from "../../supabase/functions/public-api/date-classes";

vi.setConfig({ hookTimeout: 120_000, testTimeout: 60_000 });

const MIGRATIONS = resolve(__dirname, "../../supabase/migrations");
const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
const mig = (prefix: string) => readFileSync(resolve(MIGRATIONS, files.find((f) => f.startsWith(prefix))!), "utf8");
const LIVE = mig("20261112194000_");
const FIX = mig("20261231020000_");

const lift = (text: string, start: string, end: string) => {
  const a = text.indexOf(start);
  const b = text.indexOf(end, a);
  expect(a, `no ${start}`).toBeGreaterThan(-1);
  expect(b, `no end after ${start}`).toBeGreaterThan(a);
  return text.slice(a, b + end.length);
};
const LIVE_WRITER = lift(LIVE, "CREATE OR REPLACE FUNCTION public.refresh_ghost_stats()", "END $$;");

const SCHEMA = `
  SET TIME ZONE 'UTC';
  CREATE ROLE anon NOLOGIN NOINHERIT; CREATE ROLE authenticated NOLOGIN NOINHERIT;
  CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS;
  GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
  CREATE TABLE public.job_board_postings (
    id text PRIMARY KEY, source text NOT NULL, company_token text NOT NULL, company text NOT NULL DEFAULT '',
    posted_at timestamptz, effective_posted timestamptz, first_seen timestamptz NOT NULL DEFAULT now(),
    missing_since timestamptz);
  CREATE TABLE public.job_board_closures (
    posting_id text NOT NULL, company_token text NOT NULL, posted_at timestamptz, first_seen timestamptz,
    closed_at timestamptz NOT NULL, superseded boolean NOT NULL DEFAULT false, suspect boolean, absence_basis text);
  CREATE TABLE public.job_board_stats_rollup (k text PRIMARY KEY, v jsonb NOT NULL, computed_at timestamptz NOT NULL DEFAULT now());
`;

const rows = (source: string, n: number, days: number) => `
  INSERT INTO public.job_board_postings (id, source, company_token, company, posted_at, effective_posted, first_seen)
  SELECT '${source}:' || g, '${source}', '${source}co', '${source} Co', now() - interval '${days} days',
         now() - interval '${days} days', now() - interval '${days} days'
  FROM generate_series(1, ${n}) g;`;
const FIXTURE = rows("greenhouse", 5, 10) + rows("workday", 4, 20) + rows("ukg", 6, 2) + rows("ashby", 3, 1);

let db: PGlite;
const read = async () =>
  (await db.query<{ v: Record<string, unknown> }>(`SELECT v FROM public.job_board_stats_rollup WHERE k = 'ghost_stats'`)).rows[0].v;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SCHEMA + FIXTURE);
});

describe("the age median", () => {
  it("the live writer counts the dates that move", async () => {
    await db.exec(LIVE_WRITER);
    await db.exec(`SELECT public.refresh_ghost_stats();`);
    const v = await read();
    expect(Number(v.median_days_open)).toBe(6);
    expect(Number(v.total_open)).toBe(18);
  });

  it("this file counts only the dates that give an age, and moves nothing else", async () => {
    const before = await read();
    await db.exec(FIX);
    await db.exec(`SELECT public.refresh_ghost_stats();`);
    const after = await read();
    expect(Number(after.median_days_open)).toBe(10);
    for (const k of ["total_open", "total_companies", "total_company_names", "posted_coverage_pct", "open_window_days", "closed_90d"]) {
      expect(after[k], k).toEqual(before[k]);
    }
    expect(after.stale_parts).toEqual([]);
  });

  it("runs twice, and the writer stays out of the client roles' reach", async () => {
    await db.exec(FIX);
    const r = (await db.query<{ anon_w: boolean; auth_w: boolean }>(`
      SELECT has_function_privilege('anon', 'public.refresh_ghost_stats()', 'EXECUTE') AS anon_w,
             has_function_privilege('authenticated', 'public.refresh_ghost_stats()', 'EXECUTE') AS auth_w`)).rows[0];
    expect(r).toEqual({ anon_w: false, auth_w: false });
  });

  it("its end-state block refuses a writer whose median still counts the moving dates", async () => {
    const mutant = FIX.replace("\n        AND source NOT IN ('breezy', 'paylocity', 'ukg', 'usajobs', 'ashby')));", "));");
    expect(mutant).not.toBe(FIX);
    await expect(db.exec(`BEGIN;\n${mutant}`)).rejects.toThrow(/still counts the systems whose date moves/);
    await db.exec("ROLLBACK");
  });
});

describe("the list it leaves out", () => {
  it("is the listing's own: the systems whose date moves on an edit or a republish", () => {
    const m = FIX.match(/AND source NOT IN \(([^)]*)\)/);
    expect(m, "the median's source filter").not.toBeNull();
    const inFile = m![1].split(",").map((s) => s.trim().replace(/'/g, "")).sort();
    expect(inFile).toEqual([...FEED_DATE_MOVES_ON_EDIT, ...REPUBLISH_MOVES_DATE].sort());
    expect([...FEED_DATE_MOVES_ON_EDIT].sort()).toEqual([...REDATING_SOURCES].sort());
  });
});
