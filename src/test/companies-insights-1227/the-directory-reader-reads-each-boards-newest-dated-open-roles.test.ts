// @vitest-environment node
/**
 * THE DIRECTORY READER READS EACH BOARD'S NEWEST DATED OPEN ROLES
 * (migration 20261227150000, feat/1227-companies-insights).
 *
 * On pglite, from the stand-in tables the reader names: every count comes
 * from open roles (missing_since IS NULL) dated in the last 30 days with an
 * employer-stated posted_at, at most 400 per board; a role with no work mode
 * counts in no mode; the field mode lists the boards with the most open roles
 * in that field; a showcase board and an unknown field answer nothing; the
 * token list is sliced at 60; anon may call it and PUBLIC holds no grant; and
 * the census lists it.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { SUPABASE_DEFAULTS } from "../helpers/supabase-defaults";

vi.setConfig({ hookTimeout: 120_000, testTimeout: 60_000 });

const MIGRATIONS = resolve(__dirname, "../../../supabase/migrations");
const FILE = readdirSync(MIGRATIONS).find((f) => f.startsWith("20261227150000_"))!;
const SQL = readFileSync(resolve(MIGRATIONS, FILE), "utf8").replace(/NOTIFY pgrst[^;]*;/g, "");

const STAND_INS = `
  ${SUPABASE_DEFAULTS}
  CREATE TABLE public.job_board_postings (
    id text PRIMARY KEY, company_token text NOT NULL, company text NOT NULL DEFAULT '',
    category text, country text, work_mode text, salary text, agency boolean NOT NULL DEFAULT false,
    posted_at timestamptz, missing_since timestamptz, effective_posted timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE public.showcase_excluded (company_token text PRIMARY KEY);
  CREATE TABLE public.job_board_meta (k text PRIMARY KEY, v jsonb, updated_at timestamptz NOT NULL DEFAULT now());
`;

let n = 0;
interface Row { token: string; company?: string; category?: string | null; country?: string | null; mode?: string | null; pay?: boolean; agency?: boolean; posted?: string | null; closed?: boolean; age?: string }
const row = (r: Row) => {
  const q = (v: string | null | undefined) => (v == null ? "NULL" : `'${v.replace(/'/g, "''")}'`);
  const posted = r.posted === undefined ? `now() - interval '${r.age ?? "2 days"}'` : r.posted === null ? "NULL" : r.posted;
  return `('p${n++}', ${q(r.token)}, ${q(r.company ?? r.token)}, ${q(r.category === undefined ? "engineering" : r.category)}, ${q(r.country === undefined ? "US" : r.country)}, ${q(r.mode ?? null)}, ${r.pay ? "'$100k'" : "NULL"}, ${r.agency ? "true" : "false"}, ${posted}, ${r.closed ? "now()" : "NULL"}, now() - interval '${r.age ?? "2 days"}')`;
};
const many = (k: number, r: Row) => Array.from({ length: k }, () => row(r));

const SEED = `
  INSERT INTO public.job_board_postings (id, company_token, company, category, country, work_mode, salary, agency, posted_at, missing_since, effective_posted) VALUES
  ${[
    // acme: 10 open dated roles: 3 remote, 2 hybrid, 1 onsite, 4 unstated; 6 state pay.
    ...many(3, { token: "acme", company: "Acme", mode: "remote", pay: true, country: "US" }),
    ...many(2, { token: "acme", company: "Acme", mode: "hybrid", pay: true, country: "GB", category: "sales" }),
    ...many(1, { token: "acme", company: "Acme", mode: "onsite", pay: true, country: "DE", category: "other" }),
    ...many(4, { token: "acme", company: "Acme", mode: null, pay: false, country: "US", category: "other" }),
    // Not read: one closed, one older than 30 days, one with no stated post date.
    row({ token: "acme", mode: "remote", pay: true, closed: true }),
    row({ token: "acme", mode: "remote", pay: true, age: "45 days" }),
    row({ token: "acme", mode: "remote", pay: true, posted: null }),
    // big: 450 open dated roles, so the read stops at 400.
    ...many(450, { token: "big", company: "Big Co", category: "healthcare", mode: "onsite" }),
    // staff: a staffing board.
    ...many(3, { token: "staff", company: "Staff Inc", agency: true, category: "sales" }),
    // hidden: a showcase board.
    ...many(5, { token: "hidden", company: "Hidden", category: "sales" }),
    // undated: open roles with no stated post date only.
    ...many(4, { token: "undated", company: "Undated", posted: null, category: "sales" }),
  ].join(",\n  ")};
  INSERT INTO public.showcase_excluded VALUES ('hidden');
  INSERT INTO public.job_board_meta (k, v) VALUES
    ('facets', '{"as_of": "2026-12-27T19:22:07.333951+00:00", "companiesOpen": {"acme": 120, "big": 450, "hidden": 5}}'),
    ('refresh', '{"companiesOpen": {"staff": 999}}');
`;

let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(STAND_INS);
  await db.exec(SQL);
  await db.exec(SEED);
});

interface Fact {
  company_token: string; company: string; field_open_n: number | null; read_n: number;
  remote_n: number | null; hybrid_n: number | null; onsite_n: number | null; pay_n: number | null;
  agency: boolean | null; top_category: string | null; top_category_n: number | null;
  countries: Array<{ country: string; n: number }>; read_at: string;
  fields: Array<{ category: string; n: number }>; open_n: number | null; open_at: string | Date | null;
}
const facts = async (tokens: string[] | null, category: string | null = null) =>
  (await db.query<Fact>("SELECT * FROM public.get_company_directory_facts($1::text[], $2)", [tokens, category])).rows;

describe("mode 1: the boards the page names", () => {
  it("counts only open roles dated in the last 30 days with a stated post date", async () => {
    const [a] = await facts(["acme"]);
    expect(a).toMatchObject({ company_token: "acme", company: "Acme", read_n: 10, remote_n: 3, hybrid_n: 2, onsite_n: 1, pay_n: 6, agency: false, field_open_n: null });
  });

  it("a role with no stated mode counts in no mode", async () => {
    const [a] = await facts(["acme"]);
    expect(a.read_n - (a.remote_n! + a.hybrid_n! + a.onsite_n!)).toBe(4);
  });

  it("the most common field leaves out 'other', and the countries are the three most common", async () => {
    const [a] = await facts(["acme"]);
    expect(a.top_category).toBe("engineering");
    expect(a.top_category_n).toBe(3);
    expect(a.countries).toEqual([{ country: "US", n: 7 }, { country: "GB", n: 2 }, { country: "DE", n: 1 }]);
  });

  it("the three most common fields leave out 'other'", async () => {
    const [a] = await facts(["acme"]);
    expect(a.fields).toEqual([{ category: "engineering", n: 3 }, { category: "sales", n: 2 }]);
    const [u] = await facts(["undated"]);
    expect(u.fields).toEqual([]);
  });

  it("open_n is the facet pass's own count with its as_of, and NULL where that pass did not count the board", async () => {
    const [a] = await facts(["acme"]);
    expect(a.open_n).toBe(120);
    expect(new Date(a.open_at as string).toISOString()).toBe("2026-12-27T19:22:07.333Z");
    // staff is counted only under another meta key: the reader names one source.
    const [s] = await facts(["staff"]);
    expect(s.open_n).toBeNull();
    expect(s.open_at).toBeNull();
  });

  it("reads at most 400 roles of one board", async () => {
    const [b] = await facts(["big"]);
    expect(b.read_n).toBe(400);
    expect(b.onsite_n).toBe(400);
  });

  it("carries the staffing flag", async () => {
    const [s] = await facts(["staff"]);
    expect(s.agency).toBe(true);
  });

  it("a board with no dated open role answers a row with nothing read, never zeros that look measured", async () => {
    const [u] = await facts(["undated"]);
    expect(u.read_n).toBe(0);
    expect(u.remote_n).toBeNull();
    expect(u.pay_n).toBeNull();
    expect(u.top_category).toBeNull();
  });

  it("a showcase board answers nothing", async () => {
    expect(await facts(["hidden"])).toEqual([]);
  });

  it("slices the caller's list at 60 boards", async () => {
    const asked = Array.from({ length: 70 }, (_, i) => `t${i}`);
    expect((await facts(asked)).length).toBe(60);
    expect(SQL).toMatch(/unnest\(\(COALESCE\(p_tokens, '\{\}'::text\[\]\)\)\[1:60\]\)/);
  });
});

describe("mode 2: the boards with the most open roles in one field", () => {
  it("ranks by open roles in that field and says the count", async () => {
    const rows = await facts(null, "sales");
    expect(rows.map((r) => [r.company_token, r.field_open_n])).toEqual([["undated", 4], ["staff", 3], ["acme", 2]]);
  });

  it("an unknown field, 'other' included, answers nothing", async () => {
    expect(await facts(null, "other")).toEqual([]);
    expect(await facts(null, "astrology")).toEqual([]);
  });

  it("ignores p_tokens when a field is asked", async () => {
    const rows = await facts(["big"], "healthcare");
    expect(rows.map((r) => r.company_token)).toEqual(["big"]);
    expect(rows[0].field_open_n).toBe(450);
  });
});

describe("who may call it", () => {
  it("anon and authenticated may execute it; PUBLIC holds no grant", async () => {
    const r = await db.query<{ a: boolean; u: boolean; s: boolean; pub: boolean }>(`
      SELECT has_function_privilege('anon', 'public.get_company_directory_facts(text[],text)', 'EXECUTE') AS a,
             has_function_privilege('authenticated', 'public.get_company_directory_facts(text[],text)', 'EXECUTE') AS u,
             has_function_privilege('service_role', 'public.get_company_directory_facts(text[],text)', 'EXECUTE') AS s,
             EXISTS (SELECT 1 FROM pg_proc p, aclexplode(p.proacl) x
                      WHERE p.oid = 'public.get_company_directory_facts(text[],text)'::regprocedure AND x.grantee = 0) AS pub`);
    expect(r.rows[0]).toEqual({ a: true, u: true, s: true, pub: false });
  });

  it("anon reads it without any grant on the postings table", async () => {
    await db.exec("REVOKE ALL ON public.job_board_postings FROM anon");
    await db.exec("SET ROLE anon");
    try {
      const rows = await facts(["acme"]);
      expect(rows[0].read_n).toBe(10);
    } finally {
      await db.exec("RESET ROLE");
    }
  });

  it("the census re-issued in the same file lists it, and the file's own check passes on a re-run", async () => {
    const census = await db.query<{ j: { allowlisted_not_callable: string[] } }>("SELECT public.client_callable_census() AS j");
    expect(census.rows[0].j.allowlisted_not_callable).not.toContain("public.get_company_directory_facts(text[],text)");
    await expect(db.exec(SQL)).resolves.toBeDefined();
  });
});
