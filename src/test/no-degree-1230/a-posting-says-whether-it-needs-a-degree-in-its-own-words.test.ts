// @vitest-environment node
/**
 * A POSTING SAYS WHETHER IT NEEDS A DEGREE, IN ITS OWN WORDS (no-degree
 * filter, round 2 of 5; migration 20261230150000).
 *
 * Run against pglite, started from Supabase's default grants, with stand-ins
 * for job_board_postings, job_board_meta and pg_cron. It holds that:
 *
 *   - THE SQL IS THE PYTHON. classify_degree_req gives the same state, reason
 *     and deciding sentence as round 1's reference (tools/score5.py, nd-v5) on
 *     every one of the 286 training postings (train-corpus.json). The fixture
 *     keeps each posting's heading lines and every line with an evidence word;
 *     the builder checked that the reference answers the same on that as on the
 *     full text. The 128 held-out postings are not in the repo.
 *   - PRECISION FIRST. Against the hand labels, a 'no_degree' answer is right
 *     at least 98% of the time (the build fails below that); recall is printed.
 *   - THE ROW IS READ WHEN IT ARRIVES. An insert with a description sets the
 *     two columns; one without leaves them NULL; a new description re-reads
 *     the row; an update that leaves the text alone does not.
 *   - THE BACKFILL READS EVERY OLDER ROW ONCE. Rows stored before the file are
 *     read in id order across runs, only rows with an answer are written, a
 *     retry-listed row is read again, a row whose text changed meanwhile is
 *     left alone, and the finished pass unschedules its job.
 *   - NOTHING IS CLIENT-CALLABLE, and the file applies twice.
 */
import { describe, expect, it, vi, beforeAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SUPABASE_DEFAULTS } from "../helpers/supabase-defaults";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const ROOT = resolve(__dirname, "../../..");
const STAMP = "20261230150000";
const SQL = readFileSync(resolve(ROOT, `supabase/migrations/${STAMP}_a_posting_says_whether_it_needs_a_degree.sql`), "utf8");
type Case = { id: string; label: "NO_DEGREE" | "DEGREE_REQUIRED" | "UNKNOWN"; text: string; expect: { state: string; reason: string; line: string | null } };
const FIXTURE = JSON.parse(readFileSync(resolve(__dirname, "train-corpus.json"), "utf8")) as { version: string; cases: Case[] };

const STAND_IN = `
  ${SUPABASE_DEFAULTS}
  CREATE TABLE public.job_board_postings (
    id text PRIMARY KEY, title text NOT NULL DEFAULT 't', description text
  );
  ALTER TABLE public.job_board_postings ENABLE ROW LEVEL SECURITY;
  CREATE POLICY job_board_postings_public_read ON public.job_board_postings FOR SELECT USING (true);
  CREATE TABLE public.job_board_meta (k text PRIMARY KEY, v jsonb NOT NULL DEFAULT '{}'::jsonb, updated_at timestamptz NOT NULL DEFAULT now());
  CREATE SCHEMA cron;
  CREATE TABLE cron.job (jobid bigserial PRIMARY KEY, schedule text NOT NULL, command text NOT NULL, jobname text UNIQUE);
  CREATE FUNCTION cron.schedule(job_name text, schedule text, command text) RETURNS bigint LANGUAGE sql AS
    $$ INSERT INTO cron.job (jobname, schedule, command) VALUES (job_name, schedule, command) RETURNING jobid $$;
  CREATE FUNCTION cron.unschedule(job_id bigint) RETURNS boolean LANGUAGE sql AS
    $$ DELETE FROM cron.job WHERE jobid = job_id RETURNING true $$;
`;

const MAP: Record<Case["label"], string> = { NO_DEGREE: "no_degree", DEGREE_REQUIRED: "degree", UNKNOWN: "silent" };

let db: PGlite;
/** Postings stored before the file applies: every training text twice, so the backfill has several runs of work. */
const OLD_ROWS = FIXTURE.cases.flatMap((c) => [c, { ...c, id: `${c.id}#2` }]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STAND_IN);
  for (let i = 0; i < OLD_ROWS.length; i += 100) {
    const chunk = OLD_ROWS.slice(i, i + 100);
    await db.query(
      `INSERT INTO public.job_board_postings (id, description) SELECT * FROM unnest($1::text[], $2::text[])`,
      [chunk.map((c) => c.id), chunk.map((c) => c.text)],
    );
  }
  await db.query(`INSERT INTO public.job_board_postings (id, description) VALUES ('zz:old:no-text', NULL)`);
  await db.exec(SQL);
});

describe("the classifier", () => {
  it("answers exactly as the Python reference on all 286 training postings", async () => {
    expect(FIXTURE.version).toBe("nd-v5");
    expect(FIXTURE.cases).toHaveLength(286);
    const diffs: string[] = [];
    for (const c of FIXTURE.cases) {
      const r = (await db.query<{ state: string; reason: string; line: string | null }>(
        "SELECT * FROM public.classify_degree_req($1)", [c.text])).rows[0];
      const lineOk = c.expect.state === "silent" ? r.line === null : r.line === c.expect.line;
      if (r.state !== c.expect.state || r.reason !== c.expect.reason || !lineOk) diffs.push(`${c.id}: want ${JSON.stringify(c.expect)} got ${JSON.stringify(r)}`);
    }
    expect(diffs).toEqual([]);
  });

  it("is right at least 98% of the times it says no degree, on the hand labels", async () => {
    let tp = 0, fp = 0, fn = 0, degTp = 0, degFp = 0;
    const wrong: string[] = [];
    for (const c of FIXTURE.cases) {
      const got = (await db.query<{ state: string }>("SELECT state FROM public.classify_degree_req($1)", [c.text])).rows[0].state;
      const want = MAP[c.label];
      if (got === "no_degree") { if (want === "no_degree") tp++; else { fp++; wrong.push(`${c.id} labelled ${c.label}`); } }
      else if (want === "no_degree") fn++;
      if (got === "degree") { if (want === "degree") degTp++; else degFp++; }
    }
    const precision = tp / (tp + fp);
    console.log(`nd-v5 training split: no_degree precision ${precision.toFixed(3)} (${tp}/${tp + fp}), recall ${(tp / (tp + fn)).toFixed(3)} (${tp}/${tp + fn}); degree precision ${(degTp / (degTp + degFp)).toFixed(3)} (${degTp}/${degTp + degFp})`);
    expect(wrong).toEqual([]);
    expect(precision).toBeGreaterThanOrEqual(0.98);
  });

  it("reads 'degree' in its other senses and benefits as no evidence, and a wish as no requirement", async () => {
    const state = async (t: string | null) => (await db.query<{ state: string }>("SELECT state FROM public.classify_degree_req($1)", [t])).rows[0].state;
    expect(await state("We give 360-degree feedback; a high degree of accuracy matters.")).toBe("silent");
    expect(await state("Bachelor's degree preferred but not required. High school diploma required.")).toBe("no_degree");
    expect(await state("Requirements\nAssociate\u2019s degree")).toBe("degree");
    expect(await state("Earn your bachelor's degree with our tuition program.")).toBe("silent");
    // The four classes the round 2 bug gate found reading as no_degree (each a shape, not one spelling).
    expect(await state("Active RN license required. BSN preferred.")).toBe("silent");
    expect(await state("LPN license required. Associate's degree preferred.")).toBe("silent");
    expect(await state("Bachelor's degree required, with 2 years of management experience or 4 years of supervisory experience.")).toBe("degree");
    expect(await state("Bachelor's degree in Engineering required. 5 years of experience or equivalent experience in a related industry.")).toBe("degree");
    expect(await state("Preferred Qualifications\nCRM experience\nRequired Education and Experience\nBachelor's degree in Accounting")).toBe("degree");
    expect(await state("High school diploma AND bachelor's degree.")).toBe("degree");
    // ...while a substitute in the degree's own clause still reads as one.
    expect(await state("Bachelor's degree in business or 4 years of related experience.")).toBe("no_degree");
    expect(await state(null)).toBe("silent");
    expect(await state("")).toBe("silent");
  });

  it("reads a 12,000-character posting of degree sentences, the worst shape, in under a second", async () => {
    const long = Array.from({ length: 240 }, (_, i) =>
      i % 3 ? "Bachelor's degree in a related field or 4 years of relevant experience is preferred, and a high school diploma." : "Qualifications").join("\n").slice(0, 12_000);
    const t0 = performance.now();
    await db.query("SELECT * FROM public.classify_degree_req($1)", [long]);
    const ms = performance.now() - t0;
    console.log(`worst-shape 12,000-character posting: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(1000);
  });
});

describe("the triggers", () => {
  const row = async (id: string) =>
    (await db.query<{ degree_req: string | null; degree_req_line: string | null }>(
      "SELECT degree_req, degree_req_line FROM public.job_board_postings WHERE id = $1", [id])).rows[0];

  it("read a new posting when it arrives, and leave one without text unread", async () => {
    await db.query(`INSERT INTO public.job_board_postings (id, description) VALUES
      ('t:new:hs', 'About us\nHigh school diploma or GED required.'), ('t:new:none', NULL), ('t:new:silent', 'Lift 50 lbs. Work weekends.')`);
    expect(await row("t:new:hs")).toEqual({ degree_req: "no_degree", degree_req_line: "High school diploma or GED required." });
    expect(await row("t:new:none")).toEqual({ degree_req: null, degree_req_line: null });
    expect(await row("t:new:silent")).toEqual({ degree_req: null, degree_req_line: null });
  });

  it("read a posting again when its description changes, and only then", async () => {
    await db.query(`UPDATE public.job_board_postings SET description = 'Bachelor''s degree in Accounting required.' WHERE id = 't:new:none'`);
    expect(await row("t:new:none")).toEqual({ degree_req: "degree", degree_req_line: "Bachelor's degree in Accounting required." });
    // A marker the trigger would overwrite: an update that leaves the text alone must not re-read the row.
    await db.query(`UPDATE public.job_board_postings SET degree_req = 'no_degree', degree_req_line = 'marker' WHERE id = 't:new:none'`);
    await db.query(`UPDATE public.job_board_postings SET title = 'renamed' WHERE id = 't:new:none'`);
    await db.query(`UPDATE public.job_board_postings SET title = 'again', description = description WHERE id = 't:new:none'`);
    expect(await row("t:new:none")).toEqual({ degree_req: "no_degree", degree_req_line: "marker" });
    await db.query(`UPDATE public.job_board_postings SET description = NULL WHERE id = 't:new:none'`);
    expect(await row("t:new:none")).toEqual({ degree_req: null, degree_req_line: null });
  });

  it("read an upsert that meets an existing row by the text it leaves there", async () => {
    const upsert = (text: string) => db.query(
      `INSERT INTO public.job_board_postings (id, description) VALUES ('t:new:hs', $1)
       ON CONFLICT (id) DO UPDATE SET description = EXCLUDED.description`, [text]);
    await upsert("About us\nHigh school diploma or GED required.");
    expect(await row("t:new:hs")).toEqual({ degree_req: "no_degree", degree_req_line: "High school diploma or GED required." });
    await upsert("Master's degree in Social Work required.");
    expect(await row("t:new:hs")).toEqual({ degree_req: "degree", degree_req_line: "Master's degree in Social Work required." });
    await upsert("About us\nHigh school diploma or GED required.");
  });

  it("refuse a value outside the three states", async () => {
    await expect(db.query(`UPDATE public.job_board_postings SET degree_req = 'maybe' WHERE id = 't:new:hs'`)).rejects.toThrow(/degree_req_check/);
  });
});

describe("the backfill", () => {
  it("reads every older row once, across runs, writes only the rows with an answer, and stops its job", async () => {
    expect((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM cron.job WHERE jobname = 'degree-req-backfill' AND schedule = '53 * * * *'")).rows[0].n).toBe(1);
    const unread = (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM public.job_board_postings WHERE id NOT LIKE 't:new:%' AND degree_req IS NOT NULL")).rows[0].n;
    expect(unread).toBe(0);

    // A row the ingest held last run is on the retry list; one whose text changed is read by the trigger instead.
    await db.query(`UPDATE public.job_board_meta SET v = v || '{"retry": ["t:new:hs"]}'::jsonb WHERE k = 'degree_req_backfill'`);
    const runs: { read: number; written: number; ms: number }[] = [];
    let st: Record<string, unknown> = {};
    for (let i = 0; i < 20 && !st.done; i++) {
      st = (await db.query<{ v: Record<string, unknown> }>("SELECT public.backfill_degree_req(150, 45) AS v")).rows[0].v;
      const last = st.last_run as { read: number; written: number; ms: number } | undefined;
      if (last) runs.push(last);
    }
    console.log(`backfill runs of 150 rows: ${runs.map((r) => `${r.read} read/${r.written} written in ${r.ms} ms`).join("; ")}`);
    expect(st.done).toBe(true);
    expect(runs.length).toBeGreaterThan(3);
    expect(runs.every((r) => r.read <= 151)).toBe(true);

    const total = (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM public.job_board_postings")).rows[0].n;
    expect(total).toBe(OLD_ROWS.length + 4);
    expect(Number(st.read)).toBe(total + 1); // every row once, plus the retry-listed row
    const mismatch = (await db.query<{ n: number }>(`
      SELECT count(*)::int AS n FROM public.job_board_postings p
       CROSS JOIN LATERAL public.classify_degree_req(p.description) c
       WHERE p.degree_req IS DISTINCT FROM CASE WHEN c.state <> 'silent' THEN c.state END
          OR p.degree_req_line IS DISTINCT FROM CASE WHEN c.state <> 'silent' THEN c.line END`)).rows[0].n;
    expect(mismatch).toBe(0);
    const answered = (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM public.job_board_postings WHERE id NOT LIKE 't:new:%' AND degree_req IS NOT NULL")).rows[0].n;
    expect(Number(st.written)).toBe(answered);
    expect(answered).toBeGreaterThan(0);
    expect(answered).toBeLessThan(total);

    // Done: the next run changes nothing and unschedules the job.
    const again = (await db.query<{ v: Record<string, unknown> }>("SELECT public.backfill_degree_req() AS v")).rows[0].v;
    expect(again.read).toBe(st.read);
    expect((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM cron.job WHERE jobname = 'degree-req-backfill'")).rows[0].n).toBe(0);
  });

  it("starts the pass again from the first id when the rule version changes", async () => {
    await db.query(`UPDATE public.job_board_meta SET v = jsonb_build_object('version', 'nd-v4', 'after', 'zzzz', 'done', true) WHERE k = 'degree_req_backfill'`);
    const st = (await db.query<{ v: Record<string, unknown> }>("SELECT public.backfill_degree_req(50, 45) AS v")).rows[0].v;
    expect(st.version).toBe("nd-v5");
    expect(st.done).toBe(false);
    expect(Number(st.read)).toBe(50);
    expect(st.written).toBe(0); // every answer is already stored
  });
});

describe("the file", () => {
  it("lets no client role call what it defines", async () => {
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`SET ROLE ${role}`);
      try {
        await expect(db.query("SELECT * FROM public.classify_degree_req('x')")).rejects.toThrow(/permission denied/);
        await expect(db.query("SELECT public.backfill_degree_req()")).rejects.toThrow(/permission denied/);
        // The columns are public like the rest of the row.
        expect((await db.query("SELECT degree_req, degree_req_line FROM public.job_board_postings LIMIT 1")).rows).toHaveLength(1);
      } finally {
        await db.exec("RESET ROLE");
      }
    }
  });

  it("applies a second time without change, and does not schedule a finished pass again", async () => {
    await db.query(`UPDATE public.job_board_meta SET v = jsonb_build_object('version', 'nd-v5', 'after', 'zzzz', 'done', true) WHERE k = 'degree_req_backfill'`);
    await db.exec(SQL);
    expect((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM cron.job WHERE jobname = 'degree-req-backfill'")).rows[0].n).toBe(0);
    expect((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM pg_trigger WHERE tgrelid = 'public.job_board_postings'::regclass AND tgname LIKE 'job_board_postings_degree_%'")).rows[0].n).toBe(2);
  });

  it("is ordered in the deploy ledger", () => {
    const ledger = JSON.parse(readFileSync(resolve(ROOT, "docs/deploy-ledger.json"), "utf8"));
    expect(ledger.migrationOrder[STAMP]?.why).toMatch(/no-degree/);
  });
});
