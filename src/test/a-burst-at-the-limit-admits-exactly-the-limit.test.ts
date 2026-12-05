// @vitest-environment node
/**
 * A BURST AT THE LIMIT ADMITS EXACTLY THE LIMIT (bug round of 2026-11-19,
 * lane db-guards: S10-081).
 *
 * WHAT WAS WRONG. check_rate_limit (20261009110000) read request_count with
 * a plain SELECT, judged it, and then ran a separate UPDATE +1. The read
 * locks nothing, so N calls that arrive together at max-1 each read max-1,
 * each pass and each add one; an expired window admitted a burst the same
 * way. Every per-address allowance on the limiter (the free scan's 7 a day,
 * a purchase's generator calls, the parsers, the board's allowances) was a
 * rate, not a cap.
 *
 * WHAT HOLDS NOW (20261207142000): the count is taken and answered by one
 * INSERT ... ON CONFLICT DO UPDATE ... RETURNING. Postgres locks the
 * conflicting row before it evaluates the update's condition, so a second
 * caller on the key waits for the first and judges the count the first
 * wrote.
 *
 * HOW THIS FILE PROVES IT. pglite is one connection, so two callers cannot
 * run at once here. What a second caller would queue behind is the lock the
 * first holds while it decides, and that is visible in one session: a
 * refused call at the limit leaves the row locked by its own transaction
 * (xmax is that transaction), because the decision was taken on the locked
 * row. The previous definition decides on a read that locks nothing, and
 * its refused call leaves the row untouched (TEETH). Beside that, in a real
 * Postgres started from Supabase's default grants, both definitions are run
 * over the same calls, and the new one keeps every answer the old one gave
 * in sequence: N admitted, the next refused and not counted, one slot given
 * back by the free scan's give_back_scan_day opens exactly one call, a
 * passed window starts again at one. It also starts again on a row whose
 * window or count is NULL, where the old one admitted every call.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { sqlCodeOf } from "./helpers/strip-comments";
import { SUPABASE_DEFAULTS } from "./helpers/supabase-defaults";

// PGLITE BOOTS A POSTGRES, SO ITS HOOK IS NOT A UNIT TEST.
vi.setConfig({ hookTimeout: 120_000, testTimeout: 30_000 });

const MIG = resolve(__dirname, "../../supabase/migrations");
const FILES = readdirSync(MIG).filter((f) => f.endsWith(".sql")).sort();
const byStamp = (stamp: string) => {
  const f = FILES.find((x) => x.startsWith(`${stamp}_`));
  if (!f) throw new Error(`no migration ${stamp}_*.sql`);
  return readFileSync(resolve(MIG, f), "utf8");
};
/** Found by its title, so the stamp the integrator gives it does not matter. */
const byTitle = (title: string) => {
  const f = FILES.find((x) => x.endsWith(`_${title}.sql`));
  if (!f) throw new Error(`no migration *_${title}.sql`);
  return readFileSync(resolve(MIG, f), "utf8");
};
/** The first terminated CREATE of public.<fn> in a file's code, whatever its dollar tag. */
const definitionIn = (sql: string, fn: string): string => {
  const re = new RegExp(`CREATE\\s+(?:OR\\s+REPLACE\\s+)?FUNCTION\\s+public\\.${fn}\\s*\\([\\s\\S]*?\\)\\s*RETURNS[\\s\\S]*?\\bAS\\s+\\$([A-Za-z_]*)\\$[\\s\\S]*?\\$\\1\\$;`, "i");
  const m = re.exec(sqlCodeOf(sql));
  if (!m) throw new Error(`no definition of public.${fn}`);
  return m[0];
};

/** The definition every allowance ran on until this lane. */
const PREVIOUS = definitionIn(byStamp("20261009110000"), "check_rate_limit");
const FIX = "a_rate_limit_is_counted_in_one_statement";
const GIVE_BACK = definitionIn(byStamp("20261112170000"), "give_back_scan_day");
const TABLE = /CREATE TABLE public\.rate_limits \([\s\S]*?\);/.exec(sqlCodeOf(byStamp("20251216002238")))![0];

const OPEN: PGlite[] = [];
afterAll(async () => { for (const db of OPEN) { try { await db.close(); } catch { /* best effort */ } } });

/** The table as production holds it: closed to the client roles, every privilege for the service role (20261112102000). */
async function boot(limiter: "previous" | "fixed"): Promise<PGlite> {
  const db = new PGlite();
  OPEN.push(db);
  await db.exec(SUPABASE_DEFAULTS);
  await db.exec(TABLE);
  await db.exec("REVOKE ALL ON TABLE public.rate_limits FROM PUBLIC, anon, authenticated; GRANT ALL ON TABLE public.rate_limits TO service_role;");
  if (limiter === "previous") await db.exec(PREVIOUS);
  else {
    const sql = byTitle(FIX);
    await db.exec(sql);
    await db.exec(sql); // safe to re-run
  }
  await db.exec(GIVE_BACK);
  return db;
}

type Q = { query: PGlite["query"] };
const check = (tx: Q, key: string, fn: string, max: number, minutes = 60) =>
  tx.query<{ ok: boolean }>("SELECT public.check_rate_limit($1, $2, $3, $4) AS ok", [key, fn, max, minutes]).then((r) => r.rows[0].ok);
const countOf = (tx: Q, key: string, fn: string) =>
  tx.query<{ n: number | null }>("SELECT request_count AS n FROM public.rate_limits WHERE ip_address = $1 AND function_name = $2", [key, fn]).then((r) => r.rows[0]?.n ?? null);
const plant = (db: PGlite, key: string, fn: string, count: number | null, minutesAgo: number | null) =>
  db.query(
    "INSERT INTO public.rate_limits (ip_address, function_name, request_count, window_start) VALUES ($1, $2, $3, CASE WHEN $4::int IS NULL THEN NULL ELSE now() - make_interval(mins => $4::int) END)",
    [key, fn, count, minutesAgo],
  );

/** What a caller of either definition sees for the same calls, in sequence. */
async function sequence(db: PGlite) {
  const out: Record<string, unknown> = {};
  const admitted: boolean[] = [];
  for (let i = 0; i < 6; i++) admitted.push(await check(db, "198.51.100.20", "free-keyword-scan", 5, 1440));
  out.admitted = admitted;
  out.countAfterRefusal = await countOf(db, "198.51.100.20", "free-keyword-scan");
  await db.query("SELECT public.give_back_scan_day('198.51.100.20', 'free-keyword-scan')");
  out.afterGiveBack = [await check(db, "198.51.100.20", "free-keyword-scan", 5, 1440), await check(db, "198.51.100.20", "free-keyword-scan", 5, 1440)];
  await plant(db, "198.51.100.21", "job-board-report", 10, 61);
  out.passedWindow = await check(db, "198.51.100.21", "job-board-report", 10, 60);
  out.passedWindowCount = await countOf(db, "198.51.100.21", "job-board-report");
  out.otherKey = await check(db, "198.51.100.22", "free-keyword-scan", 5, 1440);
  return out;
}

const EXPECTED = {
  admitted: [true, true, true, true, true, false],
  countAfterRefusal: 5,
  afterGiveBack: [true, false],
  passedWindow: true,
  passedWindowCount: 1,
  otherKey: true,
};

describe("the fixed check_rate_limit, in a real Postgres", () => {
  let db: PGlite;
  beforeAll(async () => { db = await boot("fixed"); });

  it("a limit of five admits five, refuses the sixth without counting it, and a slot given back opens exactly one call", async () => {
    expect(await sequence(db)).toEqual(EXPECTED);
  });

  it("a call at the limit is judged on the row it holds locked, so a second caller would wait for it", async () => {
    await plant(db, "198.51.100.30", "job-board-verify", 3, 5);
    const seen = await db.transaction(async (tx) => {
      const ok = await check(tx, "198.51.100.30", "job-board-verify", 3);
      const r = await tx.query<{ locked: boolean }>(
        "SELECT xmax::text = pg_current_xact_id()::text AS locked FROM public.rate_limits WHERE ip_address = '198.51.100.30' AND function_name = 'job-board-verify'",
      );
      return { ok, locked: r.rows[0].locked };
    });
    expect(seen).toEqual({ ok: false, locked: true });
    expect(await countOf(db, "198.51.100.30", "job-board-verify"), "the refused call was counted").toBe(3);
  });

  it("the call that reaches the limit is the last one admitted", async () => {
    await plant(db, "198.51.100.31", "job-board-click", 299, 10);
    expect(await check(db, "198.51.100.31", "job-board-click", 300)).toBe(true);
    expect(await check(db, "198.51.100.31", "job-board-click", 300)).toBe(false);
    expect(await countOf(db, "198.51.100.31", "job-board-click")).toBe(300);
  });

  it("a row with no window or no count starts again at one instead of admitting every call", async () => {
    await plant(db, "198.51.100.32", "parse-docx", null, 5);
    await plant(db, "198.51.100.33", "parse-docx", 3, null);
    for (const key of ["198.51.100.32", "198.51.100.33"]) {
      const answers: boolean[] = [];
      for (let i = 0; i < 4; i++) answers.push(await check(db, key, "parse-docx", 3));
      expect(answers, key).toEqual([true, true, true, false]);
      expect(await countOf(db, key, "parse-docx"), key).toBe(3);
    }
  });

  it("keeps its bounds, and only the service role can call it, counting as itself (no definer rights needed)", async () => {
    await expect(check(db, "198.51.100.34", "x", 1001)).rejects.toThrow(/Invalid rate limit value/);
    await expect(check(db, "198.51.100.34", "x", 5, 1441)).rejects.toThrow(/Invalid time window value/);
    const can = await db.query<{ anon: boolean; auth: boolean; svc: boolean; definer: boolean }>(`
      SELECT has_function_privilege('anon', 'public.check_rate_limit(text,text,integer,integer)', 'EXECUTE') AS anon,
             has_function_privilege('authenticated', 'public.check_rate_limit(text,text,integer,integer)', 'EXECUTE') AS auth,
             has_function_privilege('service_role', 'public.check_rate_limit(text,text,integer,integer)', 'EXECUTE') AS svc,
             (SELECT prosecdef FROM pg_proc WHERE oid = 'public.check_rate_limit(text,text,integer,integer)'::regprocedure) AS definer`);
    expect(can.rows[0]).toEqual({ anon: false, auth: false, svc: true, definer: false });
    await db.exec("SET ROLE service_role");
    try {
      expect(await check(db, "198.51.100.35", "send-scan-report", 2)).toBe(true);
      expect(await check(db, "198.51.100.35", "send-scan-report", 2)).toBe(true);
      expect(await check(db, "198.51.100.35", "send-scan-report", 2)).toBe(false);
    } finally {
      await db.exec("RESET ROLE");
    }
    await db.exec("SET ROLE anon");
    try {
      await expect(check(db, "198.51.100.36", "x", 5)).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("RESET ROLE");
    }
  });
});

describe("the check has teeth", () => {
  let db: PGlite;
  beforeAll(async () => { db = await boot("previous"); });

  it("the previous definition gave the same answers in sequence, so nothing a caller relies on moved", async () => {
    expect(await sequence(db)).toEqual(EXPECTED);
  });

  it("TEETH: the previous definition judged the limit on a read that locks nothing", async () => {
    await plant(db, "198.51.100.30", "job-board-verify", 3, 5);
    const seen = await db.transaction(async (tx) => {
      const ok = await check(tx, "198.51.100.30", "job-board-verify", 3);
      const r = await tx.query<{ locked: boolean }>(
        "SELECT xmax::text = pg_current_xact_id()::text AS locked FROM public.rate_limits WHERE ip_address = '198.51.100.30' AND function_name = 'job-board-verify'",
      );
      return { ok, locked: r.rows[0].locked };
    });
    expect(seen, "the previous definition now locks the row it judges -- RE-ANCHOR this tooth").toEqual({ ok: false, locked: false });
  });

  it("TEETH: the previous definition admitted every call on a row whose count is NULL", async () => {
    await plant(db, "198.51.100.37", "parse-docx", null, 5);
    const answers: boolean[] = [];
    for (let i = 0; i < 4; i++) answers.push(await check(db, "198.51.100.37", "parse-docx", 3));
    expect(answers).toEqual([true, true, true, true]);
  });
});
