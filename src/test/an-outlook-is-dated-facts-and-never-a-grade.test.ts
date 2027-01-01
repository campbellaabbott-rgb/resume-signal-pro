// @vitest-environment node
/**
 * AN OUTLOOK IS DATED FACTS AND NEVER A GRADE (Company Outlook, round 3).
 *
 * public.employer_outlook(token, layoff_days, fall_is_caution) is applied in
 * pglite over stand-ins of the tables it reads and the REAL bodies of the
 * readers it composes (get_company_growth, get_company_financials,
 * get_employer_lca_wages, layoff_site_text, employer_segment, and the lander's
 * get_employer_layoff_filings_all for the superset check), each taken from the
 * newest migration that defines it. The client roles start from Supabase's
 * default grants, so the closed-door assertions can fail.
 *
 * What it holds:
 *  - every fact carries a date, its basis, a source and the count it rests on;
 *  - nothing in an answer is a grade, a score, a ticker or net income;
 *  - a public company with filings, a company with no SEC match (board
 *    evidence only), an employer with layoffs, an unseen token (empty, never
 *    invented), zero open roles, a ledger gap, a stale takedown cache and ties;
 *  - a fall clears the rise's bars mirrored and is never our own removals;
 *  - every layoff the company page lists, the outlook lists, and every one in
 *    the window is counted even past the row cap;
 *  - O1 and O2 flip by argument; src/config/outlook.ts mirrors the SQL;
 *  - anon and authenticated cannot execute it this round; service_role can.
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { SUPABASE_DEFAULTS } from "./helpers/supabase-defaults";
import { sqlCodeOf } from "./helpers/strip-comments";
import * as CFG from "../config/outlook";

vi.setConfig({ hookTimeout: 120_000, testTimeout: 60_000 });

const MIGRATIONS = resolve(__dirname, "../../supabase/migrations");
const ALL = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
const readMig = (f: string) => readFileSync(resolve(MIGRATIONS, f), "utf8");
const OUTLOOK_FILE = "20261230120000_an_outlook_is_dated_facts_and_never_a_grade.sql";
const OUTLOOK = readMig(OUTLOOK_FILE);

/** The newest CREATE of public.<name>(...) in the migration lane, cut at its body's close. */
function newestDefinition(name: string): string {
  const head = new RegExp(`CREATE\\s+(?:OR\\s+REPLACE\\s+)?FUNCTION\\s+public\\.${name}\\s*\\(`, "g");
  for (const f of [...ALL].reverse()) {
    if (f === OUTLOOK_FILE) continue;
    const src = readMig(f);
    let last: number | null = null;
    for (let m = head.exec(src); m; m = head.exec(src)) last = m.index;
    head.lastIndex = 0;
    if (last === null) continue;
    const rest = src.slice(last);
    const as = /\bAS\s+(\$[A-Za-z_]*\$)/.exec(rest);
    if (!as) throw new Error(`${name} in ${f}: no dollar-quoted body`);
    const open = as.index + as[0].length;
    const close = rest.indexOf(as[1], open);
    const semi = rest.indexOf(";", close);
    return rest.slice(0, semi + 1);
  }
  throw new Error(`no migration defines public.${name}`);
}

const STAND_INS = `
  SET TIME ZONE 'UTC';
  ${SUPABASE_DEFAULTS}
  CREATE TABLE public.job_board_postings (
    id text PRIMARY KEY, source text, company_token text, company text,
    effective_posted timestamptz, missing_since timestamptz, salary text, agency boolean NOT NULL DEFAULT false);
  CREATE INDEX ON public.job_board_postings (company_token);
  CREATE TABLE public.job_board_company_snapshots (
    company_token text, snapshot_date date, open_roles int, open_roles_served int, PRIMARY KEY (company_token, snapshot_date));
  CREATE TABLE public.job_board_board_state (company_token text, observed_on date, state text, PRIMARY KEY (company_token, observed_on));
  CREATE TABLE public.job_board_company_flow (
    company_token text, flow_date date, departures_untracked int, departures_removed int, arrivals_observed int,
    PRIMARY KEY (company_token, flow_date));
  CREATE TABLE public.showcase_excluded (company_token text PRIMARY KEY);
  CREATE TABLE public.layoff_filings (
    filing_id text PRIMARY KEY, source text NOT NULL, filer_raw text NOT NULL, event_date date NOT NULL, event_basis text NOT NULL,
    public_date date NOT NULL, public_basis text NOT NULL, source_read_at timestamptz NOT NULL, source_url text, source_name text NOT NULL,
    status text NOT NULL DEFAULT 'active', form text, pct numeric, headcount int, is_workforce_event boolean,
    state char(2), site_raw text, site_city text, workers int, effective_date date, event_type text, is_temporary boolean);
  CREATE TABLE public.layoff_matches (
    filing_id text REFERENCES public.layoff_filings(filing_id), company_token text, matched_via text, matched_norm text NOT NULL DEFAULT '',
    relation text NOT NULL DEFAULT 'filer', PRIMARY KEY (filing_id, company_token));
  CREATE TABLE public.layoff_board_names (
    vendor text, company_token text, display_name text NOT NULL, display_norm text NOT NULL DEFAULT '',
    mirrored_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (vendor, company_token));
  CREATE TABLE public.layoff_read_log (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, kind text, read_at timestamptz, ok boolean NOT NULL);
  CREATE TABLE public.layoff_feed_health (feed text, state char(2) NOT NULL DEFAULT '', last_ok_at timestamptz, extract_failed boolean,
    PRIMARY KEY (feed, state));
  CREATE TABLE public.company_financials (
    slug text PRIMARY KEY, cik bigint NOT NULL, ticker text NOT NULL, exchange text NOT NULL DEFAULT '', sec_name text NOT NULL DEFAULT '',
    currency text NOT NULL DEFAULT 'USD', series jsonb NOT NULL DEFAULT '[]', updated_at timestamptz NOT NULL DEFAULT now(), matched_source text);
  CREATE TABLE public.company_fact_cache (kind text, company_token text, facts jsonb, computed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (kind, company_token));
  CREATE TABLE public.job_board_long_open (id text PRIMARY KEY, source text NOT NULL, company_token text NOT NULL, posted_at timestamptz NOT NULL,
    agency boolean NOT NULL DEFAULT false);
  CREATE TABLE public.oflc_lca_wages (
    company_token text, fiscal_quarter text, filings_n int, source_file text, source_url text, coverage_from date, coverage_to date,
    published_on date, soc_code text, soc_title text, worksite_state text,
    wage_low_annual numeric, wage_high_annual numeric, wage_median_annual numeric);
`;

const READERS = [
  "employer_segment", "layoff_site_text", "get_company_growth", "get_company_financials",
  "get_employer_lca_wages", "get_employer_layoff_filings_all",
];

const q = (s: string | null) => (s === null ? "NULL" : `'${s.replace(/'/g, "''")}'`);

/** A 31-day served series ending today, with every ledger day in the growth window read ok. */
function board(tok: string, baseline: number, latest: number, opts: { ledgerSkip?: number; untracked?: number | null } = {}): string {
  const rows: string[] = [];
  for (let d = 30; d >= 0; d--) {
    const v = d > 0 ? baseline : latest;
    rows.push(`INSERT INTO public.job_board_company_snapshots VALUES (${q(tok)}, current_date - ${d}, ${v}, ${v});`);
  }
  for (let d = 8; d >= 0; d--) {
    if (opts.ledgerSkip === d) continue;
    rows.push(`INSERT INTO public.job_board_board_state VALUES (${q(tok)}, current_date - ${d}, 'ok');`);
  }
  if (opts.untracked !== null) {
    for (let d = 7; d >= 0; d--) {
      const u = d === 0 ? (opts.untracked ?? 0) : 0;
      rows.push(`INSERT INTO public.job_board_company_flow VALUES (${q(tok)}, current_date - ${d}, ${u}, 0, 0);`);
    }
  }
  return rows.join("\n");
}

function postings(tok: string, source: string, served: number, paid: number, extra: { agency?: boolean; missing?: number; company?: string } = {}): string {
  const rows: string[] = [];
  for (let i = 0; i < served; i++) {
    rows.push(`INSERT INTO public.job_board_postings VALUES (${q(`${tok}:${i}`)}, ${q(source)}, ${q(tok)}, ${q(extra.company ?? tok)},
      now() - interval '3 days', NULL, ${i < paid ? "'$100k'" : "NULL"}, ${extra.agency ? "true" : "false"});`);
  }
  for (let i = 0; i < (extra.missing ?? 0); i++) {
    rows.push(`INSERT INTO public.job_board_postings VALUES (${q(`${tok}:gone:${i}`)}, ${q(source)}, ${q(tok)}, ${q(tok)},
      now() - interval '40 days', now() - interval '2 days', NULL, false);`);
  }
  return rows.join("\n");
}

type Filing = { id: string; tok: string; source?: "state_warn" | "sec_8k_205"; daysAgo: number; publicDaysAgo?: number; workers?: number | null;
  status?: string; form?: string | null; workforce?: boolean | null };
function filing(f: Filing): string {
  const src = f.source ?? "state_warn";
  const warn = src === "state_warn";
  return `
    INSERT INTO public.layoff_filings (filing_id, source, filer_raw, event_date, event_basis, public_date, public_basis, source_read_at,
      source_url, source_name, status, form, is_workforce_event, state, site_raw, site_city, workers, event_type, is_temporary, headcount)
    VALUES (${q(f.id)}, '${src}', 'Filer of ${f.tok}', current_date - ${f.daysAgo}, '${warn ? "warn_notice_date" : "sec_report_date"}',
      current_date - ${f.publicDaysAgo ?? f.daysAgo}, '${warn ? "state_posted" : "sec_filed"}', now(),
      'https://example.gov/${f.id}', '${warn ? "State labor department" : "SEC EDGAR"}', '${f.status ?? "active"}',
      ${warn ? "NULL" : q(f.form ?? "8-K")}, ${warn ? "NULL" : String(f.workforce ?? true)},
      ${warn ? "'CA'" : "NULL"}, ${warn ? "'1 Main St'" : "NULL"}, ${warn ? "'San Jose'" : "NULL"},
      ${f.workers === undefined ? (warn ? 120 : "NULL") : f.workers === null ? "NULL" : f.workers}, ${warn ? "'layoff'" : "NULL"}, ${warn ? "false" : "NULL"},
      ${warn ? "NULL" : "300"});
    INSERT INTO public.layoff_matches (filing_id, company_token, matched_via, relation) VALUES (${q(f.id)}, ${q(f.tok)}, 'exact_multitoken', 'filer');`;
}

const SEED = [
  // acme: public, grew, SEC figures, H-1B filings, older roles, a fresh takedown record.
  `INSERT INTO public.layoff_board_names (vendor, company_token, display_name) VALUES ('greenhouse', 'acme', 'Acme Corp');`,
  board("acme", 10, 14),
  postings("acme", "greenhouse", 10, 6),
  `INSERT INTO public.company_financials (slug, cik, ticker, exchange, sec_name, series, matched_source, updated_at)
     VALUES ('acme', 1234567, 'ACMX', 'NYSE', 'ACME CORP', '[{"fy": 2025, "revenue": 120000000, "net_income": 9000000},
       {"fy": 2024, "revenue": 100000000, "net_income": -1000000}, {"fy": 2023, "revenue": 90000000, "net_income": 1}]', 'greenhouse', '2026-12-01');`,
  `INSERT INTO public.oflc_lca_wages VALUES ('acme', 'FY2026 Q3', 5, 'LCA_Disclosure_FY2026_Q3.xlsx', 'https://www.dol.gov/lca', '2026-04-01', '2026-06-30',
     '2026-08-01', '15-1252', 'Software Developers', 'CA', 120000, 180000, 150000);`,
  `INSERT INTO public.job_board_long_open VALUES ('acme:old1', 'greenhouse', 'acme', now() - interval '45 days', false),
     ('acme:old2', 'greenhouse', 'acme', now() - interval '60 days', false),
     ('acme:young', 'greenhouse', 'acme', now() - interval '10 days', false),
     ('acme:ancient', 'greenhouse', 'acme', now() - interval '100 days', false),
     ('acme:agency', 'greenhouse', 'acme', now() - interval '50 days', true);`,
  `INSERT INTO public.company_fact_cache VALUES ('fill_curve', 'acme', '{"filled_roles_90d": 12, "relisted_roles_90d": 1, "tracking_days": 60,
     "observability_bucket": "full_read", "multi_site_title_share": 0, "open_roles": 999, "sufficient": true}', now() - interval '1 hour');`,
  // quietco: no SEC match, steady.
  `INSERT INTO public.layoff_board_names (vendor, company_token, display_name) VALUES ('lever', 'quietco', 'Quiet Co');`,
  board("quietco", 20, 21),
  postings("quietco", "lever", 7, 0),
  `INSERT INTO public.job_board_postings VALUES ('quietco:blank', 'lever', 'quietco', 'Quiet Co', now() - interval '1 day', NULL, '   ', false);`,
  // shrinkco: a fall exactly at the bars (16 -> 12: -4, -25%), and layoffs including every refused kind and a tie.
  `INSERT INTO public.layoff_board_names (vendor, company_token, display_name) VALUES ('greenhouse', 'shrinkco', 'Shrink Co');`,
  board("shrinkco", 16, 12, { untracked: 0 }),
  postings("shrinkco", "greenhouse", 12, 3),
  filing({ id: "warn:b", tok: "shrinkco", daysAgo: 20, publicDaysAgo: 19 }),
  filing({ id: "warn:a", tok: "shrinkco", daysAgo: 20, publicDaysAgo: 19 }),
  filing({ id: "sec:200", tok: "shrinkco", source: "sec_8k_205", daysAgo: 200 }),
  filing({ id: "sec:exitcost", tok: "shrinkco", source: "sec_8k_205", daysAgo: 50, workforce: false }),
  filing({ id: "sec:amend", tok: "shrinkco", source: "sec_8k_205", daysAgo: 10, form: "8-K/A", status: "amendment" }),
  filing({ id: "warn:small", tok: "shrinkco", daysAgo: 15, workers: 30 }),
  filing({ id: "warn:unstated", tok: "shrinkco", daysAgo: 15, workers: null }),
  filing({ id: "warn:old", tok: "shrinkco", daysAgo: 400 }),
  filing({ id: "warn:rescinded", tok: "shrinkco", daysAgo: 12, status: "rescinded" }),
  // ourcut: the fall is our own removals.  noflow: removals uncounted.
  `INSERT INTO public.layoff_board_names (vendor, company_token, display_name) VALUES ('greenhouse', 'ourcut', 'Our Cut'), ('greenhouse', 'noflow', 'No Flow');`,
  board("ourcut", 20, 14, { untracked: 5 }),
  board("noflow", 20, 14, { untracked: null }),
  postings("ourcut", "greenhouse", 14, 0),
  postings("noflow", "greenhouse", 14, 0),
  // zeroroles: carried, every posting gone, served 0.
  `INSERT INTO public.layoff_board_names (vendor, company_token, display_name) VALUES ('ashby', 'zeroroles', 'Zero Roles');`,
  board("zeroroles", 0, 0),
  postings("zeroroles", "ashby", 0, 0, { missing: 4 }),
  // gapco: one ledger day missing; its takedown record is eight hours old.
  `INSERT INTO public.layoff_board_names (vendor, company_token, display_name) VALUES ('greenhouse', 'gapco', 'Gap Co');`,
  board("gapco", 10, 20, { ledgerSkip: 4 }),
  postings("gapco", "greenhouse", 5, 5),
  `INSERT INTO public.company_fact_cache VALUES ('fill_curve', 'gapco', '{"filled_roles_90d": 3}', now() - interval '8 hours');`,
  // twin: two hiring systems carry the token.  staffco: an agency.  usa: USAJOBS.
  `INSERT INTO public.layoff_board_names (vendor, company_token, display_name) VALUES ('greenhouse', 'twin', 'Twin A'), ('lever', 'twin', 'Twin B');`,
  board("twin", 10, 20),
  postings("twin", "greenhouse", 6, 6),
  filing({ id: "warn:twin", tok: "twin", daysAgo: 5 }),
  postings("staffco", "greenhouse", 8, 8, { agency: true }),
  filing({ id: "warn:staff", tok: "staffco", daysAgo: 5 }),
  postings("usa", "usajobs", 8, 8),
  // bigfiler: sixty notices in the window.
  `INSERT INTO public.layoff_board_names (vendor, company_token, display_name) VALUES ('greenhouse', 'bigfiler', 'Big Filer');`,
  postings("bigfiler", "greenhouse", 3, 0),
  ...Array.from({ length: 60 }, (_, i) => filing({ id: `warn:big:${String(i).padStart(2, "0")}`, tok: "bigfiler", daysAgo: 1 + i })),
  // mixed: one token, live postings from two hiring systems.  nomirror: postings, no mirror row.
  postings("mixed", "greenhouse", 3, 3),
  `INSERT INTO public.job_board_postings VALUES ('mixed:l', 'lever', 'mixed', 'Mixed', now() - interval '1 day', NULL, NULL, false);`,
  postings("nomirror", "greenhouse", 5, 1),
  // phantom: nobody carries it, yet an alias filing and an H-1B row name it.
  filing({ id: "warn:phantom", tok: "phantom", daysAgo: 5 }),
  `INSERT INTO public.oflc_lca_wages VALUES ('phantom', 'FY2026 Q3', 9, 'f.xlsx', 'https://www.dol.gov/lca', '2026-04-01', '2026-06-30',
     '2026-08-01', '15-1252', 'Software Developers', 'CA', 1, 2, 1);`,
  // gapyear: two fiscal years that are not consecutive.
  `INSERT INTO public.layoff_board_names (vendor, company_token, display_name) VALUES ('greenhouse', 'gapyear', 'Gap Year');`,
  postings("gapyear", "greenhouse", 1, 0),
  `INSERT INTO public.company_financials (slug, cik, ticker, sec_name, series, matched_source)
     VALUES ('gapyear', 7654321, 'GAPY', 'GAP YEAR INC', '[{"fy": 2025, "revenue": 50}, {"fy": 2022, "revenue": 80}]', 'greenhouse');`,
  // The layoff reads on cadence.
  `INSERT INTO public.layoff_read_log (kind, read_at, ok) VALUES ('warn', now() - interval '20 hours', true);`,
  `INSERT INTO public.layoff_feed_health (feed, state, last_ok_at, extract_failed) VALUES ('bln_raw', 'CA', now() - interval '1 day', false);`,
  `INSERT INTO public.layoff_read_log (kind, read_at, ok) VALUES ('edgar_atom', now() - interval '1 hour', true), ('edgar_atom', now() - interval '10 minutes', false);`,
  `INSERT INTO public.layoff_feed_health (feed, state, last_ok_at, extract_failed) VALUES ('bln_etl', '', now() - interval '1 day', false);`,
].join("\n");

type Fact = {
  key: string; polarity: string; direction: string | null; date: string | null; date_basis: string;
  source: { kind: string; name: string; url: string | null }; rests_on: { n: number; unit: string };
  figures: Record<string, unknown>; surfaces: string[];
};
type Outlook = {
  token: string | null; employer: string | null; kind: string; sec: { matched: boolean; cik?: number; sec_name?: string } | null;
  facts: Fact[]; unread: Array<{ key: string; reason: string }>; layoffs: { total: number; workforce: number; returned: number; window_days: number };
  record: { computed_at: string; gate: string; row: Record<string, unknown> } | null;
  summary: { growth: number; caution: number; window_days: number; layoff_window_days: number; cautions_fully_read: boolean } | null;
  parameters: { layoff_days: number; fall_is_caution: boolean };
};

let db: PGlite;
const outlook = async (tok: string, args = ""): Promise<Outlook> =>
  ((await db.query<{ o: Outlook }>(`SELECT public.employer_outlook(${q(tok)}${args}) AS o`)).rows[0]).o;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STAND_INS);
  for (const r of READERS) await db.exec(newestDefinition(r));
  await db.exec(SEED);
  await db.exec(OUTLOOK);
});

describe("an outlook is dated facts and never a grade", () => {
  it("every fact carries its date, its basis, a source and the count it rests on", async () => {
    for (const tok of ["acme", "quietco", "shrinkco", "bigfiler", "gapco", "zeroroles"]) {
      const o = await outlook(tok);
      for (const f of o.facts) {
        expect(f.date, `${tok}/${f.key} has no date`).toMatch(/^\d{4}-\d{2}-\d{2}/);
        expect(f.date_basis, `${tok}/${f.key} names no date basis`).toMatch(/^[a-z_]+$/);
        expect(["growth", "caution", "context"]).toContain(f.polarity);
        expect([null, "up", "down", "steady"]).toContain(f.direction);
        expect(f.source.kind, `${tok}/${f.key} names no source`).toBeTruthy();
        expect(f.source.name).toBeTruthy();
        expect(Number.isInteger(f.rests_on.n) && f.rests_on.n >= 0, `${tok}/${f.key} rests on no count`).toBe(true);
        expect(f.rests_on.unit).toBeTruthy();
        expect(f.surfaces.length).toBeGreaterThan(0);
      }
    }
  });

  it("no answer holds a grade, a score, investment language, a ticker or net income", async () => {
    const BANNED = /\b(grade|score|rating|rank|good|bad|great|poor|healthy|risky|safe|avoid|recommend\w*|invest\w*|stock|shares|buy|sell|bullish|bearish|ticker|exchange|net_income)\b/i;
    for (const tok of ["acme", "quietco", "shrinkco", "ourcut", "noflow", "zeroroles", "gapco", "twin", "staffco", "usa", "bigfiler", "ghost"]) {
      const text = JSON.stringify(await outlook(tok));
      expect(text, tok).not.toMatch(BANNED);
      expect(text, `${tok}: the ticker leaked`).not.toContain("ACMX");
      expect(text, `${tok}: net income leaked`).not.toContain("9000000");
      expect(text, `${tok}: the raw open_roles count leaked from the cache`).not.toContain("\"open_roles\":");
    }
  });

  it("a public company with filings: growth, revenue by load day, pay k of n, older roles, H-1B, the record's inputs", async () => {
    const o = await outlook("acme");
    expect(o.kind).toBe("employer");
    expect(o.employer).toBe("Acme Corp");
    expect(o.sec).toEqual({ matched: true, cik: 1234567, sec_name: "ACME CORP" });
    const by = Object.fromEntries(o.facts.map((f) => [f.key, f]));
    expect(by.roles_up).toMatchObject({ polarity: "growth", direction: "up", date_basis: "our_daily_count_day", figures: { from: 10, to: 14, net: 4 } });
    expect(by.revenue).toMatchObject({ polarity: "context", direction: "up", date: "2026-12-01", date_basis: "sec_figures_loaded_day",
      rests_on: { n: 2 }, figures: { years: [{ fy: 2025, revenue: 120000000 }, { fy: 2024, revenue: 100000000 }] } });
    expect(by.pay_stated).toMatchObject({ figures: { k: 6, n: 10 }, rests_on: { n: 10, unit: "open roles" } });
    // Held back until the owner's O4 yes: the older-roles table stays read by its own code only.
    expect(by.older_listings).toBeUndefined();
    expect(by.h1b_filings).toMatchObject({ date: "2026-08-01", date_basis: "dol_file_published", rests_on: { n: 5 } });
    expect(o.record?.gate).toBe("src/lib/hiring-record-gate.ts");
    expect(o.record?.row).toEqual({ filled_roles_90d: 12, relisted_roles_90d: 1, tracking_days: 60, observability_bucket: "full_read", multi_site_title_share: 0, sufficient: true });
    expect(o.summary).toMatchObject({ growth: 1, caution: 0, window_days: 365, layoff_window_days: 365, cautions_fully_read: true });
    expect(o.unread).toEqual([]);
  });

  it("a company with no SEC match gets its board evidence only", async () => {
    const o = await outlook("quietco");
    expect(o.sec).toEqual({ matched: false });
    expect(o.facts.map((f) => f.key).sort()).toEqual(["pay_stated", "roles_steady"]);
    expect(o.facts.find((f) => f.key === "pay_stated")?.figures, "a blank salary is not pay stated").toEqual({ k: 0, n: 8 });
    expect(o.facts.every((f) => f.source.kind === "board")).toBe(true);
    expect(o.facts.find((f) => f.key === "roles_steady")).toMatchObject({ polarity: "context", direction: "steady" });
    expect(JSON.stringify(o)).not.toMatch(/private/i);
  });

  it("an employer with layoffs: cautions first, newest first, ties by filing id, every refused kind left out", async () => {
    const o = await outlook("shrinkco");
    const keys = o.facts.map((f) => f.key);
    // Cautions (the fall at today's date, then the layoffs newest first) before any context line.
    expect(keys.slice(0, 4)).toEqual(["roles_down", "layoff", "layoff", "layoff"]);
    const lay = o.facts.filter((f) => f.key === "layoff");
    expect(lay.map((f) => f.source.url)).toEqual([
      "https://example.gov/warn:a", "https://example.gov/warn:b", "https://example.gov/sec:200",
    ]);
    expect(lay[0]).toMatchObject({ polarity: "caution", direction: "down", date_basis: "warn_notice_date", source: { kind: "state_warn" },
      figures: { site: "1 Main St, San Jose", workers: 120, temporary: false, workforce: true } });
    const exit = o.facts.find((f) => f.key === "exit_cost_filing");
    expect(exit, "an exit-cost 8-K is still listed").toMatchObject({ polarity: "context", direction: null, figures: { workforce: false } });
    expect(o.facts.find((f) => f.key === "roles_down")).toMatchObject({ figures: { from: 16, to: 12, net: -4, our_removals: 0 } });
    expect(o.summary).toMatchObject({ growth: 0, caution: 4, window_days: 365, cautions_fully_read: true });
    expect(o.layoffs).toMatchObject({ total: 4, workforce: 3, returned: 4, window_days: 365 });
  });

  it("every layoff the company page lists, the outlook lists", async () => {
    for (const tok of ["shrinkco", "bigfiler"]) {
      const page = (await db.query<{ la_source_url: string }>(`SELECT la_source_url FROM public.get_employer_layoff_filings_all(${q(tok)})`)).rows.map((r) => r.la_source_url);
      expect(page.length, `${tok}: the lander shows nothing, so the check proves nothing`).toBeGreaterThan(0);
      const filings = (o: Outlook) => o.facts.filter((f) => f.key === "layoff" || f.key === "exit_cost_filing").map((f) => f.source.url);
      const mine = new Set(filings(await outlook(tok)));
      for (const u of page) expect(mine.has(u), `${tok}: ${u} is on the company page and missing from the outlook`).toBe(true);
    }
    // Over the lander's own 90 days and under its 20-row cap, the two lists are the same list.
    const page = (await db.query<{ la_source_url: string }>(`SELECT la_source_url FROM public.get_employer_layoff_filings_all('shrinkco')`)).rows.map((r) => r.la_source_url);
    const ninety = (await outlook("shrinkco", ", 90")).facts.filter((f) => f.key === "layoff" || f.key === "exit_cost_filing").map((f) => f.source.url);
    expect([...ninety].sort()).toEqual([...page].sort());
  });

  it("every layoff in the window is counted, the ones past the row cap included", async () => {
    const o = await outlook("bigfiler");
    expect(o.layoffs).toMatchObject({ total: 60, returned: CFG.OUTLOOK_LAYOFF_ROWS_MAX });
    expect(o.facts.filter((f) => f.key === "layoff")).toHaveLength(CFG.OUTLOOK_LAYOFF_ROWS_MAX);
    expect(o.summary?.caution).toBe(60);
  });

  it("O1: the layoff window is an argument, clamped to what the prune keeps", async () => {
    const ninety = await outlook("shrinkco", ", 90");
    expect(ninety.facts.filter((f) => f.key === "layoff").map((f) => f.source.url)).not.toContain("https://example.gov/sec:200");
    expect(ninety.layoffs.total).toBe(3);
    expect(ninety.parameters.layoff_days).toBe(90);
    expect(ninety.summary?.layoff_window_days).toBe(90);
    expect((await outlook("shrinkco", ", 99999")).parameters.layoff_days).toBe(365);
    expect((await outlook("shrinkco", ", -5")).parameters.layoff_days).toBe(1);
    expect((await outlook("shrinkco", ", 99999")).layoffs.total, "the 400-day-old notice stays out").toBe(4);
  });

  it("O2: a fall returned as context is not counted", async () => {
    const o = await outlook("shrinkco", ", 365, false");
    expect(o.facts.find((f) => f.key === "roles_down")).toMatchObject({ polarity: "context", direction: "down" });
    expect(o.summary?.caution).toBe(3);
  });

  it("a fall our own removals explain, or whose removals we cannot count, is unread and never a caution", async () => {
    const ours = await outlook("ourcut");
    expect(ours.facts.map((f) => f.key)).not.toContain("roles_down");
    expect(ours.unread).toContainEqual({ key: "open_roles", reason: "fall_is_our_removals" });
    expect(ours.summary).toMatchObject({ caution: 0, cautions_fully_read: false });
    const none = await outlook("noflow");
    expect(none.facts.map((f) => f.key)).not.toContain("roles_down");
    expect(none.unread).toContainEqual({ key: "open_roles", reason: "our_removals_uncounted" });
    expect(none.summary?.cautions_fully_read).toBe(false);
  });

  it("a fall one role short of the bar is steady, not down (the bar is inclusive, as the rise's is)", async () => {
    await db.exec(`${board("justshort", 16, 13, { untracked: 0 })}
      INSERT INTO public.layoff_board_names (vendor, company_token, display_name) VALUES ('greenhouse', 'justshort', 'Just Short');`);
    const o = await outlook("justshort");
    expect(o.facts.map((f) => f.key)).toEqual(["roles_steady"]);
  });

  it("a token nobody carries answers unknown with no fact: empty, never invented", async () => {
    for (const tok of ["ghost", "phantom"]) {
      const o = await outlook(tok);
      expect(o.kind, tok).toBe("unknown");
      expect(o.facts, `${tok}: a filing or H-1B row naming a board nobody carries is not an outlook`).toEqual([]);
      expect(o.summary, tok).toBeNull();
    }
  });

  it("a board outside the name matcher's mirror says its layoff count is not complete", async () => {
    const o = await outlook("nomirror");
    expect(o.kind).toBe("employer");
    expect(o.unread).toContainEqual({ key: "layoffs", reason: "board_not_in_matcher" });
    expect(o.summary?.cautions_fully_read).toBe(false);
  });

  it("revenue across fiscal years that are not consecutive states no direction", async () => {
    const rev = (await outlook("gapyear")).facts.find((f) => f.key === "revenue");
    expect(rev).toMatchObject({ direction: null, rests_on: { n: 2 } });
  });

  it("zero open roles: no pay line, the reason said; the growth half unread", async () => {
    const o = await outlook("zeroroles");
    expect(o.kind).toBe("employer");
    expect(o.facts).toEqual([]);
    expect(o.unread).toContainEqual({ key: "pay_stated", reason: "no_open_roles", n: 0 });
    expect(o.unread).toContainEqual({ key: "open_roles", reason: "too_small" });
  });

  it("a ledger gap and a stale takedown record are unread, and the zero is not presented as complete", async () => {
    const o = await outlook("gapco");
    expect(o.facts.map((f) => f.key)).toEqual(["pay_stated"]);
    expect(o.unread).toContainEqual({ key: "open_roles", reason: "ledger_gap" });
    expect(o.unread).toContainEqual(expect.objectContaining({ key: "takedown_record", reason: "stale" }));
    expect(o.record).toBeNull();
    expect(o.summary).toMatchObject({ caution: 0, cautions_fully_read: false });
  });

  it("a shared token, an agency's board and USAJOBS answer their kind and no fact", async () => {
    for (const [tok, kind] of [["twin", "collision"], ["mixed", "collision"], ["staffco", "agency"], ["usa", "usajobs"]] as const) {
      const o = await outlook(tok);
      expect(o.kind, tok).toBe(kind);
      expect(o.facts, tok).toEqual([]);
      expect(o.summary, tok).toBeNull();
    }
  });

  it("a bad token is refused, not read", async () => {
    expect((await outlook("")).kind).toBe("refused");
    expect((await outlook("x".repeat(201))).kind).toBe("refused");
  });

  it("a layoff read past its cadence leaves the filings listed and says the count is not complete", async () => {
    const warnCase = async (break_: string, heal: string, reason: string, states: string[] = []) => {
      await db.exec(break_);
      try {
        const o = await outlook("shrinkco");
        expect(o.facts.filter((f) => f.key === "layoff"), reason).toHaveLength(3);
        expect(o.unread, reason).toContainEqual(expect.objectContaining({ key: "layoff_warn", reason, states }));
        expect(o.summary?.cautions_fully_read, reason).toBe(false);
      } finally {
        await db.exec(heal);
      }
      expect((await outlook("shrinkco")).summary?.cautions_fully_read, `${reason}: healed`).toBe(true);
    };
    // The poller has not read WARN in four days, though the ETL metadata row is fresh.
    await warnCase(`UPDATE public.layoff_read_log SET read_at = now() - interval '4 days' WHERE kind = 'warn';`,
      `UPDATE public.layoff_read_log SET read_at = now() - interval '20 hours' WHERE kind = 'warn';`, "read_overdue");
    // One state's extract failed.
    await warnCase(`UPDATE public.layoff_feed_health SET extract_failed = true WHERE feed = 'bln_raw' AND state = 'CA';`,
      `UPDATE public.layoff_feed_health SET extract_failed = false WHERE feed = 'bln_raw' AND state = 'CA';`, "state_feeds_failing", ["CA"]);
    // One state's last ok read is past the cadence.
    await warnCase(`UPDATE public.layoff_feed_health SET last_ok_at = now() - interval '5 days' WHERE feed = 'bln_raw' AND state = 'CA';`,
      `UPDATE public.layoff_feed_health SET last_ok_at = now() - interval '1 day' WHERE feed = 'bln_raw' AND state = 'CA';`, "state_feeds_failing", ["CA"]);
    // The ETL reports a failed extract.
    await warnCase(`UPDATE public.layoff_feed_health SET extract_failed = true WHERE feed = 'bln_etl';`,
      `UPDATE public.layoff_feed_health SET extract_failed = false WHERE feed = 'bln_etl';`, "extract_failed");
    await db.exec(`DELETE FROM public.layoff_read_log WHERE kind = 'edgar_atom' AND ok;`);
    const o = await outlook("acme");
    expect(o.unread).toContainEqual(expect.objectContaining({ key: "layoff_sec", reason: "read_overdue" }));
    expect(o.summary?.cautions_fully_read).toBe(false);
    await db.exec(`INSERT INTO public.layoff_read_log (kind, read_at, ok) VALUES ('edgar_atom', now() - interval '1 hour', true);`);
  });
});

describe("the outlook answers only the service role this round", () => {
  for (const role of ["anon", "authenticated"]) {
    it(`${role} cannot execute it`, async () => {
      await db.exec(`SET ROLE ${role}`);
      try {
        await expect(db.query(`SELECT public.employer_outlook('acme')`)).rejects.toThrow(/permission denied/);
      } finally {
        await db.exec("RESET ROLE");
      }
    });
  }

  it("service_role can, and PUBLIC holds nothing", async () => {
    await db.exec("SET ROLE service_role");
    try {
      const r = await db.query<{ o: Outlook }>(`SELECT public.employer_outlook('acme') AS o`);
      expect(r.rows[0].o.kind).toBe("employer");
    } finally {
      await db.exec("RESET ROLE");
    }
    const acl = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM pg_proc p, aclexplode(p.proacl) a
      WHERE p.proname = 'employer_outlook' AND a.grantee = 0`);
    expect(acl.rows[0].n).toBe(0);
  });

  it("the grants are plain statements the ACL replay reads", () => {
    const code = sqlCodeOf(OUTLOOK);
    expect(code).toMatch(/^REVOKE ALL ON FUNCTION public\.employer_outlook\(text, integer, boolean\) FROM PUBLIC, anon, authenticated;$/m);
    expect(code).toMatch(/^GRANT EXECUTE ON FUNCTION public\.employer_outlook\(text, integer, boolean\) TO service_role;$/m);
    expect(code).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.employer_outlook[^;]*\b(anon|authenticated)\b/);
  });
});

describe("the migration refuses a layoff reader that drifted from the predicates it copies", () => {
  it("raises when the lander reader's body no longer holds one of them", async () => {
    const d = new PGlite();
    await d.exec(STAND_INS);
    for (const r of READERS) {
      const def = newestDefinition(r);
      await d.exec(r === "get_employer_layoff_filings_all" ? def.replace("f.status = 'active'", "f.status IN ('active', 'amended')") : def);
    }
    await expect(d.exec(OUTLOOK)).rejects.toThrow(/no longer holds/);
    await d.close();
  });
});

describe("the reader's code and its mirror", () => {
  const code = sqlCodeOf(OUTLOOK);

  it("opens with Lovable's cron review marker", () => {
    expect(OUTLOOK.split("\n")[0]).toMatch(/^-- lovable-cron-fallback-reviewed: \S/);
  });

  it("never reads the ungated seven-day difference, the company intel reader or Measure B", () => {
    expect(code).not.toMatch(/net_7d|get_company_intel|measure_b|ghost/i);
    expect(code, "the outlook computes no fill curve; it reads the cache only").not.toMatch(/get_company_fill_curve|api_expensive_take|INSERT INTO|UPDATE public|DELETE FROM/i);
  });

  it("src/config/outlook.ts mirrors the SQL's constants and defaults", () => {
    const c = (name: string) => {
      const m = new RegExp(`${name}\\s+constant\\s+\\w+\\s*:=\\s*(?:interval\\s*)?'?([0-9.]+)`).exec(code);
      if (!m) throw new Error(`${name} is not in the migration`);
      return Number(m[1]);
    };
    expect(c("c_summary_days")).toBe(CFG.OUTLOOK_SUMMARY_DAYS);
    expect(c("c_layoff_days_max")).toBe(CFG.OUTLOOK_LAYOFF_DAYS_MAX);
    expect(c("c_layoff_rows_max")).toBe(CFG.OUTLOOK_LAYOFF_ROWS_MAX);
    expect(c("c_fall_min_net")).toBe(CFG.OUTLOOK_FALL_MIN_NET);
    expect(c("c_fall_min_rate")).toBe(CFG.OUTLOOK_FALL_MIN_RATE);
    expect(c("c_pay_min_roles")).toBe(CFG.OUTLOOK_PAY_MIN_ROLES);
    expect(c("c_record_fresh")).toBe(CFG.OUTLOOK_RECORD_FRESH_HOURS);
    expect(c("c_sec_cadence")).toBe(CFG.OUTLOOK_SEC_CADENCE_HOURS);
    expect(c("c_warn_cadence")).toBe(CFG.OUTLOOK_WARN_CADENCE_DAYS);
    expect(code).toMatch(new RegExp(`p_layoff_days integer DEFAULT ${CFG.OUTLOOK_LAYOFF_DAYS}\\b`));
    expect(code).toMatch(new RegExp(`p_fall_is_caution boolean DEFAULT ${CFG.OUTLOOK_FALL_IS_CAUTION}\\b`));
    expect(code).toMatch(new RegExp(`COALESCE\\(p_layoff_days, ${CFG.OUTLOOK_LAYOFF_DAYS}\\), 1\\), c_layoff_days_max\\)`));
    expect(CFG.OUTLOOK_READ_FOR_AUTOMATED_AGENTS).toBe(false);
  });
});
