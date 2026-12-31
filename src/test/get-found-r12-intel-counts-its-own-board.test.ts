// @vitest-environment node
/**
 * GET FOUND ROUND 12: get_company_intel COUNTS THE FIELDS OF THE BOARD ITSELF
 * (migration 20261231030000).
 *
 * get_company_intel reads every site of a Workday tenant, so its top fields
 * on a sub-site may be another site's, and it answers no total. The baked
 * company title names a field only on boards that are their own hiring
 * system (round 11). This file adds board_open, board_categories and
 * board_countries over the board's own rows only.
 *
 * On pglite, in the live order (20261012137000's harness boot), then the file,
 * from Supabase's default grants. Each claim has its positive control on the
 * database without the file:
 *   (a) the live reader answers tenant-wide fields and no board keys;
 *   (b) the new keys count the board's own open rows in the 30-day window, and
 *       nothing else (another site of the tenant, a row taken down, a row
 *       dated 40 days ago);
 *   (c) every key the live reader answered is byte-identical after;
 *   (d) signature, security, volatility, settings, owner and grants are
 *       unchanged, no function is created, and PUBLIC still holds nothing;
 *   (e) the file runs twice, refuses a body it does not know, and refuses a
 *       database without 20261012137000; its end-state block refuses a body
 *       that lost a key and drifted grants.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { SUPABASE_DEFAULTS } from "./helpers/supabase-defaults";

vi.setConfig({ hookTimeout: 300_000, testTimeout: 120_000 });

const MIGRATIONS = resolve(__dirname, "../../supabase/migrations");
const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
const mig = (prefix: string) => readFileSync(resolve(MIGRATIONS, files.find((f) => f.startsWith(prefix))!), "utf8");
const FILE = mig("20261231030000_");
const VERIFY = (FILE.match(/DO \$verify\$[\s\S]*?\n\$verify\$;/) ?? [""])[0];

const STAND_INS = `
  ${SUPABASE_DEFAULTS}
  CREATE TABLE public.job_board_postings (
    id text PRIMARY KEY, source text NOT NULL, company_token text NOT NULL, company text NOT NULL DEFAULT '',
    category text, country text, salary_currency text, salary_min_annual numeric, missing_since timestamptz,
    effective_posted timestamptz NOT NULL DEFAULT now(), agency boolean NOT NULL DEFAULT false
  );
  CREATE TABLE public.company_profiles (company_token text PRIMARY KEY, employee_count int, employee_basis text, yc_batch text);
  CREATE TABLE public.showcase_excluded (company_token text PRIMARY KEY);
  CREATE TABLE public.job_board_company_snapshots (company_token text, snapshot_date date, company text NOT NULL DEFAULT '', open_roles int NOT NULL DEFAULT 0, PRIMARY KEY (company_token, snapshot_date));
  CREATE TABLE public.company_name_overrides (slug text PRIMARY KEY, display_name text NOT NULL, added_at timestamptz NOT NULL DEFAULT now());
`;

let n = 0;
const posts = (source: string, token: string, company: string, k: number, category: string, country = "US", extra = "NULL, now() - interval '2 days'") =>
  Array.from({ length: k }, () => `('${source}:${token}:${n++}', '${source}', '${token}', '${company}', '${category}', '${country}', 'USD', 50000, ${extra})`);

// A tenant whose sites are one employer: the reader pools both sites.
const STORES = "meijer~wd5~Meijer_Stores_Hourly";
const CORP = "meijer~wd5~Meijer_Corporate";
// A tenant that hosts another employer's site (read one site at a time).
const JCREW = "jcrew~wd1~JCrewCareers";
const MADEWELL = "jcrew~wd1~MadewellCareers";
const MADE_UP = "zzzz-none~wd1~Careers";

const SEED = `
  INSERT INTO public.job_board_postings (id, source, company_token, company, category, country, salary_currency, salary_min_annual, missing_since, effective_posted) VALUES
  ${[
    ...posts("workday", STORES, "Meijer", 6, "retail"),
    ...posts("workday", STORES, "Meijer", 2, "logistics", "CA"),
    ...posts("workday", STORES, "Meijer", 1, "other"),
    // Not open: taken down, and dated outside the 30-day window.
    ...posts("workday", STORES, "Meijer", 4, "healthcare", "US", "now(), now() - interval '2 days'"),
    ...posts("workday", STORES, "Meijer", 5, "healthcare", "US", "NULL, now() - interval '40 days'"),
    // The tenant's other site: more roles in finance than Stores holds in retail.
    ...posts("workday", CORP, "Meijer", 12, "finance"),
    ...posts("workday", JCREW, "J.Crew", 5, "retail"),
    ...posts("workday", MADEWELL, "Madewell", 3, "retail", "CA"),
    ...posts("greenhouse", "everlane", "Everlane", 4, "retail"),
    ...posts("greenhouse", "everlane", "Everlane", 2, "engineering", "GB"),
  ].join(",\n  ")};
  INSERT INTO public.company_name_overrides (slug, display_name) VALUES ('${JCREW}', 'J.Crew'), ('meijer', 'Meijer');
  INSERT INTO public.job_board_company_snapshots (company_token, snapshot_date, open_roles) VALUES
    ('${STORES}', current_date - 6, 2), ('${STORES}', current_date, 9),
    ('${CORP}', current_date - 6, 2), ('${CORP}', current_date, 12),
    ('everlane', current_date - 6, 9), ('everlane', current_date, 6);
`;

const strip = (sql: string) => sql.replace(/NOTIFY pgrst[^;]*;/g, "");

async function boot(opts: { file?: boolean; hotfix?: boolean } = {}) {
  const db = new PGlite();
  await db.exec(STAND_INS);
  await db.exec(strip(mig("20260723021844_")));
  await db.exec(mig("20260827140000_"));
  await db.exec(mig("20261009160200_"));
  await db.exec(mig("20261012100000_"));
  await db.exec(mig("20261012101000_"));
  await db.exec(mig("20261012135000_"));
  await db.exec(strip(mig("20261012136000_")));
  if (opts.hotfix !== false) await db.exec(mig("20261012137000_"));
  await db.exec(SEED);
  if (opts.file) await db.exec(FILE);
  return db;
}

type Intel = Record<string, unknown> & { board_open?: number; board_categories?: Array<{ category: string; n: number }>; board_countries?: Array<{ country: string; n: number }> };
const intel = async (db: PGlite, t: string) => JSON.parse((await db.query<{ j: string }>("SELECT public.get_company_intel($1)::text AS j", [t])).rows[0].j) as Intel;
const NEW_KEYS = ["board_open", "board_categories", "board_countries"];
const withoutNew = (j: Intel) => JSON.stringify(Object.fromEntries(Object.entries(j).filter(([k]) => !NEW_KEYS.includes(k))));

const ATTRS = `
  SELECT p.prosecdef AS definer, p.provolatile AS volatile, p.proparallel AS parallel, p.proisstrict AS strict,
         COALESCE(array_to_string(p.proconfig, ','), '') AS config, pg_get_function_result(p.oid) AS result,
         pg_get_function_identity_arguments(p.oid) AS args, p.proowner::regrole::text AS owner,
         COALESCE((SELECT string_agg(z.x, ',' ORDER BY z.x)
                     FROM (SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END || ':' || a.privilege_type AS x
                             FROM aclexplode(p.proacl) a) z), 'default') AS acl
    FROM pg_proc p WHERE p.oid = 'public.get_company_intel(text)'::regprocedure`;
const can = async (db: PGlite, role: string) =>
  (await db.query<{ ok: boolean }>("SELECT has_function_privilege($1, 'public.get_company_intel(text)'::regprocedure, 'EXECUTE') AS ok", [role])).rows[0].ok;
const publicHolds = async (db: PGlite) =>
  (await db.query<{ ok: boolean }>("SELECT EXISTS (SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a WHERE p.oid = 'public.get_company_intel(text)'::regprocedure AND a.grantee = 0) AS ok")).rows[0].ok;

let before: PGlite, after: PGlite;
beforeAll(async () => {
  [before, after] = await Promise.all([boot(), boot({ file: true })]);
});

describe("(a) the live reader (the positive control)", () => {
  it("answers the tenant's fields on a sub-site, and no board keys", async () => {
    const j = await intel(before, STORES);
    expect(j.categories, "Corporate's finance roles lead the Stores page's fields").toEqual([
      { category: "finance", n: 12 }, { category: "retail", n: 6 }, { category: "logistics", n: 2 },
    ]);
    for (const k of NEW_KEYS) expect(Object.keys(j), k).not.toContain(k);
  });
});

describe("(b) the board's own keys", () => {
  it("count only the board's own open rows in the 30-day window", async () => {
    const j = await intel(after, STORES);
    expect(j.board_open).toBe(9);
    expect(j.board_categories).toEqual([{ category: "retail", n: 6 }, { category: "logistics", n: 2 }]);
    expect(j.board_countries).toEqual([{ country: "US", n: 7 }, { country: "CA", n: 2 }]);
    // The same rows open_by_source already counts.
    expect(j.open_by_source).toEqual([{ source: "workday", open_roles: 9 }]);
    // The tenant-wide fields are as they were.
    expect((j.categories as Array<{ category: string }>)[0].category).toBe("finance");
  });

  it("read the other site, a hosting tenant's site, a plain board and a made-up token each as itself", async () => {
    expect((await intel(after, CORP)).board_categories).toEqual([{ category: "finance", n: 12 }]);
    const jc = await intel(after, JCREW);
    expect([jc.board_open, jc.board_categories]).toEqual([5, [{ category: "retail", n: 5 }]]);
    const mw = await intel(after, MADEWELL);
    expect([mw.board_open, mw.board_countries]).toEqual([3, [{ country: "CA", n: 3 }]]);
    const ev = await intel(after, "everlane");
    expect([ev.board_open, ev.board_categories]).toEqual([6, [{ category: "retail", n: 4 }, { category: "engineering", n: 2 }]]);
    const z = await intel(after, MADE_UP);
    expect([z.board_open, z.board_categories, z.board_countries]).toEqual([0, [], []]);
  });

  it("the fields never count more roles than board_open", async () => {
    for (const t of [STORES, CORP, JCREW, MADEWELL, "everlane", MADE_UP]) {
      const j = await intel(after, t);
      const sum = (j.board_categories ?? []).reduce((a, r) => a + r.n, 0);
      expect(sum, t).toBeLessThanOrEqual(j.board_open ?? -1);
    }
  });
});

describe("(c) every key the live reader answered is unchanged", () => {
  for (const t of [STORES, CORP, JCREW, MADEWELL, "everlane", MADE_UP, "zzzz-none-plain"]) {
    it(t, async () => {
      expect(withoutNew(await intel(after, t))).toBe(withoutNew(await intel(before, t)));
    });
  }
});

describe("(d) everything but the body is unchanged", () => {
  it("signature, result, security, volatility, settings, owner and grants", async () => {
    const a = (await after.query(ATTRS)).rows[0];
    expect(a).toEqual((await before.query(ATTRS)).rows[0]);
    expect(a).toMatchObject({ definer: true, volatile: "s", config: "search_path=public,statement_timeout=15s", result: "jsonb", args: "p_token text" });
    for (const role of ["anon", "authenticated", "service_role"]) expect(await can(after, role), role).toBe(true);
    expect(await publicHolds(after), "PUBLIC holds a privilege").toBe(false);
  });

  it("creates no function and drops none", async () => {
    const q = "SELECT count(*)::int AS n FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace WHERE s.nspname = 'public'";
    expect((await after.query<{ n: number }>(q)).rows[0].n).toBe((await before.query<{ n: number }>(q)).rows[0].n);
  });

  it("the body still asks the hosting-tenant helper once, in its own_site CTE", async () => {
    const src = (await after.query<{ s: string }>("SELECT prosrc AS s FROM pg_proc WHERE oid = 'public.get_company_intel(text)'::regprocedure")).rows[0].s;
    expect(src.split("workday_site_is_own_employer(").length - 1).toBe(1);
    expect(src).toMatch(/WITH own_site AS MATERIALIZED \(/);
  });
});

describe("(e) the file", () => {
  it("runs twice and leaves the body as the first run did", async () => {
    const src = async () => (await after.query<{ s: string }>("SELECT prosrc AS s FROM pg_proc WHERE oid = 'public.get_company_intel(text)'::regprocedure")).rows[0].s;
    const once = await src();
    await after.exec(FILE);
    expect(await src()).toBe(once);
    expect((await intel(after, STORES)).board_open).toBe(9);
  });

  it("opens with Lovable's review marker and restates the grants plainly", () => {
    expect(FILE.split("\n")[0]).toMatch(/^-- lovable-cron-fallback-reviewed: /);
    expect(FILE).toMatch(/REVOKE ALL ON FUNCTION public\.get_company_intel\(text\) FROM PUBLIC, anon, authenticated;/);
    expect(FILE).toMatch(/GRANT EXECUTE ON FUNCTION public\.get_company_intel\(text\) TO anon, authenticated, service_role;/);
    expect(FILE).not.toMatch(/SET ROLE|cron\.schedule/);
  });

  it("refuses a database without 20261012137000", async () => {
    const db = await boot({ hotfix: false });
    await expect(db.exec(FILE)).rejects.toThrow(/own_site CTE: apply 20261012137000 first/);
  });

  it("refuses a body it does not know", async () => {
    const db = await boot();
    const def = (await db.query<{ d: string }>("SELECT pg_get_functiondef('public.get_company_intel(text)'::regprocedure) AS d")).rows[0].d;
    await db.exec(def.replace("FROM prof, sal, cats, countries, trend, by_source;", "FROM prof, sal, trend, cats, countries, by_source;"));
    await expect(db.exec(FILE)).rejects.toThrow(/it drifted/);
  });

  it("its end-state block refuses a body without a key, and a grant that drifted", async () => {
    const db = await boot({ file: true });
    await expect(db.exec(VERIFY)).resolves.toBeDefined();
    await db.exec("GRANT EXECUTE ON FUNCTION public.get_company_intel(text) TO PUBLIC;");
    await expect(db.exec(VERIFY)).rejects.toThrow(/PUBLIC holds a privilege/);
    await db.exec("REVOKE ALL ON FUNCTION public.get_company_intel(text) FROM PUBLIC;");
    const def = (await db.query<{ d: string }>("SELECT pg_get_functiondef('public.get_company_intel(text)'::regprocedure) AS d")).rows[0].d;
    await db.exec(def.replace("'board_countries', board_countries.v", "'board_places', board_countries.v"));
    await expect(db.exec(VERIFY)).rejects.toThrow(/does not carry 'board_countries'/);
  });
});
