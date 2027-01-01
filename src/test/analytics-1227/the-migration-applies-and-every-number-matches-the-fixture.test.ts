/**
 * THE MIGRATION, ON A FRESH SUPABASE-SHAPED SCHEMA, AND EVERY OVERVIEW
 * NUMBER AGAINST THE SAME NUMBER COMPUTED IN PLAIN JS FROM THE FIXTURE.
 *
 *  - It applies twice; RLS is on and no client role can read a table or call
 *    a reader (the owner reads through the service role only).
 *  - An event is kept once whatever the resends; a sign-in back-fills the
 *    browser's earlier events; Accept joins the tab's cookieless events.
 *  - Overview totals and per-day series, over three ranges, five filters and
 *    two day zones (one either side of the US clock change), equal the JS.
 *  - Board loads with nothing chosen and lists other pages fill are not
 *    searches unless All searches is on.
 *  - The daily rollup equals the raw rows; the hourly job is scheduled hourly.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { freshDb, ingest, migrationSql, one } from "./db";
import { buildFixture, expectedOverview, uuidOf, type Filter } from "./fixture";

let db: PGlite;
const fixture = buildFixture();

beforeAll(async () => {
  db = await freshDb();
  for (let i = 0; i < fixture.length; i += 50) await ingest(db, fixture.slice(i, i + 50));
}, 60_000);
afterAll(async () => { await db?.close(); });

describe("the migration file", () => {
  const sql = migrationSql();
  it("opens with the reviewed cron line, schedules nothing more often than hourly, and holds no forbidden word or transaction", () => {
    expect(sql.split("\n")[0]).toMatch(/^-- lovable-cron-fallback-reviewed: /);
    expect(sql).not.toMatch(/vault|secret|decrypt/i);
    expect(sql).not.toMatch(/^\s*(BEGIN|COMMIT|ROLLBACK)\s*;/im);
    const schedules = [...sql.matchAll(/cron\.schedule\('([^']+)',\s*'([^']+)'/g)];
    expect(schedules.map((m) => m[1])).toEqual(["analytics-rollup"]);
    for (const [, , cron] of schedules) expect(cron.split(" ")[0]).toMatch(/^\d+$/);
  });
});

describe("grants", () => {
  it("RLS is on and anon and authenticated hold nothing on the tables or the functions", { timeout: 30_000 }, async () => {
    for (const t of ["analytics_events", "analytics_visitors", "analytics_daily", "analytics_rate"]) {
      const r = await db.query<{ rls: boolean }>("SELECT relrowsecurity AS rls FROM pg_class WHERE oid = $1::regclass", [`public.${t}`]);
      expect(r.rows[0].rls, t).toBe(true);
      for (const role of ["anon", "authenticated"]) {
        const p = await db.query<{ ok: boolean }>("SELECT has_table_privilege($1, $2, 'SELECT') OR has_table_privilege($1, $2, 'INSERT') AS ok", [role, `public.${t}`]);
        expect(p.rows[0].ok, `${role} on ${t}`).toBe(false);
      }
    }
    const fns = await db.query<{ f: string; anon: boolean; auth: boolean; svc: boolean }>(
      `SELECT p.oid::regprocedure::text AS f, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon,
              has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth, has_function_privilege('service_role', p.oid, 'EXECUTE') AS svc
         FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname LIKE 'analytics\\_%'`);
    expect(fns.rows.length).toBeGreaterThan(20);
    for (const r of fns.rows) {
      expect(r.anon, r.f).toBe(false);
      expect(r.auth, r.f).toBe(false);
      expect(r.svc, r.f).toBe(true);
    }
  });

  it("an anonymous caller is refused at the reader itself", async () => {
    await db.exec("SET ROLE anon");
    await expect(db.query("SELECT public.analytics_overview(now() - interval '1 day', now())")).rejects.toThrow(/permission denied/);
    await expect(db.query("SELECT count(*) FROM public.analytics_events")).rejects.toThrow(/permission denied/);
    await db.exec("RESET ROLE");
  });

  it("the rollup runs hourly at minute 17", async () => {
    const r = await db.query<{ schedule: string }>("SELECT schedule FROM cron.job WHERE jobname = 'analytics-rollup'");
    expect(r.rows[0].schedule).toBe("17 * * * *");
  });
});

describe("ingest", () => {
  it("keeps every fixture event exactly once, and a resend adds nothing", async () => {
    expect(await one(db, "SELECT count(*)::int AS x FROM analytics_events")).toBe(fixture.length);
    const again = await ingest(db, fixture.slice(0, 40));
    expect(again.recorded).toBe(0);
    expect(again.duplicate).toBe(40);
    expect(await one(db, "SELECT count(*)::int AS x FROM analytics_events")).toBe(fixture.length);
  });

  it("a sign-in back-fills the member onto the browser's earlier events", async () => {
    const v = uuidOf(7, 1), u = uuidOf(8, 1);
    await ingest(db, [
      { event_id: uuidOf(6, 1), at: "2026-01-05T10:00:00Z", name: "page_view", visitor_id: v, consent: "automatic", is_bot: false },
      { event_id: uuidOf(6, 2), at: "2026-01-05T10:01:00Z", name: "board_search", visitor_id: v, consent: "automatic", is_bot: false, props: { kind: "search" } },
    ]);
    await ingest(db, [{ event_id: uuidOf(6, 3), at: "2026-01-05T10:02:00Z", name: "sign_in", visitor_id: v, user_id: u, consent: "automatic", is_bot: false }]);
    expect(await one(db, "SELECT count(*)::int AS x FROM analytics_events WHERE visitor_id = $1 AND user_id = $2", [v, u])).toBe(3);
  });

  it("Accept joins the tab's cookieless events to the browser's stored id", async () => {
    const tab = uuidOf(7, 2), stored = uuidOf(7, 3);
    await ingest(db, [{ event_id: uuidOf(6, 10), at: "2026-01-06T10:00:00Z", name: "page_view", visitor_id: tab, consent: "cookieless", is_bot: false }]);
    await ingest(db, [{ event_id: uuidOf(6, 11), at: "2026-01-06T10:01:00Z", name: "consent_granted", visitor_id: stored, consent: "granted", is_bot: false, props: { from_visitor: tab } }]);
    expect(await one(db, "SELECT count(*)::int AS x FROM analytics_events WHERE visitor_id = $1", [stored])).toBe(2);
    expect(await one(db, "SELECT count(*)::int AS x FROM analytics_events WHERE visitor_id = $1", [tab])).toBe(0);
  });

  it("over the hourly cap for an address nothing is kept", async () => {
    const r = await ingest(db, [
      { event_id: uuidOf(6, 20), at: "2026-01-07T10:00:00Z", name: "page_view", is_bot: false, consent: "automatic" },
      { event_id: uuidOf(6, 21), at: "2026-01-07T10:00:01Z", name: "page_view", is_bot: false, consent: "automatic" },
    ], "b-capped", 1);
    expect(r.limited).toBeGreaterThan(0);
    expect(await one(db, "SELECT count(*)::int AS x FROM analytics_events WHERE event_id = $1", [uuidOf(6, 20)])).toBe(0);
  });

  it("a name, a country or a basis outside the rules is refused by the table", async () => {
    await expect(ingest(db, [{ event_id: uuidOf(6, 30), name: "Bad Name", is_bot: false, consent: "automatic" }])).rejects.toThrow();
    await expect(ingest(db, [{ event_id: uuidOf(6, 31), name: "ok", consent: "sold", is_bot: false }])).rejects.toThrow();
    await expect(ingest(db, [{ event_id: uuidOf(6, 32), name: "ok", country: "usa", consent: "automatic", is_bot: false }])).rejects.toThrow();
  });
});

describe("the overview equals the fixture computed in plain JS", () => {
  const ranges: Array<[string, string]> = [
    ["2026-03-02T05:00:00Z", "2026-03-13T04:00:00Z"],
    ["2026-03-07T05:00:00Z", "2026-03-09T04:00:00Z"], // spans the US clock change (2026-03-08)
    ["2026-03-04T00:00:00Z", "2026-03-05T00:00:00Z"],
  ];
  const filters: Filter[] = [
    {},
    { humans_only: false },
    { country: "us" },
    { signed_in: "yes", tz: "Europe/Berlin" },
    { device: "mobile", all_searches: true },
    { source: "email", tz: "UTC" },
  ];
  for (const [from, to] of ranges) {
    for (const f of filters) {
      it(`${from.slice(5, 13)} → ${to.slice(5, 13)} ${JSON.stringify(f)}`, { timeout: 60_000 }, async () => {
        const got = await one<Record<string, unknown>>(db, "SELECT public.analytics_overview($1, $2, $3::jsonb) AS x", [from, to, JSON.stringify(f)]);
        const want = expectedOverview(fixture, from, to, f);
        for (const k of ["events", "visitors", "members", "actors", "sessions", "page_views", "searches", "clicks", "errors", "sign_ups", "fits", "saves", "applies"] as const) {
          expect(Number(got[k]), k).toBe(want[k]);
        }
        const daily = (got.daily as Array<Record<string, unknown>>).map((d) => ({
          day: String(d.day).slice(0, 10), events: Number(d.events), actors: Number(d.actors), searches: Number(d.searches), applies: Number(d.applies),
        }));
        expect(daily).toEqual(want.daily);
        expect(got.tz).toBe(f.tz ?? "America/New_York");
      });
    }
  }

  it("a zone Postgres does not know falls back to New York", async () => {
    const got = await one<Record<string, unknown>>(db, "SELECT public.analytics_overview(now(), now(), $1::jsonb) AS x", [JSON.stringify({ tz: "Mars/Olympus" })]);
    expect(got.tz).toBe("America/New_York");
  });
});

describe("the daily rollup", () => {
  it("equals the raw rows for every fixture day, and the '*' rows count each person once", { timeout: 120_000 }, async () => {
    for (let d = 2; d <= 12; d++) {
      const day = `2026-03-${String(d).padStart(2, "0")}`;
      await db.query("SELECT public.analytics_rollup($1::date)", [day]);
      const c = await one<{ raw: number; rollup: number; rollup_star: number }>(db, "SELECT public.analytics_rollup_check($1::date) AS x", [day]);
      expect(Number(c.rollup), day).toBe(Number(c.raw));
      expect(Number(c.rollup_star), day).toBe(Number(c.raw));
      const from = `${day}T00:00:00Z`, to = new Date(Date.parse(from) + 86_400_000).toISOString();
      const series = await db.query<{ visitors: number }>("SELECT * FROM public.analytics_daily_series($1::date, $1::date, '{\"humans_only\": false}'::jsonb)", [day]);
      const want = new Set(fixture.filter((e) => e.at >= from && e.at < to && e.visitor_id).map((e) => e.visitor_id)).size;
      expect(Number(series.rows[0]?.visitors ?? 0), day).toBe(want);
    }
  });
});

describe("the other readers answer on the fixture", () => {
  const R = ["2026-03-01T00:00:00Z", "2026-03-14T00:00:00Z"];
  it("funnel, retention, searches, insights, quality, live, lookup, raw and existing all answer", { timeout: 120_000 }, async () => {
    const funnel = await db.query<{ step: string; actors: number }>("SELECT * FROM public.analytics_funnel(ARRAY['page_view','apply_click'], $1, $2, '{}'::jsonb)", R);
    expect(funnel.rows.map((r) => r.step)).toEqual(["page_view", "apply_click"]);
    expect(Number(funnel.rows[1].actors)).toBeLessThanOrEqual(Number(funnel.rows[0].actors));
    const ret = await db.query("SELECT * FROM public.analytics_retention($1, $2, '{}'::jsonb, 4)", R);
    expect(ret.rows.length).toBeGreaterThan(0);
    const searches = await one<{ site: { searches: number } }>(db, "SELECT public.analytics_searches($1, $2, '{}'::jsonb) AS x", R);
    const all = await one<{ site: { searches: number } }>(db, "SELECT public.analytics_searches($1, $2, '{\"all_searches\": true}'::jsonb) AS x", R);
    expect(Number(all.site.searches)).toBeGreaterThan(Number(searches.site.searches));
    for (const q of [
      "SELECT public.analytics_insights($1, $2, '{}'::jsonb) AS x",
      "SELECT public.analytics_quality($1, $2) AS x",
      "SELECT public.analytics_existing($1, $2) AS x",
      "SELECT public.analytics_health($1, $2, '{}'::jsonb) AS x",
      "SELECT public.analytics_agents($1, $2) AS x",
      "SELECT public.analytics_paths($1, $2, '{}'::jsonb) AS x",
    ]) expect(await one(db, q, R), q).toBeTruthy();
    expect(await one(db, "SELECT public.analytics_lookup($1) AS x", [uuidOf(1, 1)])).toBeTruthy();
    const raw = await one<unknown[]>(db, "SELECT public.analytics_raw($1, $2, '{}'::jsonb) AS x", R);
    expect(Array.isArray(raw) && raw.length > 0).toBe(true);
  });
});
