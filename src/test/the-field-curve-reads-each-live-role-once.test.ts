// @vitest-environment node
/**
 * THE FIELD CURVE READS EACH LIVE ROLE ONCE (20261230190000, Lovable Cloud
 * cost round 2).
 *
 * get_category_fill_curve(90, 300) is the heaviest part of the hourly
 * refresh-stats-cache job. 20261230190000 holds the live arm on its own
 * instead of copying every live role through the seen-again test, the
 * came-back grouping and a second materialised risk set, neither of which can
 * change a live row. The promise is that nothing the curve returns moves, so
 * this guard runs the definition it replaces (20261112192500, renamed _was)
 * and the new one over the SAME data, inside one transaction (one now()), and
 * requires every row and every column, as text and in order, to be equal:
 *
 *   * an empty database;
 *   * seeded random boards of every bucket, with watch floors, truncated days,
 *     snapshots, unstamped and suspect batches, age-outs sharing a pass's
 *     instant, posting ids that close twice, come back live or move boards,
 *     undated rows, uncategorised rows, and roles posted after they closed;
 *   * one dataset sized so the pages' (90, 300) variant answers;
 *   * rows placed exactly on the window, cohort and watch-floor edges;
 * at six (p_days, p_min_n) variants and four session time zones.
 *
 * The data is shown to exercise the change: six deliberately broken copies
 * of the new body (the served-again witness dropped, the witness taken from an
 * uncategorised live row, uncategorised live rows let into the risk set, the
 * seen-again seek on the postings key dropped, and the same seek kept from
 * live postings -- the seek now carries the live sightings seen_last no
 * longer reads, and the closed-twice came-back witness dropped) each
 * disagree with the old answer
 * somewhere in the same suite.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { SUPABASE_DEFAULTS } from "./helpers/supabase-defaults";

vi.setConfig({ hookTimeout: 240_000, testTimeout: 240_000 });

const MIGRATIONS = resolve(__dirname, "../../supabase/migrations");
const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
const fileOf = (prefix: string) => files.find((f) => f.startsWith(prefix))!;
const mig = (prefix: string) => readFileSync(resolve(MIGRATIONS, fileOf(prefix)), "utf8");
const OLD = mig("20261112192500_");
const NEW_FILE = fileOf("20261230190000_");
const NEW = mig("20261230190000_");

const SCHEMA = `
  SET TIME ZONE 'UTC';
  ${SUPABASE_DEFAULTS}
  CREATE TABLE public.job_board_postings (
    id text PRIMARY KEY, source text, company_token text, category text NOT NULL DEFAULT 'other',
    posted_at timestamptz, effective_posted timestamptz, first_seen timestamptz NOT NULL DEFAULT now(),
    last_seen timestamptz, missing_since timestamptz);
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
    bucket text NOT NULL CHECK (bucket IN ('full_read','lap_proven','lap_pending','unprovable','unobserved')),
    lap_w0 timestamptz, as_of timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.job_board_board_watch (
    company_token text PRIMARY KEY, first_observed_on date NOT NULL, first_observed_basis text NOT NULL,
    is_censored boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.job_board_board_state (
    company_token text NOT NULL, observed_on date NOT NULL DEFAULT current_date, source text NOT NULL DEFAULT '',
    observed_at timestamptz NOT NULL DEFAULT now(), live_count integer, stored_count integer, feed_total integer,
    state text NOT NULL DEFAULT 'ok', PRIMARY KEY (company_token, observed_on));
  CREATE INDEX ON public.job_board_closures (closed_at);
  CREATE INDEX ON public.job_board_closures (company_token, closed_at);
  CREATE INDEX ON public.job_board_exits (exited_at);
`;
const TABLES = `public.job_board_postings, public.job_board_closures, public.job_board_exits,
  public.job_board_company_snapshots, public.job_board_board_observability, public.job_board_board_watch,
  public.job_board_board_state`;

// ── a seeded generator (mulberry32) ─────────────────────────────────────────
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const DAY = 86400;
const q = (s: string | null) => (s === null ? "NULL" : `'${s.replace(/'/g, "''")}'`);
const ago = (sec: number | null) => (sec === null ? "NULL" : `now() - interval '${sec.toFixed(6)} seconds'`);

type Shape = { seed: number; boards: number; live: number; closures: number; exits: number; blankShare?: number };
function dataset({ seed, boards, live, closures, exits, blankShare = 1 / 7 }: Shape): string {
  const r = rng(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const cat = () => (r() < blankShare ? "" : pick(["engineering", "engineering", "sales", "science", "operations", "other"]));
  const buckets = ["full_read", "full_read", "full_read", "lap_proven", "lap_pending", "unprovable", null];
  const obs: string[] = [], watch: string[] = [], state: string[] = [], snap: string[] = [];
  const c: string[] = [], e: string[] = [], p: string[] = [];
  for (let b = 0; b < boards; b++) {
    const tok = `b${b}`;
    const bucket = buckets[b % buckets.length];
    if (bucket) obs.push(`(${q(tok)}, ${q(bucket)})`);
    if (bucket === "full_read" && r() < 0.85) watch.push(`(${q(tok)}, current_date - ${int(20, 160)}, 'company_snapshot')`);
    if (r() < 0.4) state.push(`(${q(tok)}, current_date - ${int(5, 130)}, 'truncated')`);
    state.push(`(${q(tok)}, current_date - ${int(131, 140)}, 'ok')`);
    const nLive = Math.max(1, Math.round(live * (0.3 + r() * 1.4)));
    const nClose = Math.max(1, Math.round(closures * (0.3 + r() * 1.4)));
    const nExit = Math.max(0, Math.round(exits * (0.3 + r() * 1.4)));
    if (r() < 0.7) for (const k of [3, 18, 33]) snap.push(`(${q(tok)}, current_date - ${k}, ${Math.round(nLive * (0.2 + r() * 1.5))})`);
    const space = Math.round((nLive + nClose) * 1.3) + 5;
    // board passes: one instant per pass, shared by its takedowns and its age-outs
    const passes = Array.from({ length: 14 }, () => r() * 185 * DAY);
    const stamp = passes.map(() => (r() < 0.5 ? null : int(1, 5000)));
    const suspect = passes.map(() => (r() < 0.12 ? "true" : r() < 0.5 ? "NULL" : "false"));
    const id = () => (r() < 0.04 ? `b${int(0, boards - 1)}:${int(0, space)}` : `${tok}:${int(0, space)}`);
    const ids = new Set<string>();
    while (ids.size < Math.min(nLive, space)) ids.add(`${tok}:${int(0, space)}`);
    for (const pid of ids) {
      const posted = r() < 0.15 ? null : r() * 120 * DAY;
      const first = posted === null ? r() * 100 * DAY : Math.max(0, posted - r() * 20 * DAY);
      const missing = r() < 0.15 ? r() * 10 * DAY : null;
      p.push(`(${q(pid)}, 'gh', ${q(tok)}, ${q(cat())}, ${ago(posted)}, ${ago(posted ?? first)}, ${ago(first)}, now(), ${ago(missing)})`);
    }
    for (let i = 0; i < nClose; i++) {
      const pi = int(0, passes.length - 1);
      const closed = r() < 0.75 ? passes[pi] : r() * 185 * DAY;
      const posted = r() < 0.15 ? null : closed + (r() < 0.05 ? -r() * 3 * DAY : r() * 70 * DAY);
      const first = posted === null ? (r() < 0.5 ? null : closed + r() * 30 * DAY) : Math.max(closed, posted - r() * 15 * DAY);
      const basis = pick(["full_read", "full_read", "lap", null, "lap_backfill"]);
      c.push(`(${q(id())}, 'gh', ${q(tok)}, ${q(cat())}, ${ago(first)}, ${ago(posted)}, ${ago(closed)}, ${r() < 0.12}, ${suspect[pi]}, ${stamp[pi] ?? "NULL"}, ${q(basis)})`);
    }
    for (let i = 0; i < nExit; i++) {
      const at = r() < 0.6 ? passes[int(0, passes.length - 1)] : r() * 185 * DAY;
      const posted = r() < 0.2 ? null : at + (25 + r() * 10) * DAY;
      const reason = pick(["aged_out", "aged_out", "board_dormant", "untracked", "removed", "backdated"]);
      e.push(`(${q(id())}, 'gh', ${q(tok)}, ${q(cat())}, ${q(reason)}, ${ago(at)}, ${ago(posted)})`);
    }
  }
  const chunks = (rows: string[], head: string) => {
    const s: string[] = [];
    for (let i = 0; i < rows.length; i += 1000) s.push(`${head} VALUES ${rows.slice(i, i + 1000).join(",\n")};`);
    return s.join("\n");
  };
  return [
    chunks(obs, "INSERT INTO public.job_board_board_observability (company_token, bucket)"),
    chunks(watch, "INSERT INTO public.job_board_board_watch (company_token, first_observed_on, first_observed_basis)"),
    chunks(state, "INSERT INTO public.job_board_board_state (company_token, observed_on, state)"),
    chunks(snap, "INSERT INTO public.job_board_company_snapshots (company_token, snapshot_date, open_roles)"),
    chunks(p, "INSERT INTO public.job_board_postings (id, source, company_token, category, posted_at, effective_posted, first_seen, last_seen, missing_since)"),
    chunks(c, "INSERT INTO public.job_board_closures (posting_id, source, company_token, category, first_seen, posted_at, closed_at, superseded, suspect, batch_live_before, absence_basis)"),
    chunks(e, "INSERT INTO public.job_board_exits (posting_id, source, company_token, category, exit_reason, exited_at, posted_at)"),
  ].join("\n");
}

/** Rows on the edges, written in the same transaction as the reads so now() is the reads' now(). */
const EDGES = (() => {
  const cohortFrom = `GREATEST((now() - interval '90 days')::date + 1, DATE '2026-09-06' - 30)`;
  const at = (expr: string) => `(${expr})`;
  const mid = (d: string) => `((${d})::timestamp AT TIME ZONE 'UTC')`;
  const instants = [
    "now() - interval '90 days'", "now() - interval '90 days' + interval '1 microsecond'",
    "now() - interval '90 days' - interval '1 microsecond'",
    mid("current_date - 29"), `${mid("current_date - 29")} - interval '1 microsecond'`,
    mid(cohortFrom), `${mid(cohortFrom)} - interval '1 microsecond'`,
    `${mid(`${cohortFrom} - 90`)}`, `${mid(`${cohortFrom} - 90`)} - interval '1 microsecond'`,
    "now() - interval '14 days'", "now() - interval '30 days'", "now() - interval '31 days'", "now()",
  ];
  const rows: string[] = [];
  rows.push(`INSERT INTO public.job_board_board_observability (company_token, bucket) VALUES ('E1','full_read'),('E2','full_read'),('E3','lap_proven');`);
  rows.push(`INSERT INTO public.job_board_board_watch (company_token, first_observed_on, first_observed_basis) VALUES ('E1', current_date - 100, 'company_snapshot'),('E2', current_date - 45, 'company_snapshot');`);
  rows.push(`INSERT INTO public.job_board_board_state (company_token, observed_on, state) VALUES ('E2', current_date - 40, 'truncated');`);
  rows.push(`INSERT INTO public.job_board_company_snapshots VALUES ('E1', current_date - 3, 400), ('E2', current_date - 3, 4);`);
  let n = 0;
  for (const tok of ["E1", "E2", "E3"]) {
    for (const closed of instants) {
      for (const posted of instants) {
        n++;
        const pid = `${tok}:${n % 37}`;
        rows.push(`INSERT INTO public.job_board_closures (posting_id, source, company_token, category, first_seen, posted_at, closed_at, superseded, suspect, batch_live_before, absence_basis)
          VALUES ('${pid}', 'gh', '${tok}', '${n % 3 ? "engineering" : "sales"}', ${at(posted)}, ${at(posted)} - interval '1 day', ${at(closed)}, ${n % 11 === 0}, ${n % 13 === 0 ? "true" : "NULL"}, ${n % 2 ? 9 : "NULL"}, 'full_read');`);
        rows.push(`INSERT INTO public.job_board_exits (posting_id, source, company_token, category, exit_reason, exited_at, posted_at)
          VALUES ('${tok}:x${n % 41}', 'gh', '${tok}', 'engineering', '${n % 4 ? "aged_out" : "untracked"}', ${at(closed)}, ${at(posted)});`);
      }
    }
    for (let i = 0; i < instants.length; i++) {
      rows.push(`INSERT INTO public.job_board_postings (id, source, company_token, category, posted_at, effective_posted, first_seen, last_seen)
        VALUES ('${tok}:${i}', 'gh', '${tok}', '${i % 4 ? "engineering" : ""}', ${at(instants[i])}, ${at(instants[i])}, ${at(instants[(i + 3) % instants.length])}, now())
        ON CONFLICT (id) DO NOTHING;`);
    }
  }
  return rows.join("\n");
})();

const VARIANTS: [number, number][] = [[90, 300], [90, 25], [60, 25], [30, 25], [7, 0], [365, 25]];
const ZONES = ["UTC", "America/Los_Angeles", "Pacific/Kiritimati", "Pacific/Pago_Pago"];

let db: PGlite;
const rowsOf = async (fn: string, d: number, n: number) =>
  (await db.query<{ j: string }>(`SELECT row_to_json(x)::text AS j FROM public.${fn}(${d}, ${n}) x`)).rows.map((r) => r.j);

type Diff = { shape: string; zone: string; variant: string; was: string[]; now: string[] };
const results: Diff[] = [];
const mutantDiffers: Record<string, number> = { m1: 0, m3: 0, m4: 0, m5: 0, m6: 0, m7: 0 };

/** Every variant in every zone, both definitions (and the mutants) in one transaction. */
async function compareAll(shape: string, setup?: string) {
  for (const zone of ZONES) {
    await db.exec("BEGIN");
    if (setup) await db.exec(setup);
    await db.exec(`SET LOCAL TIME ZONE '${zone}'`);
    for (const [d, n] of VARIANTS) {
      const was = await rowsOf("get_category_fill_curve_was", d, n);
      const now = await rowsOf("get_category_fill_curve", d, n);
      results.push({ shape, zone, variant: `${d},${n}`, was, now });
      for (const m of Object.keys(mutantDiffers)) {
        const got = await rowsOf(`get_category_fill_curve_${m}`, d, n);
        if (JSON.stringify(got) !== JSON.stringify(was)) mutantDiffers[m]++;
      }
    }
    await db.exec(setup ? "ROLLBACK" : "COMMIT");
  }
}

/** The new body with one deliberate break, under another name. */
const mutant = (name: string, from: string, to: string) => {
  const body = NEW.slice(NEW.indexOf("CREATE OR REPLACE FUNCTION public.get_category_fill_curve("), NEW.indexOf("\n$$;") + 4);
  if (!body.includes(from)) throw new Error(`mutant ${name}: the text to break is not in the new body`);
  return body.replace("public.get_category_fill_curve(", `public.get_category_fill_curve_${name}(`).replace(from, to);
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SCHEMA);
  await db.exec(OLD);
  await db.exec(`ALTER FUNCTION public.get_category_fill_curve(int, int) RENAME TO get_category_fill_curve_was;`);
  await db.exec(NEW);
  await db.exec(mutant("m1", "WHERE g.n_close > 1 OR g.sup OR l.pid IS NOT NULL", "WHERE g.n_close > 1 OR g.sup"));
  await db.exec(mutant("m3", "    FROM live l\n    WHERE l.kept\n  ),", "    FROM live l\n  ),"));
  await db.exec(mutant("m4", "LEFT JOIN live l ON l.kept AND l.tok = g.tok", "LEFT JOIN live l ON l.tok = g.tok"));
  await db.exec(mutant("m5",
    "ELSE COALESCE((SELECT p2.first_seen FROM public.job_board_postings p2 WHERE p2.id = a.pid) > a.seen_at, false)",
    "ELSE false"));
  await db.exec(mutant("m6",
    "FROM public.job_board_postings p2 WHERE p2.id = a.pid)",
    "FROM public.job_board_postings p2 WHERE p2.id = a.pid AND p2.missing_since IS NOT NULL)"));
  await db.exec(mutant("m7", "WHERE g.n_close > 1 OR g.sup OR", "WHERE g.sup OR"));

  await compareAll("empty");
  for (const seed of [1, 2, 3, 4]) {
    await db.exec(`TRUNCATE ${TABLES}`);
    await db.exec(dataset({ seed, boards: 14, live: 90, closures: 90, exits: 60, blankShare: seed === 4 ? 0.5 : 1 / 7 }));
    await compareAll(`random seed ${seed}`);
  }
  await db.exec(`TRUNCATE ${TABLES}`);
  await db.exec(dataset({ seed: 11, boards: 21, live: 320, closures: 280, exits: 160 }));
  await compareAll("sized for (90, 300)");
  await db.exec(`TRUNCATE ${TABLES}`);
  await compareAll("edges", EDGES);
});
afterAll(async () => { try { await db.close(); } catch { /* best effort */ } });

describe("the field curve answers exactly what it answered before", () => {
  it("every row and column, as text and in order, in every shape, variant and time zone", () => {
    const differ = results.filter((r) => JSON.stringify(r.was) !== JSON.stringify(r.now))
      .map((r) => `${r.shape} / ${r.zone} / (${r.variant})`);
    expect(differ).toEqual([]);
    expect(results.length).toBe(7 * ZONES.length * VARIANTS.length);
  });

  it("is not vacuous: the shapes answer with rows, the pages' (90, 300) variant included", () => {
    // every shape but the empty one answers in a quarter of its runs or more
    // (the 7-day and 30-day variants and the pages' 300 floor answer fewer
    // fields, by construction)
    for (const shape of new Set(results.map((r) => r.shape))) {
      if (shape === "empty") continue;
      const runs = results.filter((r) => r.shape === shape);
      expect(runs.filter((r) => r.was.length > 0).length, shape).toBeGreaterThanOrEqual(runs.length / 4);
    }
    expect(results.some((r) => r.variant === "90,300" && r.was.length > 0)).toBe(true);
    expect(results.some((r) => r.shape === "edges" && r.was.length > 0)).toBe(true);
    expect(results.filter((r) => r.shape === "empty").every((r) => r.was.length === 0 && r.now.length === 0)).toBe(true);
    // the published day-30 columns, not only the 14-day ones, carry values
    expect(results.some((r) => r.was.some((j) => JSON.parse(j).still_open_30 !== null))).toBe(true);
  });

  it("would have seen a break: each broken copy of the new body disagrees somewhere in the same data", () => {
    expect(mutantDiffers.m1, "the served-again witness dropped").toBeGreaterThan(0);
    expect(mutantDiffers.m3, "uncategorised live rows let into the risk set").toBeGreaterThan(0);
    expect(mutantDiffers.m4, "the witness taken from an uncategorised live row").toBeGreaterThan(0);
    // seen_last no longer reads the live rows: the posting seek is what drops
    // a doubted row whose posting is served again, so the data must reach it
    expect(mutantDiffers.m5, "the seen-again seek on the postings key dropped").toBeGreaterThan(0);
    // and the data holds doubted rows whose only later sighting is a LIVE
    // posting -- the path seen_last's dropped live branch used to cover
    expect(mutantDiffers.m6, "the seek kept from live postings").toBeGreaterThan(0);
    // and the closed-twice witness of the regrouped came_back is reached. (The
    // superseded witness has no mutant: a lone superseded closure is already
    // a re-list in its arm, and a second closure of the same role trips the
    // closed-twice witness, so dropping it changes no answer in either body.)
    expect(mutantDiffers.m7, "a role that closed twice").toBeGreaterThan(0);
  });
});

describe("the function a client can call is unchanged", () => {
  it("keeps the signature and the 34 output columns of the definition it replaces", async () => {
    const res = async (sig: string) =>
      (await db.query<{ r: string; a: string }>(
        `SELECT pg_get_function_result('${sig}'::regprocedure) AS r, pg_get_function_arguments('${sig}'::regprocedure) AS a`)).rows[0];
    expect(await res("public.get_category_fill_curve(int, int)")).toEqual(await res("public.get_category_fill_curve_was(int, int)"));
    const n = (await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM unnest((SELECT proargmodes FROM pg_proc WHERE oid = 'public.get_category_fill_curve(int, int)'::regprocedure)) m WHERE m = 't'`)).rows[0].n;
    expect(n).toBe(34);
  });

  it("answers the service role only, as 20261113101000 left it, with its header", async () => {
    const can = async (role: string) =>
      (await db.query<{ ok: boolean }>(`SELECT has_function_privilege('${role}', 'public.get_category_fill_curve(int, int)', 'EXECUTE') AS ok`)).rows[0].ok;
    expect(await can("anon")).toBe(false);
    expect(await can("authenticated")).toBe(false);
    expect(await can("service_role")).toBe(true);
    const p = (await db.query<{ cfg: string[]; secdef: boolean; vol: string; lang: string }>(
      `SELECT p.proconfig AS cfg, p.prosecdef AS secdef, p.provolatile AS vol, l.lanname AS lang
         FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
        WHERE p.oid = 'public.get_category_fill_curve(int, int)'::regprocedure`)).rows[0];
    expect(p.cfg).toEqual(expect.arrayContaining(["search_path=public", "statement_timeout=5min"]));
    expect([p.secdef, p.vol, p.lang]).toEqual([true, "s", "sql"]);
  });

  it("states the change in its contract, once, and is safe to run twice", async () => {
    await db.exec(NEW);
    const c = (await db.query<{ c: string }>(
      `SELECT obj_description('public.get_category_fill_curve(int, int)'::regprocedure, 'pg_proc') AS c`)).rows[0].c;
    expect(c.split("EACH LIVE ROLE READ ONCE (20261230190000)").length).toBe(2);
  });
});

describe("the file", () => {
  it("carries Lovable's review marker on its first line and schedules nothing", () => {
    expect(NEW.split("\n")[0]).toMatch(/^-- lovable-cron-fallback-reviewed: \S/);
    expect(NEW).not.toMatch(/cron\.(schedule|alter_job|unschedule)/);
    expect(NEW_FILE).toBe("20261230190000_the_field_curve_reads_each_live_role_once.sql");
  });

  it("leaves refresh_stats_cache and every other function alone", () => {
    const defined = [...NEW.matchAll(/CREATE OR REPLACE FUNCTION public\.([a-z_0-9]+)\(/g)].map((m) => m[1]);
    expect(defined).toEqual(["get_category_fill_curve"]);
  });
});
