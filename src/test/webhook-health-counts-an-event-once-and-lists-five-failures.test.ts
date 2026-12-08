// @vitest-environment node
/**
 * WEBHOOK HEALTH COUNTS AN EVENT ONCE AND LISTS FIVE FAILURES (bug round of
 * 2026-11-19, lane db-guards: S10-128).
 *
 * WHAT WAS WRONG. get_webhook_health (20251223224123, its only definition
 * until this lane) joined every webhook_events row in the window to a
 * per-type grouped subquery, so each event was counted once per event type:
 * three types in the window read three times the received, processed and
 * failed counts. Its LIMIT 5 sat after jsonb_agg, so it limited the one
 * aggregated row and every failure in the window came back. /health-check
 * prints both and check-alerts reads the counts.
 *
 * WHAT THIS FILE HOLDS, in a real Postgres (pglite) started from Supabase's
 * default grants: the table and the first definition from 20251223224123,
 * then this lane's migration (its own self-check runs as it applies). Ten
 * events of three types in the window, seven of them failed, and two outside
 * it:
 *   - each event is counted once, by type too, and the rate is of those;
 *   - recent_failures is the five newest failures, newest first;
 *   - an empty window answers what the page and check-alerts expect;
 *   - only the service role can ask, and asking as it works (INVOKER);
 *   - TEETH: the first definition, over the same rows, answers thirty
 *     received and all seven failures.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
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
const FIRST = "20251223224123";
const FIX = "the_webhook_health_totals_count_each_event_once";

type Health = {
  total_received: unknown; processed_successfully: unknown; processing_failed: unknown; success_rate: unknown;
  avg_processing_time_ms: unknown; events_by_type: Record<string, number>; recent_failures: Array<{ event_type: string; error: string; created_at: string }>;
};

const OPEN: PGlite[] = [];
afterAll(async () => { for (const db of OPEN) { try { await db.close(); } catch { /* best effort */ } } });

async function boot(withFix: boolean): Promise<PGlite> {
  const db = new PGlite();
  OPEN.push(db);
  await db.exec(SUPABASE_DEFAULTS);
  await db.exec(byStamp(FIRST));
  if (withFix) {
    const sql = byTitle(FIX);
    await db.exec(sql);
    await db.exec(sql); // safe to re-run
  }
  return db;
}

/** Ten events in the window (two completed checkouts, one refund, seven failed invoices) and two a day old. */
async function seed(db: PGlite) {
  await db.exec("TRUNCATE public.webhook_events");
  await db.exec(`
    INSERT INTO public.webhook_events (event_type, event_id, processed, processing_error, processing_time_ms, created_at)
    SELECT CASE WHEN g <= 2 THEN 'checkout.session.completed' WHEN g = 3 THEN 'charge.refunded' ELSE 'invoice.payment_failed' END,
           'evt_in_window_' || g,
           g <= 3,
           CASE WHEN g > 3 THEN 'failure ' || g ELSE NULL END,
           100,
           now() - make_interval(mins => g)
      FROM generate_series(1, 10) g;
    INSERT INTO public.webhook_events (event_type, event_id, processed, processing_error, processing_time_ms, created_at) VALUES
      ('invoice.payment_failed', 'evt_old_1', false, 'old failure', 100, now() - interval '30 hours'),
      ('customer.created', 'evt_old_2', true, NULL, 100, now() - interval '30 hours');`);
}

const ask = async (db: PGlite, hours = 24): Promise<Health> =>
  (await db.query<Health>("SELECT * FROM public.get_webhook_health($1)", [hours])).rows[0];

describe("the fixed get_webhook_health, in a real Postgres", () => {
  let db: PGlite;
  beforeAll(async () => { db = await boot(true); });

  it("counts each event in the window once, overall and by type, and the success rate is of those", async () => {
    await seed(db);
    const h = await ask(db);
    expect(Number(h.total_received)).toBe(10);
    expect(Number(h.processed_successfully)).toBe(3);
    expect(Number(h.processing_failed)).toBe(7);
    expect(Number(h.success_rate)).toBe(30);
    expect(Number(h.avg_processing_time_ms)).toBe(100);
    expect(h.events_by_type).toEqual({ "checkout.session.completed": 2, "charge.refunded": 1, "invoice.payment_failed": 7 });
  });

  it("lists the five newest failures in the window, newest first", async () => {
    await seed(db);
    const h = await ask(db);
    expect(h.recent_failures.map((f) => f.error)).toEqual(["failure 4", "failure 5", "failure 6", "failure 7", "failure 8"]);
    expect(h.recent_failures.every((f) => f.event_type === "invoice.payment_failed")).toBe(true);
    const at = h.recent_failures.map((f) => Date.parse(f.created_at));
    expect([...at].sort((a, b) => b - a)).toEqual(at);
  });

  it("a window with fewer than five failures lists every one of them", async () => {
    await seed(db);
    await db.exec("DELETE FROM public.webhook_events WHERE event_id IN ('evt_in_window_4', 'evt_in_window_5', 'evt_in_window_6', 'evt_in_window_7', 'evt_in_window_8')");
    const h = await ask(db);
    expect(Number(h.total_received)).toBe(5);
    expect(h.recent_failures.map((f) => f.error)).toEqual(["failure 9", "failure 10"]);
  });

  it("an empty window answers zero counts, a rate of 100, an empty object and an empty list", async () => {
    await seed(db);
    const h = await ask(db, 0);
    expect(Number(h.total_received)).toBe(0);
    expect(Number(h.processed_successfully)).toBe(0);
    expect(Number(h.processing_failed)).toBe(0);
    expect(Number(h.success_rate)).toBe(100);
    expect(h.avg_processing_time_ms).toBeNull();
    expect(h.events_by_type).toEqual({});
    expect(h.recent_failures).toEqual([]);
  });

  it("only the service role can ask, and asking as it reads the table (no definer rights needed)", async () => {
    const can = await db.query<{ anon: boolean; auth: boolean; svc: boolean; definer: boolean }>(`
      SELECT has_function_privilege('anon', 'public.get_webhook_health(integer)', 'EXECUTE') AS anon,
             has_function_privilege('authenticated', 'public.get_webhook_health(integer)', 'EXECUTE') AS auth,
             has_function_privilege('service_role', 'public.get_webhook_health(integer)', 'EXECUTE') AS svc,
             (SELECT prosecdef FROM pg_proc WHERE oid = 'public.get_webhook_health(integer)'::regprocedure) AS definer`);
    expect(can.rows[0]).toEqual({ anon: false, auth: false, svc: true, definer: false });

    await seed(db);
    await db.exec("SET ROLE service_role");
    try {
      expect(Number((await ask(db)).total_received)).toBe(10);
    } finally {
      await db.exec("RESET ROLE");
    }
    await db.exec("SET ROLE anon");
    try {
      await expect(ask(db)).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("RESET ROLE");
    }
  });
});

describe("the check has teeth", () => {
  it("TEETH: the first definition, over the same rows, counts every event once per event type and lists every failure", async () => {
    const db = await boot(false);
    await seed(db);
    const h = await ask(db);
    expect(Number(h.total_received), "the first definition no longer multiplies -- RE-ANCHOR this tooth").toBe(30);
    expect(Number(h.processing_failed)).toBe(21);
    expect(h.recent_failures).toHaveLength(7);
  });
});
