// @vitest-environment node
/**
 * THE SERVING READERS READ ONE FUNCTION AND ANSWER WHAT THEY ANSWERED (WINDOW-90 W2, 2026-12-31).
 *
 * W2 moves 33 of the 35 SQL readers that typed the job board's serving window as a number
 * of days onto public.serving_window_days() (20261231210000), which answers 30, so the round
 * that moves the window redefines one function (and the two fill curves, which wait for
 * feat/1230-cost-r2 and -r3) instead of 35. Nothing a reader answers
 * may change, and no reader may lose anything its latest definition had.
 *
 * What this file proves, each in its own block:
 *   1. THE TEXT. Every body W2 writes, with the helper's fence turned back into a typed
 *      thirty days, is byte for byte the latest earlier definition of that reader. So the
 *      only change to any reader is the fence (and the Ghost Index's stated window).
 *   2. THE HELPER, in pglite: it answers 30, it is IMMUTABLE with an empty search_path,
 *      the planner folds it (no call survives into a plan), client roles cannot run it,
 *      and a redefinition is seen by an already-planned caller in the same session.
 *   3. THE FILES, in pglite with the readers' latest definitions loaded: the helper, the
 *      33 reader files (one per reader) and the end-state file all apply, twice; a reader another file
 *      redefined since (a drifted body) is refused, and so is a catalogue-rewritten
 *      reader whose fence count moved.
 *   4. THE ANSWERS, in pglite: two readers given the same rows answer the same before and
 *      after, including the rows either side of day 30.
 */
import { describe, expect, it, beforeAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { replayMigrations } from "../helpers/function-acl";

const DIR = resolve(__dirname, "../../../supabase/migrations");
const all = readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();
const W2 = all.filter((f) => /^2026123121/.test(f));
const READER_FILES = W2.filter((f) => !/^20261231210000|^20261231215000/.test(f));
const fileOf = (fn: string) => READER_FILES.find((f) => f.endsWith(`_${fn}_reads_the_serving_window.sql`))!;
const read = (f: string) => readFileSync(resolve(DIR, f), "utf8");

const blank = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/--[^\n]*/g, (m) => " ".repeat(m.length));
function parenEnd(s: string, i: number) {
  let d = 0;
  for (let k = i; k < s.length; k++) {
    if (s[k] === "(") d++;
    else if (s[k] === ")" && --d === 0) return k;
  }
  return -1;
}
type Def = { name: string; file: string; stmt: string; body: string };
/** Every CREATE FUNCTION in a file, in order, with its whole statement and its dollar-quoted body. */
function createsIn(file: string): Def[] {
  const raw = read(file);
  const sql = blank(raw);
  const out: Def[] = [];
  for (const m of sql.matchAll(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?"?([a-zA-Z0-9_]+)"?\s*\(/gi)) {
    const pe = parenEnd(sql, m.index! + m[0].length - 1);
    const as = /AS\s+(\$[a-zA-Z_0-9]*\$)/i.exec(sql.slice(pe));
    if (!as || as.index > 4000) continue;
    const bStart = pe + as.index + as[0].length;
    const bEnd = raw.indexOf(as[1], bStart);
    const semi = sql.indexOf(";", bEnd + as[1].length);
    out.push({ name: m[1], file, stmt: raw.slice(m.index!, semi + 1), body: raw.slice(bStart, bEnd) });
  }
  return out;
}
/** The last definition of `name` in files sorting before `before` (DROPs honoured). */
function latestBefore(name: string, before: string): Def | undefined {
  let last: Def | undefined;
  for (const f of all) {
    if (f >= before) break;
    const sql = blank(read(f));
    const events: Array<{ at: number; def: Def | null }> = [];
    for (const m of sql.matchAll(new RegExp(`DROP\\s+FUNCTION\\s+(?:IF\\s+EXISTS\\s+)?(?:public\\.)?"?${name}"?\\b`, "gi"))) events.push({ at: m.index!, def: null });
    const defs = createsIn(f).filter((d) => d.name === name);
    let from = 0;
    for (const d of defs) {
      const at = sql.indexOf(blank(d.stmt).slice(0, 60), from);
      events.push({ at, def: d });
      from = at + 1;
    }
    events.sort((a, b) => a.at - b.at);
    for (const e of events) last = e.def ?? undefined;
  }
  return last;
}

/** Undo W2's substitutions: the helper's fence back to thirty typed days, the Ghost Index's window back to 30. */
const undo = (body: string) =>
  body
    .replace(/public\.serving_window_days\(\) \* interval ('{1,2})1 day\1/g, "interval $130 days$1")
    .replace(/('open_window_days',\s*)public\.serving_window_days\(\),/g, "$130,");

const readerDefs = READER_FILES.flatMap((f) => createsIn(f));

describe("1. the text: each reader is its latest definition with only the fence moved", () => {
  it("W2 writes the helper, one file per reader (33) and the end-state check", () => {
    expect(W2[0]).toBe("20261231210000_the_serving_window_is_one_number_the_database_can_read.sql");
    expect(W2[W2.length - 1]).toBe("20261231215000_every_serving_reader_reads_the_serving_window.sql");
    expect(READER_FILES.length).toBe(33);
    for (const f of READER_FILES) expect(f).toMatch(/^2026123121[1-4]\d00_[a-z_]+_reads_the_serving_window\.sql$/);
  });
  it("each reader file defines at most one function and names no other reader", () => {
    const names = READER_FILES.map((f) => /^\d{14}_([a-z_]+)_reads_the_serving_window\.sql$/.exec(f)![1]);
    READER_FILES.forEach((f, i) => {
      expect(createsIn(f).map((d) => d.name).filter((n) => n !== names[i])).toEqual([]);
      // Outside the re-issued body (which is its source's text, references and all), W2 writes no other reader's name.
      const text = createsIn(f).reduce((t, d) => t.replace(d.stmt, ""), read(f));
      for (const other of names) if (other !== names[i]) expect(text.includes(other), `${f} names ${other}`).toBe(false);
    });
  });
  it("30 readers are re-issued whole (the other three are rewritten from the catalogue)", () => {
    expect(readerDefs.length).toBe(30);
    expect(new Set(readerDefs.map((d) => d.name)).size).toBe(30);
  });
  for (const d of readerDefs) {
    it(`${d.name}: the body is ${"its latest definition"} but for the fence`, () => {
      const prev = latestBefore(d.name, d.file);
      expect(prev, `${d.name} has no earlier definition`).toBeDefined();
      expect(undo(d.body)).toBe(prev!.body);
      expect(d.body).not.toBe(prev!.body);
      // And everything outside the body (signature, RETURNS, LANGUAGE, SECURITY, SET, volatility) is the same text.
      const outside = (s: string, b: string) => s.replace(b, "<body>").replace(/^CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION/i, "CREATE FUNCTION");
      expect(outside(d.stmt, d.body)).toBe(outside(prev!.stmt, prev!.body));
    });
  }
});

const ROLES = `
  DO $r$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
  END $r$;`;

describe("2. the helper", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(ROLES);
    await db.exec(read(W2[0]));
  }, 60_000);

  it("answers 30, is IMMUTABLE with an empty search_path, and no client role may run it", async () => {
    const r = await db.query<Record<string, unknown>>(`
      SELECT public.serving_window_days() AS d, p.provolatile AS v, p.prosecdef AS sd, p.proconfig AS cfg,
             has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_x,
             has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_x,
             has_function_privilege('service_role', p.oid, 'EXECUTE') AS svc_x
        FROM pg_proc p WHERE p.oid = 'public.serving_window_days()'::regprocedure`);
    expect(r.rows[0]).toEqual({ d: 30, v: "i", sd: false, cfg: ['search_path=""'], anon_x: false, auth_x: false, svc_x: true });
  });

  it("the planner folds it: a fence on it plans as the typed thirty days, with no call left in the plan", async () => {
    await db.exec(`CREATE TABLE IF NOT EXISTS w2_rows (id int, effective_posted timestamptz);
      CREATE INDEX IF NOT EXISTS w2_rows_ep ON w2_rows (effective_posted);`);
    const plan = async (where: string) =>
      (await db.query<{ "QUERY PLAN": string }>(`EXPLAIN (VERBOSE, COSTS OFF) SELECT count(*) FROM w2_rows WHERE ${where}`)).rows
        .map((x) => x["QUERY PLAN"]).join("\n");
    const viaHelper = await plan(`effective_posted >= now() - public.serving_window_days() * interval '1 day'`);
    expect(viaHelper).not.toMatch(/serving_window_days/);
    expect(viaHelper).toMatch(/now\(\) - '30 days'::interval/);
    expect(viaHelper).toBe(await plan(`effective_posted >= now() - interval '30 days'`));
  });

  it("a redefinition reaches a caller that already planned it, in the same session (the W3 flip touches only the helper)", async () => {
    await db.exec(`
      TRUNCATE w2_rows;
      INSERT INTO w2_rows SELECT g, now() - (g || ' days')::interval - interval '1 hour' FROM generate_series(0, 120) g;
      CREATE OR REPLACE FUNCTION public.w2_served() RETURNS bigint LANGUAGE plpgsql STABLE AS $b$
      BEGIN RETURN (SELECT count(*) FROM w2_rows WHERE effective_posted >= now() - public.serving_window_days() * interval '1 day'); END $b$;`);
    expect(Number((await db.query<{ n: number }>("SELECT public.w2_served() AS n")).rows[0].n)).toBe(30);
    await db.exec(`CREATE OR REPLACE FUNCTION public.serving_window_days() RETURNS integer LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = '' AS $fn$ SELECT 90 $fn$;`);
    expect(Number((await db.query<{ n: number }>("SELECT public.w2_served() AS n")).rows[0].n)).toBe(90);
    await db.exec(read(W2[0])); // back to 30, and its own self-check passes again
    expect(Number((await db.query<{ n: number }>("SELECT public.w2_served() AS n")).rows[0].n)).toBe(30);
  });

  it("its file refuses a helper that answers anything but 30 (W2 moves no window)", async () => {
    const at90 = read(W2[0]).replace("SELECT 30\n", "SELECT 90\n");
    expect(at90).not.toBe(read(W2[0]));
    await expect(db.exec(at90)).rejects.toThrow(/answers 90, not 30/);
    await db.exec(read(W2[0]));
  });
});

/** The readers' latest definitions, loaded without their tables (bodies are not checked), with W2's grants. */
const CATALOGUE_SIGS: Record<string, string> = {
  get_company_intel: "public.get_company_intel(text)",
  get_similar_companies: "public.get_similar_companies(text, integer)",
  refresh_layoff_partition: "public.refresh_layoff_partition()",
};
function grantsIn(file: string): string {
  return (blank(read(file)).match(/^(?:REVOKE|GRANT)[^;]*ON FUNCTION[^;]*;/gm) ?? []).join("\n");
}
async function loadLiveBefore(db: PGlite) {
  await db.exec(ROLES);
  await db.exec(`SET check_function_bodies = off; CREATE SCHEMA IF NOT EXISTS extensions;`);
  // Types a RETURNS or an argument names.
  for (const d of readerDefs) {
    const prev = latestBefore(d.name, d.file)!;
    await db.exec(prev.stmt.replace(/^CREATE\s+FUNCTION/i, "CREATE OR REPLACE FUNCTION"));
  }
  for (const [name] of Object.entries(CATALOGUE_SIGS)) {
    const prev = latestBefore(name, "20261231210000")!;
    await db.exec(prev.stmt.replace(/^CREATE\s+FUNCTION/i, "CREATE OR REPLACE FUNCTION"));
  }
  for (const f of READER_FILES) await db.exec(grantsIn(f));
  // The catalogue rewrites restate no grants (they compare them): give those three the grants the migrations left them.
  const before = replayMigrations(all.filter((f) => f < "20261231210000").map((file) => ({ file, text: read(file) })));
  for (const sig of Object.values(CATALOGUE_SIGS)) {
    const st = before.fns.get(sig.replace(/, /g, ","));
    if (!st) throw new Error(`the replay holds no ${sig}`);
    const to = (["anon", "authenticated", "service_role"] as const).filter((g) => st.acl[g]);
    await db.exec(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC, anon, authenticated, service_role;` + (to.length ? ` GRANT EXECUTE ON FUNCTION ${sig} TO ${to.join(", ")};` : ""));
  }
}

describe("3. the files apply to the live definitions, twice, and refuse a drifted body", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = new PGlite();
    await loadLiveBefore(db);
  }, 120_000);

  it("a reader file refuses to run before the helper exists", async () => {
    await expect(db.exec(read(READER_FILES[0]))).rejects.toThrow(/serving_window_days\(\) does not exist/);
  });

  it("the helper, the 33 reader files and the end-state check apply, and apply again", async () => {
    for (const f of W2) await db.exec(read(f));
    for (const f of W2) await db.exec(read(f));
    const r = await db.query<{ n: number }>(`
      SELECT count(*)::int AS n FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
       WHERE s.nspname = 'public' AND p.prosrc LIKE '%public.serving_window_days() * interval%'`);
    expect(r.rows[0].n).toBe(33);
  });

  it("the catalogue rewrites kept every attribute and moved each fence", async () => {
    for (const sig of Object.values(CATALOGUE_SIGS)) {
      const r = await db.query<{ src: string; sd: boolean }>(`SELECT prosrc AS src, prosecdef AS sd FROM pg_proc WHERE oid = '${sig}'::regprocedure`);
      expect(r.rows[0].sd).toBe(true);
      expect(r.rows[0].src).not.toMatch(/effective_posted >= now\(\) - interval '30 days'/);
      expect(r.rows[0].src).toMatch(/effective_posted >= now\(\) - public\.serving_window_days\(\) \* interval '1 day'/);
    }
  });

  it("a reader another file redefined since is refused, not overwritten", async () => {
    const d = readerDefs.find((x) => x.name === "board_serving_count")!;
    await db.exec(d.stmt.replace(d.body, d.body + "\n-- a newer body\n"));
    await expect(db.exec(read(d.file))).rejects.toThrow(/board_serving_count\(\) is neither the 20260818050000 definition nor this file's: it drifted/);
    await db.exec(d.stmt);
    await db.exec(read(d.file));
  });

  it("a catalogue-rewritten reader whose fence count moved is refused", async () => {
    const prev = latestBefore("get_similar_companies", "20261231210000")!;
    const one = prev.stmt.replace(/^CREATE\s+FUNCTION/i, "CREATE OR REPLACE FUNCTION").replace("effective_posted >= now() - interval '30 days'", "effective_posted >= now() - interval '31 days'");
    await db.exec(one);
    await expect(db.exec(read(fileOf("get_similar_companies")))).rejects.toThrow(/get_similar_companies\(text, integer\) carries 1 typed serving site\(s\) and 0 helper site\(s\), expected 2 and 0/);
  });

  it("a grant that moved is refused by the end-state block", async () => {
    const fresh = new PGlite();
    await loadLiveBefore(fresh);
    await fresh.exec(read(W2[0]));
    await fresh.exec(`GRANT EXECUTE ON FUNCTION public.board_serving_count() TO anon;`);
    await expect(fresh.exec(read(fileOf("board_serving_count")))).rejects.toThrow(/board_serving_count\(\) executes for a different set of roles than before|changed its security/);
  }, 120_000);
});

describe("4. the answers: the same rows give the same answer before and after", () => {
  it("board_serving_count counts the same served rows, either side of day 30", async () => {
    const db = new PGlite();
    await db.exec(ROLES);
    await db.exec(`
      CREATE TABLE job_board_postings (id text PRIMARY KEY, company_token text, company text, missing_since timestamptz,
        effective_posted timestamptz, posted_at timestamptz, source text, company_size text, category text);
      INSERT INTO job_board_postings (id, company_token, company, missing_since, effective_posted, posted_at, source)
      SELECT 'p' || g, 't' || (g % 7), 'C' || (g % 7), CASE WHEN g % 11 = 0 THEN now() END,
             now() - (g * interval '6 hours') - interval '1 hour', now() - (g * interval '6 hours') - interval '1 hour', 'greenhouse'
        FROM generate_series(0, 200) g;`);
    const bsc = readerDefs.find((x) => x.name === "board_serving_count")!;
    const prev = latestBefore("board_serving_count", bsc.file)!;
    const answer = async () => JSON.stringify((await db.query("SELECT public.board_serving_count() AS v")).rows);
    const stmtOf = (s: string) => s.replace(/^CREATE\s+FUNCTION/i, "CREATE OR REPLACE FUNCTION");
    try {
      await db.exec(stmtOf(prev.stmt));
    } catch (e) {
      throw new Error(`board_serving_count's old body needs more of the schema: ${(e as Error).message}`);
    }
    const before = await answer();
    await db.exec(read(W2[0]));
    await db.exec(stmtOf(bsc.stmt));
    const after = await answer();
    expect(after).toBe(before);
    // The fence is the same instant: a row 29.8 days old is in, one 30.04 days old is out.
    const edge = await db.query<{ n_in: number; n_typed: number }>(`
      SELECT count(*) FILTER (WHERE effective_posted >= now() - public.serving_window_days() * interval '1 day')::int AS n_in,
             count(*) FILTER (WHERE effective_posted >= now() - interval '30 days')::int AS n_typed
        FROM job_board_postings`);
    expect(edge.rows[0].n_in).toBe(edge.rows[0].n_typed);
    expect(edge.rows[0].n_in).toBe(120); // offsets 1 h to 715 h in, 721 h and later out
  }, 60_000);
});
