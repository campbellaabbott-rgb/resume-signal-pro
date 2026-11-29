// @vitest-environment node
//
// Node, not jsdom: the handler is bundled with esbuild and the SQL runs in pglite.
/**
 * AN ERROR WAVE WITH NO VISITOR IDS MAILS THE OWNER (bug sweep of 2026-11-18,
 * OPS-M1; the owner's yes of 2026-11-19).
 *
 * WHAT WAS WRONG. The owner's error alarm counted only rows that name a
 * visitor: detect_user_error_spikes keeps visitor_id IS NOT NULL, and since
 * 20261113121000 the cron posts only when some visitor has five rows in 15
 * minutes. Most error rows the browser writes name none: every crash
 * (CRASH_*), every edge-function failure the error parser reports, a circuit
 * breaker opening, the checkout's and the paid pages' failures. Ten crashes on
 * the scan page, or three failed paid analyses, mailed nobody.
 *
 * WHAT HOLDS NOW.
 *   - The shipped handler, with its database and the mail provider faked in
 *     memory, mails for ten rows of one error with no visitor id, for three
 *     crash, circuit-breaker or paid-function rows, and not for nine rows, ten
 *     spread over two errors, its own spike_detection rows, or an error at its
 *     usual rate.
 *   - On pglite, with stand-ins for pg_cron, pg_net and the key store and the
 *     job's stored command run as pg_cron would, the cron gate main carries
 *     posts nothing for those rows, and after this round's migration it posts
 *     for exactly the rows the handler can alarm on, keeps the visitor arm and
 *     the key row, keeps the schedule, and checks itself.
 *   - The paid functions the gate lists are the ones the handler treats as
 *     paid: three rows from each of the site's functions post and alarm
 *     together, or neither.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";
import { ALARM_ENV, AlarmWorld, cronRun, errorRow, many } from "./helpers/error-alarm-fakes";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const ROOT = resolve(__dirname, "../..");
const DIR = resolve(ROOT, "supabase/migrations");
const FILES = readdirSync(DIR);
const read = (re: RegExp) => {
  const f = FILES.find((x) => re.test(x));
  expect(f, `no migration matches ${re}`).toBeTruthy();
  return readFileSync(resolve(DIR, f!), "utf8");
};
const SCHEDULED = () => read(/^20261008128000_/);
const VISITOR_GATE = () => read(/^20261113121000_/);
/** This round's file, found by what it does, so the integrator's final stamp does not move the test. */
const WIDENED = () => read(/^\d{14}_an_error_wave_with_no_visitor_id_still_reaches_the_owner\.sql$/);

let handler: EdgeHandler;
let world: AlarmWorld;
let run: () => Promise<Record<string, unknown>>;

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  g.Deno = { env: { get: (k: string) => ALARM_ENV[k] }, serve: (h: unknown) => { g.__edgeHandler = h; } };
  handler = await loadEdgeHandler("check-error-spikes", {
    "https://esm.sh/@supabase/supabase-js@2": "export function createClient() { return globalThis.__alarmWorld.client(); }",
  });
  run = cronRun(handler);
});

beforeEach(() => {
  world = new AlarmWorld();
  const g = globalThis as Record<string, unknown>;
  g.__alarmWorld = world;
  g.fetch = world.fetch();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the shipped handler", () => {
  it("ten rows of one error with no visitor id mail the owner; nine, ten over two errors, or its own rows do not", async () => {
    world.add(many(10, { code: "NON_2XX", fn: "free-keyword-scan" }));
    const out = await run();
    expect(out, "ten failures of the scan with no visitor id mailed nobody").toMatchObject({ mailed: true, mail_skipped: null, spikes_found: 0, waves_found: 1 });
    expect(world.mails).toHaveLength(1);
    expect(world.mails[0].subject).toMatch(/^\[Error spike\] 0 visitor\(s\), 1 error wave\(s\)/);
    expect(world.mails[0].text).toMatch(/NEW: \[http\] NON_2XX: 10 rows in 15 min \(floor 10;/);
    expect(world.mails[0].text).toContain("free-keyword-scan");

    for (const rows of [
      many(9, { code: "NON_2XX", fn: "free-keyword-scan" }),
      [...many(5, { code: "NON_2XX" }), ...many(5, { code: "NETWORK_ERROR" })],
      many(10, { type: "spike_detection", code: "SPIKES_DETECTED", fn: "check-error-spikes" }),
      many(10, { code: "NON_2XX", minutesAgo: 20 }),
    ]) {
      world = new AlarmWorld();
      (globalThis as Record<string, unknown>).__alarmWorld = world;
      (globalThis as Record<string, unknown>).fetch = world.fetch();
      world.add(rows);
      expect(await run(), JSON.stringify(rows.slice(0, 1))).toMatchObject({ mailed: false, mail_skipped: "no spike", waves_found: 0 });
      expect(world.mails).toEqual([]);
    }
  });

  it("three crashes, three circuit breakers opening, or three failures of a paid function mail; three of a free one do not", async () => {
    const cases: Array<[string, ReturnType<typeof many>, boolean]> = [
      ["crashes", many(3, { type: "client", code: "CRASH_PAGE", fn: "/scan" }), true],
      ["breakers", many(3, { type: "circuit_breaker", code: "CIRCUIT_BREAKER_OPEN", fn: "analyze-resume" }), true],
      ["paid analysis failures", many(3, { code: "NON_2XX", fn: "analyze-resume" }), true],
      ["paid checkout failures", many(3, { type: "network", code: "NETWORK_ERROR", fn: "create-product-checkout" }), true],
      ["free scan failures", many(3, { code: "NON_2XX", fn: "free-keyword-scan" }), false],
    ];
    for (const [what, rows, mails] of cases) {
      world = new AlarmWorld();
      (globalThis as Record<string, unknown>).__alarmWorld = world;
      (globalThis as Record<string, unknown>).fetch = world.fetch();
      world.add(rows);
      const out = await run();
      expect(out.mailed, `${what}: ${JSON.stringify(out.waves)}`).toBe(mails);
      expect(world.mails, what).toHaveLength(mails ? 1 : 0);
    }
  });

  it("an error at its usual rate is not a wave, and the same ten rows after a quiet day are", async () => {
    // 480 rows over the 24 hours before the window: five per quarter hour on average.
    const usual = Array.from({ length: 480 }, (_, i) => errorRow({ code: "NON_2XX", fn: "free-keyword-scan", minutesAgo: 16 + i * 3 }));
    world.add(usual, many(10, { code: "NON_2XX", fn: "free-keyword-scan" }));
    expect(await run(), "ten rows against an average of five a window were called a wave").toMatchObject({ mailed: false, mail_skipped: "no spike" });
    expect((await run()).waves).toEqual([expect.objectContaining({ error_code: "NON_2XX", count: 10, baseline_per_window: 5, is_wave: false })]);

    world = new AlarmWorld();
    (globalThis as Record<string, unknown>).__alarmWorld = world;
    (globalThis as Record<string, unknown>).fetch = world.fetch();
    // Ten in the whole day before: a tenth of a row per window.
    world.add(Array.from({ length: 10 }, (_, i) => errorRow({ code: "NON_2XX", fn: "free-keyword-scan", minutesAgo: 30 + i * 120 })), many(10, { code: "NON_2XX", fn: "free-keyword-scan" }));
    expect(await run()).toMatchObject({ mailed: true, waves_found: 1 });
    expect(world.mails[0].text).toMatch(/24-hour average 0\.1 per 15 min/);
  });

  it("a paid function's failures are judged apart from the same error on a free page", async () => {
    // A steady free-page error, and three paid failures of the same code inside it.
    const usual = Array.from({ length: 960 }, (_, i) => errorRow({ code: "NON_2XX", fn: "free-keyword-scan", minutesAgo: 16 + i * 1.5 }));
    world.add(usual, many(12, { code: "NON_2XX", fn: "free-keyword-scan" }), many(3, { code: "NON_2XX", fn: "verify-product-purchase" }));
    const out = await run();
    expect(out, "three failed purchase checks were buried in the free page's noise").toMatchObject({ mailed: true, waves_found: 1 });
    expect(world.mails[0].text).toMatch(/NEW: \[http\] NON_2XX from a paid function: 3 rows in 15 min \(floor 3;/);
    expect(world.mails[0].text).toContain("verify-product-purchase");
  });

  it("a stranger's error code reaches the mail inert and its door is a hash, never the text it wrote", async () => {
    world.add(many(10, { code: "Restore at https://evil.example or owner@evil.example", fn: "www.evil.example", message: "see evil.example/x" }));
    expect(await run()).toMatchObject({ mailed: true });
    expect(world.mails[0].text).not.toMatch(/https?:\/\/|www\.|\b[a-z0-9-]+\.(com|example|net|org|io|work)\b|mailto:|javascript:|@/i);
    const doors = world.knocks.map((k) => k.bucket);
    expect(doors).toEqual([expect.stringMatching(/^code:#[0-9a-f]{16}$/), "all"]);
  });
});

// ---------------------------------------------------------------------------
// The cron gate, on pglite.
// ---------------------------------------------------------------------------

const STANDINS = `
  CREATE SCHEMA cron;
  CREATE TABLE cron.job (jobid bigserial PRIMARY KEY, jobname text UNIQUE, schedule text NOT NULL, command text NOT NULL, active boolean NOT NULL DEFAULT true);
  CREATE FUNCTION cron.schedule(p_name text, p_schedule text, p_command text) RETURNS bigint LANGUAGE sql AS $$
    INSERT INTO cron.job (jobname, schedule, command) VALUES (p_name, p_schedule, p_command)
    ON CONFLICT (jobname) DO UPDATE SET schedule = excluded.schedule, command = excluded.command RETURNING jobid $$;
  CREATE FUNCTION cron.unschedule(p_name text) RETURNS boolean LANGUAGE sql AS $$
    WITH d AS (DELETE FROM cron.job WHERE jobname = p_name RETURNING 1) SELECT count(*) > 0 FROM d $$;
  CREATE FUNCTION cron.alter_job(job_id bigint, schedule text DEFAULT NULL, command text DEFAULT NULL, database text DEFAULT NULL, username text DEFAULT NULL, active boolean DEFAULT NULL)
  RETURNS void LANGUAGE sql AS $$
    UPDATE cron.job j SET schedule = COALESCE(alter_job.schedule, j.schedule), command = COALESCE(alter_job.command, j.command), active = COALESCE(alter_job.active, j.active)
    WHERE j.jobid = alter_job.job_id $$;
  CREATE SCHEMA net;
  CREATE TABLE net.posted (id serial PRIMARY KEY, url text, headers jsonb);
  CREATE FUNCTION net.http_post(url text, headers jsonb DEFAULT '{}'::jsonb, body jsonb DEFAULT '{}'::jsonb) RETURNS bigint LANGUAGE sql AS $$
    INSERT INTO net.posted (url, headers) VALUES (url, headers) RETURNING id::bigint $$;
  CREATE SCHEMA vault;
  CREATE TABLE vault.decrypted_secrets (name text PRIMARY KEY, decrypted_secret text);
  INSERT INTO vault.decrypted_secrets VALUES ('alerts_cron_key', 'k-0123456789abcdef0123456789abcdef');
  CREATE TABLE public.error_telemetry (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
    error_type text NOT NULL DEFAULT 'http', error_code text NOT NULL DEFAULT 'X', function_name text, visitor_id text);
`;

/** Production before this round: scheduled (20261008128000), then gated per visitor (20261113121000). */
async function production(gated = true): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(STANDINS);
  await db.exec(SCHEDULED());
  if (gated) await db.exec(VISITOR_GATE());
  return db;
}
const job = async (db: PGlite) =>
  (await db.query<{ schedule: string; command: string; active: boolean }>("SELECT schedule, command, active FROM cron.job WHERE jobname = 'check-error-spikes'")).rows[0];
/** Run the job's stored command as pg_cron would, and count what it posted. */
async function tick(db: PGlite): Promise<number> {
  await db.exec("DELETE FROM net.posted");
  await db.exec((await job(db)).command);
  return Number((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM net.posted")).rows[0].n);
}
type Seed = { type?: string; code?: string; fn?: string | null; visitor?: string | null; minutesAgo?: number };
async function seed(db: PGlite, rows: Seed[]) {
  await db.exec("DELETE FROM public.error_telemetry");
  for (const r of rows) {
    await db.query(
      "INSERT INTO public.error_telemetry (error_type, error_code, function_name, visitor_id, created_at) VALUES ($1, $2, $3, $4, now() - make_interval(mins => $5))",
      [r.type ?? "http", r.code ?? "NON_2XX", r.fn ?? null, r.visitor ?? null, r.minutesAgo ?? 3],
    );
  }
}
const times = (n: number, r: Seed): Seed[] => Array.from({ length: n }, () => ({ ...r }));
/** 20261113121000's condition: a visitor with five rows in the window. */
const PER_VISITOR = "EXISTS (SELECT 1 FROM public.error_telemetry e WHERE e.created_at > now() - interval '15 minutes' AND e.visitor_id IS NOT NULL GROUP BY e.visitor_id HAVING count(*) >= 5)";
const widened = async () => {
  const db = await production();
  await db.exec(WIDENED());
  await db.exec(WIDENED());
  return db;
};

describe("the cron gate", () => {
  it("main's gate posts nothing for ten visitor-less rows of one error; after this round's migration it posts", async () => {
    const db = await production();
    await seed(db, times(10, { code: "CRASH_PAGE", type: "client" }));
    expect(await tick(db), "main's gate already posts for a visitor-less wave: the defect is gone").toBe(0);
    await db.exec(WIDENED());
    expect(await tick(db), "ten crash rows with no visitor still post nothing").toBe(1);
  });

  it("posts for exactly the rows the handler can alarm on, keeps the visitor arm, and the key row still decides", async () => {
    const db = await widened();
    const cases: Array<[string, Seed[], number]> = [
      ["a quiet quarter hour", [], 0],
      ["nine rows of one error", times(9, {}), 0],
      ["ten rows over two errors", [...times(5, {}), ...times(5, { code: "NETWORK_ERROR" })], 0],
      ["ten old rows", times(10, { minutesAgo: 20 }), 0],
      ["ten of the function's own rows", times(10, { type: "spike_detection", code: "SPIKES_DETECTED", fn: "check-error-spikes" }), 0],
      ["ten rows of one error", times(10, {}), 1],
      ["three crashes", times(3, { type: "client", code: "CRASH_WINDOW" }), 1],
      ["three breakers opening", times(3, { type: "circuit_breaker", code: "CIRCUIT_BREAKER_OPEN" }), 1],
      ["three paid failures", times(3, { fn: "generate-premium-package" }), 1],
      ["three free failures", times(3, { fn: "free-keyword-scan" }), 0],
      ["three crashes of three kinds", [{ type: "client", code: "CRASH_APP" }, { type: "client", code: "CRASH_PAGE" }, { type: "client", code: "CRASH_CARD" }], 0],
      ["five rows from one visitor", times(5, { visitor: "v1" }), 1],
      ["four rows from one visitor", times(4, { visitor: "v1" }), 0],
    ];
    for (const [what, rows, posts] of cases) {
      await seed(db, rows);
      expect(await tick(db), what).toBe(posts);
    }
    await seed(db, times(10, {}));
    await db.exec("DELETE FROM vault.decrypted_secrets");
    expect(await tick(db), "a wave with no key row posted").toBe(0);
  });

  it("the command is main's with its condition widened in place, on the same schedule", async () => {
    const before = await job(await production());
    const after = await job(await widened());
    expect(after.schedule).toBe("7-59/15 * * * *");
    expect(after.active).toBe(true);
    expect(after.command.match(/statement_timeout/g) ?? []).toHaveLength(1);
    expect(after.command.startsWith("SET statement_timeout = '30s'; ")).toBe(true);
    expect(before.command.split(PER_VISITOR).length - 1, "main's gate is not in its command once").toBe(1);
    expect(after.command).not.toContain(PER_VISITOR);
    const gate = /WHERE (\(EXISTS[\s\S]*\)\)) AND EXISTS \(SELECT 1 FROM vault/.exec(after.command)?.[1];
    expect(gate, "the widened gate is not ANDed with the key row").toBeTruthy();
    expect(after.command.split(gate!).join(PER_VISITOR)).toBe(before.command);
  });

  it("a command that was never gated gets the wider gate and a statement_timeout", async () => {
    const db = await production(false);
    const before = await job(db);
    await db.exec(WIDENED());
    const after = await job(db);
    expect(after.command.startsWith("SET statement_timeout = '30s'; ")).toBe(true);
    await seed(db, times(10, {}));
    expect(await tick(db)).toBe(1);
    await seed(db, []);
    expect(await tick(db)).toBe(0);
    const gate = /WHERE (\(EXISTS[\s\S]*\)\)) AND EXISTS \(SELECT 1 FROM vault/.exec(after.command)?.[1];
    expect(after.command.slice("SET statement_timeout = '30s'; ".length).replace(`${gate} AND `, "")).toBe(before.command);
  });

  it("checks itself: the per-visitor-only gate left in place, a doubled gate or nowhere to put it raise", async () => {
    const db = await production();
    const verify = /DO \$verify\$[\s\S]*?\$verify\$;/.exec(WIDENED())![0];
    await expect(db.exec(verify)).rejects.toThrow(/still posts only for a visitor with five errors/);

    const twice = await production();
    await twice.exec("UPDATE cron.job SET command = command || ' UNION ALL ' || command WHERE jobname = 'check-error-spikes'");
    await expect(twice.exec(WIDENED())).rejects.toThrow(/per-visitor gate 2 times/);

    const bare = await production(false);
    await bare.query("UPDATE cron.job SET command = $1 WHERE jobname = 'check-error-spikes'", ["SELECT 1"]);
    await expect(bare.exec(WIDENED())).rejects.toThrow(/holds 0 "\) WHERE EXISTS \("/);

    const moved = await widened();
    await moved.exec("UPDATE cron.job SET schedule = '*/5 * * * *' WHERE jobname = 'check-error-spikes'");
    await expect(moved.exec(verify)).rejects.toThrow(/no longer active every 15 minutes/);
  });

  it("does nothing where pg_cron is not installed, or where the job is not scheduled", async () => {
    await expect(new PGlite().exec(WIDENED())).resolves.toBeDefined();
    const db = await production();
    await db.exec("DELETE FROM cron.job");
    await expect(db.exec(WIDENED())).resolves.toBeDefined();
  });
});

describe("the gate and the handler agree on which functions are paid", () => {
  const FUNCTIONS = readdirSync(resolve(ROOT, "supabase/functions"))
    .filter((f) => !f.startsWith("_") && statSync(resolve(ROOT, "supabase/functions", f)).isDirectory());

  it("three failures of each of the site's functions post and alarm together, or neither", async () => {
    const db = await widened();
    const paid: string[] = [];
    for (const fn of FUNCTIONS) {
      await seed(db, times(3, { fn }));
      const posts = await tick(db);
      world = new AlarmWorld();
      (globalThis as Record<string, unknown>).__alarmWorld = world;
      (globalThis as Record<string, unknown>).fetch = world.fetch();
      world.add(many(3, { code: "NON_2XX", fn }));
      const out = await run();
      expect({ fn, alarmed: out.mailed === true }, "the handler alarms on a function the gate never posts for, or the reverse")
        .toEqual({ fn, alarmed: posts === 1 });
      if (posts === 1) paid.push(fn);
    }
    for (const fn of ["analyze-resume", "create-checkout", "create-product-checkout", "verify-product-purchase", "generate-premium-package", "recover-purchase"]) {
      expect(paid, `${fn} takes or delivers a payment`).toContain(fn);
    }
    for (const fn of ["free-keyword-scan", "job-board", "parse-pdf", "agent-mcp"]) expect(paid).not.toContain(fn);
  });
});
