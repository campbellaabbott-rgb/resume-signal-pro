/**
 * A TEMPORARY LAYOFF IS NOT PRINTED AS A SITE CLOSURE (S10-122).
 *
 * A state WARN notice says whether the layoff or closure is permanent or
 * temporary, and layoff-filings stores it (layoff_filings.is_temporary).
 * Neither reader returned it, so the line printed " (site closure)" for every
 * notice of type closure: a plant shut for six weeks read as a site shut for
 * good, beside the roles a job seeker is weighing.
 *
 * On pglite, from Supabase's default grants: the layoff lane's migrations,
 * the readers as production serves them (20261009160000, 20261009160100,
 * 20261113110000) and the census, then this lane's 20261207152000.
 *
 *   main's readers answer no temporary flag, so a temporary closure notice
 *   prints " (site closure)" (the positive control);
 *   now both readers answer it as stored (TRUE, FALSE, NULL, and NULL for an
 *   8-K), every other column is the one main answered, and the grants are
 *   main's; a temporary closure prints " (temporary closure)", a temporary
 *   layoff " (temporary)", a permanent or unsaid closure " (site closure)" as
 *   before, and a row from a reader without the column prints as before;
 *   in all nine languages the clause comes from the reader's own shard;
 *   a live reader that drifted from the body the file restates is refused,
 *   and nothing is dropped.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: async () => ({ data: [] }) } }));

import i18n from "@/i18n";
import { mergeShards, shardProblems, shardsFor } from "@/i18n/merge-shards";
import { layoffLineText, readLayoffRow } from "@/components/jobs/LayoffFilingLine";
import { definitionOf, migFile, migFiles } from "./helpers/fixed-clock-sql";

vi.setConfig({ hookTimeout: 240_000, testTimeout: 120_000 });

const ROOT = resolve(__dirname, "../..");
const ALL = migFiles();
const file = (prefix: string) => {
  const f = ALL.find((x) => x.startsWith(prefix));
  if (!f) throw new Error(`no migration ${prefix}`);
  return f;
};
const CHAIN = [
  ...ALL.filter((f) => /^202609181\d{5}_/.test(f)),
  file("20261009160000_"),
  file("20261009160100_"),
  file("20261113110000_"),
];
const CENSUS = definitionOf(migFile(file("20261113101000_")), "client_callable_census");
const FIX = file("20261207152000_");

const STAND_INS = `
  SET TIME ZONE 'UTC';
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
  CREATE TABLE public.job_board_postings (
    id text PRIMARY KEY, source text, company_token text, category text NOT NULL DEFAULT 'other',
    posted_at timestamptz, effective_posted timestamptz, first_seen timestamptz NOT NULL DEFAULT now(),
    last_seen timestamptz, missing_since timestamptz, country text, region_code text);
  CREATE TABLE public.job_board_closures (
    posting_id text, source text, company_token text, category text NOT NULL DEFAULT '',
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
    bucket text NOT NULL CHECK (bucket IN ('full_read', 'lap_proven', 'lap_pending', 'unprovable', 'unobserved')),
    lap_w0 timestamptz, as_of timestamptz NOT NULL DEFAULT now());
`;

const q = (s: string | null) => (s === null ? "NULL" : `'${s.replace(/'/g, "''")}'`);
type Notice = { id: string; token: string; kind: "closure" | "layoff"; temporary: boolean | null; daysAgo: number };
const NOTICES: Notice[] = [
  { id: "warn:tmp-closure", token: "tmp-closure", kind: "closure", temporary: true, daysAgo: 5 },
  { id: "warn:tmp-closure-old", token: "tmp-closure", kind: "closure", temporary: false, daysAgo: 20 },
  { id: "warn:perm-closure", token: "perm-closure", kind: "closure", temporary: false, daysAgo: 6 },
  { id: "warn:unsaid-closure", token: "unsaid-closure", kind: "closure", temporary: null, daysAgo: 7 },
  { id: "warn:tmp-layoff", token: "tmp-layoff", kind: "layoff", temporary: true, daysAgo: 8 },
];
const SEED = NOTICES.map((n) => `
  INSERT INTO public.layoff_filings (filing_id, source, filer_raw, filer_norm, event_date, event_basis, public_date, public_basis,
    source_read_at, source_url, source_name, status, state, feed, workers, event_type, is_temporary, site_raw, site_city)
  VALUES (${q(n.id)}, 'state_warn', 'Acme Foods', 'acme foods', current_date - ${n.daysAgo}, 'warn_notice_date', current_date - ${n.daysAgo - 1},
    'state_posted', now(), 'https://dol.ny.gov/warn', 'NY DOL', 'active', 'NY', 'bln_raw', 120, '${n.kind}',
    ${n.temporary === null ? "NULL" : String(n.temporary)}, '1 Main St', 'Albany');
  INSERT INTO public.layoff_matches (filing_id, company_token, matched_via, matched_norm, relation)
  VALUES (${q(n.id)}, ${q(n.token)}, 'exact_multitoken', 'acme foods', 'filer');`).join("\n") + `
  INSERT INTO public.layoff_filings (filing_id, source, filer_raw, filer_norm, event_date, event_basis, public_date, public_basis,
    source_read_at, source_url, source_name, status, cik, adsh, form, section_text, is_workforce_event, headcount)
  VALUES ('sec:acme', 'sec_8k_205', 'Acme Corp', 'acme corp', current_date - 9, 'sec_report_date', current_date - 8, 'sec_filed',
    now(), 'https://www.sec.gov/Archives/x', 'SEC EDGAR', 'active', 123, '0000000123-26-000001', '8-K',
    'Item 2.05 Costs Associated with Exit or Disposal Activities. We will reduce our workforce by about 300 positions.', true, 300);
  INSERT INTO public.layoff_matches (filing_id, company_token, matched_via, matched_norm, relation)
  VALUES ('sec:acme', 'sec', 'exact_multitoken', 'acme corp', 'filer');`;
const TOKENS = ["perm-closure", "sec", "tmp-closure", "tmp-layoff", "unsaid-closure"];

type Row = Record<string, unknown>;
const newest = async (d: PGlite): Promise<Record<string, Row>> => Object.fromEntries((await d.query<{ j: Row }>(
  "SELECT to_jsonb(x) AS j FROM public.get_employer_layoff_filings($1::text[]) x", [TOKENS])).rows
  .map((r) => [String(r.j.lf_company_token), r.j]));
const listed = async (d: PGlite, token: string): Promise<Row[]> => (await d.query<{ j: Row }>(
  "SELECT to_jsonb(x) AS j FROM public.get_employer_layoff_filings_all($1) x", [token])).rows.map((r) => r.j);
const without = (r: Row, k: string) => { const c = { ...r }; delete c[k]; return c; };
const can = async (d: PGlite, role: string, sig: string) =>
  (await d.query<{ ok: boolean }>("SELECT has_function_privilege($1, $2, 'EXECUTE') AS ok", [role, sig])).rows[0].ok;

async function boot(): Promise<PGlite> {
  const d = new PGlite();
  await d.exec(STAND_INS);
  for (const f of CHAIN) await d.exec(migFile(f));
  await d.exec(CENSUS);
  await d.exec(SEED);
  return d;
}

const en = i18n.getFixedT("en");
const line = (raw: Row, t = en, lang = "en") => {
  const row = readLayoffRow(raw);
  if (!row) throw new Error(`the page refused the reader's row for ${String(raw.lf_company_token)}`);
  return layoffLineText(row, t as never, lang).text;
};

let db: PGlite;
let mainNewest: Record<string, Row> = {};
let mainListed: Row[] = [];
let mainSig = "";
let nowNewest: Record<string, Row> = {};
let nowListed: Row[] = [];

beforeAll(async () => {
  db = await boot();
  mainNewest = await newest(db);
  mainListed = await listed(db, "tmp-closure");
  mainSig = (await db.query<{ s: string }>(
    "SELECT pg_get_function_result('public.get_employer_layoff_filings(text[])'::regprocedure) AS s")).rows[0].s;
  await db.exec(migFile(FIX));
  await db.exec(migFile(FIX));
  nowNewest = await newest(db);
  nowListed = await listed(db, "tmp-closure");
});

afterAll(async () => { try { await db.close(); } catch { /* best effort */ } });
afterEach(async () => { await i18n.changeLanguage("en"); });

describe("main's readers (the positive control)", () => {
  it("answer no temporary flag, so a temporary closure notice prints as a site closure", () => {
    expect(mainNewest["tmp-closure"]).not.toHaveProperty("lf_is_temporary");
    expect(mainListed[0]).not.toHaveProperty("la_is_temporary");
    expect(mainSig).not.toMatch(/is_temporary/);
    expect(line(mainNewest["tmp-closure"])).toContain(" (site closure)");
  });
});

describe("both readers now", () => {
  it("answer the notice's own temporary flag as stored, and NULL for an 8-K", () => {
    expect(nowNewest["tmp-closure"].lf_is_temporary).toBe(true);
    expect(nowNewest["tmp-layoff"].lf_is_temporary).toBe(true);
    expect(nowNewest["perm-closure"].lf_is_temporary).toBe(false);
    expect(nowNewest["unsaid-closure"].lf_is_temporary).toBeNull();
    expect(nowNewest.sec.lf_is_temporary).toBeNull();
    expect(nowListed.map((r) => r.la_is_temporary)).toEqual([true, false]);
  });

  it("answer every other column exactly as main did", () => {
    for (const t of TOKENS) expect(without(nowNewest[t], "lf_is_temporary"), t).toEqual(mainNewest[t]);
    expect(nowListed.map((r) => without(r, "la_is_temporary"))).toEqual(mainListed);
  });

  it("keep main's grants: every page role reads them, PUBLIC does not", async () => {
    for (const sig of ["public.get_employer_layoff_filings(text[])", "public.get_employer_layoff_filings_all(text)"]) {
      for (const role of ["anon", "authenticated", "service_role"]) expect(await can(db, role, sig), `${role} ${sig}`).toBe(true);
      const pub = (await db.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM pg_proc p, aclexplode(p.proacl) a WHERE p.oid = $1::regprocedure AND a.grantee = 0", [sig])).rows[0].n;
      expect(pub, sig).toBe(0);
    }
  });
});

describe("the line a job seeker reads", () => {
  it("prints a temporary closure as temporary, never as a site closure", () => {
    const text = line(nowNewest["tmp-closure"]);
    expect(text).toContain(" (temporary closure)");
    expect(text).not.toContain("(site closure)");
  });

  it("prints a temporary layoff as temporary", () => {
    expect(line(nowNewest["tmp-layoff"])).toContain(" (temporary)");
  });

  it("prints a permanent or unsaid closure as a site closure, as before", () => {
    expect(line(nowNewest["perm-closure"])).toContain(" (site closure)");
    expect(line(nowNewest["unsaid-closure"])).toContain(" (site closure)");
    expect(line(nowNewest["perm-closure"])).not.toMatch(/temporary/);
  });

  it("prints a row from a reader without the column as before", () => {
    expect(readLayoffRow(mainNewest["tmp-closure"])).not.toHaveProperty("temporary");
    expect(readLayoffRow(nowNewest["tmp-closure"])?.temporary).toBe(true);
    expect(readLayoffRow(nowNewest["unsaid-closure"])?.temporary).toBeNull();
  });

  it("reads the clause from the reader's own language in all nine locales", async () => {
    const SHARDS = resolve(ROOT, "src/i18n/shards");
    const langs = readdirSync(resolve(SHARDS, "layoff-filings")).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort();
    expect(langs).toEqual(["de", "en", "en-GB", "es", "fr", "hi", "nl", "pt", "tl"]);
    for (const lng of langs) {
      const main = JSON.parse(readFileSync(resolve(ROOT, `src/i18n/locales/${lng}.json`), "utf8"));
      const own = JSON.parse(readFileSync(resolve(SHARDS, `layoff-filings/${lng}.json`), "utf8")).layoffFilings;
      const closure: string = main.jobsPage.layoffKindClosure;
      for (const k of ["kindTemporaryClosure", "kindTemporary"]) {
        expect(typeof own[k] === "string" && /^ \(.+\)$/.test(own[k]), `${lng} layoffFilings.${k}`).toBe(true);
        expect(own[k], `${lng} layoffFilings.${k}`).not.toBe(closure);
      }
      if (lng.startsWith("en")) {
        expect(own.kindTemporaryClosure).toBe(" (temporary closure)");
      } else {
        expect(own.kindTemporaryClosure, `${lng} is still English`).not.toMatch(/temporary/i);
      }
      const modules: Record<string, unknown> = {};
      for (const name of readdirSync(SHARDS)) {
        try { modules[`./shards/${name}/${lng}.json`] = JSON.parse(readFileSync(resolve(SHARDS, name, `${lng}.json`), "utf8")); } catch { /* no shard */ }
      }
      const layoffShard = shardsFor({ [`./shards/layoff-filings/${lng}.json`]: modules[`./shards/layoff-filings/${lng}.json`] }, lng);
      expect(shardProblems(main, layoffShard), lng).toEqual([]);
      i18n.addResourceBundle(lng, "translation", mergeShards(main, shardsFor(modules, lng)), true, true);
      const t = i18n.getFixedT(lng);
      const tmp = line(nowNewest["tmp-closure"], t, lng);
      expect(tmp, lng).toContain(own.kindTemporaryClosure);
      expect(tmp, lng).not.toContain(closure);
      expect(line(nowNewest["tmp-layoff"], t, lng), lng).toContain(own.kindTemporary);
      expect(line(nowNewest["perm-closure"], t, lng), lng).toContain(closure);
    }
  });
});

describe("a live reader that drifted from the body the file restates", () => {
  it("is refused, and nothing is dropped", async () => {
    const d = await boot();
    try {
      const def = (await d.query<{ def: string }>(
        "SELECT pg_get_functiondef('public.get_employer_layoff_filings_all(text)'::regprocedure) AS def")).rows[0].def;
      const drifted = def.replace("f.status = 'active'", "f.status IN ('active', 'amended')");
      expect(drifted).not.toBe(def);
      await d.exec(drifted);
      await expect(d.exec(migFile(FIX))).rejects.toThrow(/drifted from 20261009160000 and 20261113110000/);
      const cols = (await d.query<{ s: string }>(
        "SELECT pg_get_function_result('public.get_employer_layoff_filings_all(text)'::regprocedure) AS s")).rows[0].s;
      expect(cols).not.toMatch(/is_temporary/);
      expect((await listed(d, "tmp-closure")).length).toBe(2);
      expect(await can(d, "anon", "public.get_employer_layoff_filings(text[])")).toBe(true);
    } finally {
      await d.close();
    }
  });
});
