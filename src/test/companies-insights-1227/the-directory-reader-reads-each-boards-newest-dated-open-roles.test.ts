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
    posted_at timestamptz, missing_since timestamptz, effective_posted timestamptz NOT NULL DEFAULT now(),
    location text NOT NULL DEFAULT '', salary_min_annual numeric, salary_max_annual numeric, salary_currency text,
    experience_band text
  );
  CREATE TABLE public.showcase_excluded (company_token text PRIMARY KEY);
  CREATE INDEX job_board_postings_dated_live_token_idx ON public.job_board_postings (company_token, posted_at) WHERE missing_since IS NULL;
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
  -- redated: open and served (effective_posted recent) but stated 40 days ago.
  INSERT INTO public.job_board_postings (id, company_token, company, category, posted_at, effective_posted)
    VALUES ('r1', 'redated', 'Redated', 'legal', now() - interval '40 days', now() - interval '1 day');
  -- insight: places, post dates and posted pay.
  INSERT INTO public.job_board_postings (id, company_token, company, location, posted_at, effective_posted, salary_min_annual, salary_max_annual, salary_currency) VALUES
    ('i1', 'insight', 'Insight', 'New York, NY', now() - interval '1 day', now() - interval '1 day', 100000, 140000, 'USD'),
    ('i2', 'insight', 'Insight', 'New York, NY', now() - interval '2 days', now() - interval '2 days', 120000, 160000, 'USD'),
    ('i3', 'insight', 'Insight', 'New York, NY', now() - interval '3 days', now() - interval '3 days', 140000, NULL, 'USD'),
    ('i4', 'insight', 'Insight', 'Austin, TX', now() - interval '10 days', now() - interval '10 days', 90000, 110000, 'USD'),
    ('i5', 'insight', 'Insight', 'Austin, TX', now() - interval '12 days', now() - interval '12 days', 50000, 60000, 'GBP'),
    ('i6', 'insight', 'Insight', 'Remote - US', now() - interval '14 days', now() - interval '14 days', NULL, NULL, NULL),
    ('i7', 'insight', 'Insight', 'Multiple Locations', now() - interval '15 days', now() - interval '15 days', NULL, NULL, NULL),
    ('i8', 'insight', 'Insight', 'Chicago, IL', now() - interval '16 days', now() - interval '16 days', NULL, NULL, NULL),
    ('i9', 'insight', 'Insight', 'Denver, CO', now() - interval '17 days', now() - interval '17 days', NULL, NULL, NULL);
  -- levels (round 8): 2 entry, 1 mid, 1 unspecified, 1 never classified (NULL), 1 closed entry,
  -- 1 entry older than the 30-day read; only the 2 open, dated entry roles count.
  INSERT INTO public.job_board_postings (id, company_token, company, posted_at, effective_posted, missing_since, experience_band) VALUES
    ('l1', 'levels', 'Levels', now() - interval '1 day', now() - interval '1 day', NULL, 'entry'),
    ('l2', 'levels', 'Levels', now() - interval '2 days', now() - interval '2 days', NULL, 'entry'),
    ('l3', 'levels', 'Levels', now() - interval '3 days', now() - interval '3 days', NULL, 'mid'),
    ('l4', 'levels', 'Levels', now() - interval '4 days', now() - interval '4 days', NULL, 'unspecified'),
    ('l5', 'levels', 'Levels', now() - interval '5 days', now() - interval '5 days', NULL, NULL),
    ('l6', 'levels', 'Levels', now() - interval '1 day', now() - interval '1 day', now(), 'entry'),
    ('l7', 'levels', 'Levels', now() - interval '40 days', now() - interval '40 days', NULL, 'entry');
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
  places: Array<{ place: string; n: number }>; newest_at: string | Date | null; posted_7d_n: number | null; posted_7d_capped: boolean | null;
  pay_currency: string | null; pay_range_n: number | null; pay_mid_min: number | null; pay_mid_max: number | null;
  entry_n: number | null;
}
const facts = async (tokens: string[] | null, category: string | null = null, openFor: string[] | null = null) =>
  (await db.query<Fact>("SELECT * FROM public.get_company_directory_facts($1::text[], $2, $3::text[])", [tokens, category, openFor])).rows;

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

  it("open_n counts the serving predicate, only for the boards p_open_for names", async () => {
    // acme: 10 dated + 1 undated open in the window; the closed and the 45-day-old ones are not counted.
    const [a, s] = await facts(["acme", "staff"], null, ["acme"]);
    expect([a.company_token, a.open_n]).toEqual(["acme", 11]);
    expect(Number.isFinite(new Date(a.open_at as string).getTime())).toBe(true);
    expect([s.company_token, s.open_n, s.open_at]).toEqual(["staff", null, null]);
    // Not asked: no count, and never a count for a board p_tokens did not ask.
    expect((await facts(["acme"]))[0].open_n).toBeNull();
    expect((await facts(["staff"], null, ["acme"]))[0].open_n).toBeNull();
  });

  it("the per-board read is bounded by the stated date too; the open count is not", async () => {
    const [r] = await facts(["redated"], null, ["redated"]);
    expect(r.read_n).toBe(0);
    expect(r.open_n).toBe(1);
    expect(SQL).toMatch(/AND p\.posted_at >= now\(\) - interval '30 days'/);
  });

  it("both per-board reads probe the (company_token, posted_at) live index", async () => {
    await db.exec("SET enable_seqscan = off");
    try {
      const plan = async (q: string) => (await db.query<{ "QUERY PLAN": string }>(`EXPLAIN ${q}`)).rows.map((r) => r["QUERY PLAN"]).join("\n");
      const count = await plan("SELECT count(*) FROM public.job_board_postings p WHERE p.company_token = 'acme' AND p.missing_since IS NULL AND p.effective_posted >= now() - interval '30 days'");
      expect(count).toMatch(/job_board_postings_dated_live_token_idx/);
      const read = await plan("SELECT 1 FROM public.job_board_postings p WHERE p.company_token = 'acme' AND p.missing_since IS NULL AND p.posted_at IS NOT NULL AND p.posted_at >= now() - interval '30 days' AND p.effective_posted >= now() - interval '30 days' ORDER BY p.posted_at DESC LIMIT 400");
      expect(read).toMatch(/Index.*job_board_postings_dated_live_token_idx/);
      expect(read).not.toMatch(/\bSort\b/);
      // No meta row is read any more.
      expect(SQL).not.toMatch(/job_board_meta/);
    } finally {
      await db.exec("RESET enable_seqscan");
    }
  });

  it("caps the counted boards at 24", async () => {
    expect(SQL).toMatch(/\(COALESCE\(p_open_for, '\{\}'::text\[\]\)\)\[1:24\]/);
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
  it("an excluded or nameless board leaves before the cut of 48, so the field still lists 48 showable boards", async () => {
    const vals = [
      ...Array.from({ length: 48 }, (_, i) => many(2, { token: `d${i}`, company: `Design ${i}`, category: "design" })).flat(),
      ...many(10, { token: "hidden", company: "Hidden", category: "design" }),
      ...many(9, { token: "nameless", company: "", category: "design" }),
    ];
    await db.exec(`INSERT INTO public.job_board_postings (id, company_token, company, category, country, work_mode, salary, agency, posted_at, missing_since, effective_posted) VALUES ${vals.join(",\n")};`);
    const rows = await facts(null, "design");
    expect(rows).toHaveLength(48);
    expect(rows.map((r) => r.company_token)).not.toContain("hidden");
    expect(rows.map((r) => r.company_token)).not.toContain("nameless");
  });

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

describe("what a tile's insight line reads", () => {
  it("names the three most common places, leaving out the ones that name none", async () => {
    const [i] = await facts(["insight"]);
    expect(i.places).toEqual([{ place: "New York, NY", n: 3 }, { place: "Austin, TX", n: 2 }, { place: "Chicago, IL", n: 1 }]);
  });

  it("dates the newest role and counts the roles posted in the last 7 days", async () => {
    const [i] = await facts(["insight"]);
    expect(Date.now() - new Date(i.newest_at as string).getTime()).toBeLessThan(26 * 3600_000);
    expect(i.posted_7d_n).toBe(3);
    expect(i.posted_7d_capped).toBe(false);
  });

  it("says when the read itself caps the week: all 400 read are inside it", async () => {
    const [b] = await facts(["big"]);
    expect(b.posted_7d_n).toBe(400);
    expect(b.posted_7d_capped).toBe(true);
  });

  it("states posted pay in the most common currency only: the median minimum, the median maximum and how many", async () => {
    const [i] = await facts(["insight"]);
    // USD minimums 90k, 100k, 120k, 140k; maximums 110k, 140k, 160k, and 140k for the role with no maximum.
    expect(i).toMatchObject({ pay_currency: "USD", pay_range_n: 4, pay_mid_min: 110000, pay_mid_max: 140000 });
  });

  it("counts the early-career roles among the roles read: entry only, never unspecified or unclassified", async () => {
    const [l] = await facts(["levels"]);
    expect(l).toMatchObject({ read_n: 5, entry_n: 2 });
  });

  it("a board none of whose read roles is early-career answers 0, and a board with nothing read answers no count", async () => {
    const [a] = await facts(["acme"]);
    expect(a.entry_n).toBe(0);
    const [u] = await facts(["undated"]);
    expect(u.read_n).toBe(0);
    expect(u.entry_n).toBeNull();
  });

  it("a board that states no pay has no range at all", async () => {
    const [a] = await facts(["acme"]);
    expect(a).toMatchObject({ pay_currency: null, pay_range_n: null, pay_mid_min: null, pay_mid_max: null });
  });
});

describe("who may call it", () => {
  it("anon and authenticated may execute it; PUBLIC holds no grant", async () => {
    const r = await db.query<{ a: boolean; u: boolean; s: boolean; pub: boolean }>(`
      SELECT has_function_privilege('anon', 'public.get_company_directory_facts(text[],text,text[])', 'EXECUTE') AS a,
             has_function_privilege('authenticated', 'public.get_company_directory_facts(text[],text,text[])', 'EXECUTE') AS u,
             has_function_privilege('service_role', 'public.get_company_directory_facts(text[],text,text[])', 'EXECUTE') AS s,
             EXISTS (SELECT 1 FROM pg_proc p, aclexplode(p.proacl) x
                      WHERE p.oid = 'public.get_company_directory_facts(text[],text,text[])'::regprocedure AND x.grantee = 0) AS pub`);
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
    expect(census.rows[0].j.allowlisted_not_callable).not.toContain("public.get_company_directory_facts(text[],text,text[])");
    await expect(db.exec(SQL)).resolves.toBeDefined();
  });
});
