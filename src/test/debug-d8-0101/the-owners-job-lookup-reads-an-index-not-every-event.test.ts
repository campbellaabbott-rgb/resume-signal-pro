// @vitest-environment node
/**
 * THE OWNER'S JOB LOOKUP READS AN INDEX, NOT EVERY EVENT (full debug D8,
 * 2027-01-01; D8-05, migration 20270101122000).
 *
 * analytics_lookup(text) ends with
 *   WHERE e.target_id = q ORDER BY e.at DESC LIMIT 200
 * over analytics_events, and no migration indexed target_id, so every owner
 * lookup scanned and sorted every event ever recorded.
 *
 * In pglite: a stand-in analytics_events with the lane's own indexes on it,
 * 30,000 events, ANALYZE, then the fix. The lookup's exact predicate must
 * plan through the target_id index, with no Seq Scan. Without
 * 20270101122000 the plan is a Seq Scan plus a Sort and the case fails.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { SUPABASE_DEFAULTS } from "../helpers/supabase-defaults";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const DIR = resolve(__dirname, "../../../supabase/migrations");
const FILES = readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();
const read = (f: string) => readFileSync(resolve(DIR, f), "utf8");
const FIX = FILES.find((f) => f.includes("_the_owners_job_lookup_reads_an_index_not_every_event"));

/** Every CREATE INDEX the lane writes on analytics_events, as written. */
const LANE_INDEXES = FILES.flatMap((f) =>
  [...read(f).matchAll(/^CREATE INDEX IF NOT EXISTS \w+ ON public\.analytics_events [^;]*;/gm)].map((m) => m[0]))
  .filter((s) => !/target_id/.test(s));

let pg: PGlite;
beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(SUPABASE_DEFAULTS);
  await pg.exec(`
    CREATE TABLE public.analytics_events (event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(), at timestamptz NOT NULL,
      received_at timestamptz NOT NULL DEFAULT now(), name text NOT NULL, route text, target_id text, search_id uuid,
      position integer, user_id uuid, visitor_id uuid, session_id uuid);
    INSERT INTO public.analytics_events (at, name, target_id)
      SELECT now() - make_interval(secs => g), 'card_click', CASE WHEN g % 3 = 0 THEN NULL ELSE 'greenhouse:acme:' || (g % 5000) END
        FROM generate_series(1, 30000) g;`);
  for (const sql of LANE_INDEXES) await pg.exec(sql);
  if (FIX) {
    await pg.exec(read(FIX));
    await pg.exec(read(FIX));
  }
  await pg.exec(`ANALYZE public.analytics_events`);
}, 180_000);
afterAll(async () => { try { await pg.close(); } catch { /* best effort */ } });

describe("analytics_lookup's job arm", () => {
  it("the lane's other analytics_events indexes were read (the fixture is not vacuous)", () => {
    expect(LANE_INDEXES.length).toBeGreaterThanOrEqual(6);
  });

  it("plans through the target_id index, with no Seq Scan", async () => {
    const plan = (await pg.query<{ "QUERY PLAN": string }>(
      `EXPLAIN SELECT e.at, e.name FROM public.analytics_events e WHERE e.target_id = 'greenhouse:acme:42' ORDER BY e.at DESC LIMIT 200`))
      .rows.map((r) => r["QUERY PLAN"]).join("\n");
    expect(plan).toMatch(/(Index|Bitmap Index) Scan (Backward )?(using|on) analytics_events_target_at/);
    expect(plan).not.toMatch(/Seq Scan/);
  });

  it("the index is partial: rows with no target take no space in it", async () => {
    const def = (await pg.query<{ d: string }>(`SELECT pg_get_indexdef('public.analytics_events_target_at'::regclass) AS d`)).rows[0].d;
    expect(def).toMatch(/\(target_id, at DESC\) WHERE \(target_id IS NOT NULL\)/);
  });
});
