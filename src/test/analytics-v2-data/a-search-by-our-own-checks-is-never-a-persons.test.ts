/**
 * ROUND 3: EVERY SEARCH NUMBER IS PEOPLE'S BY DEFAULT.
 *
 * The owner read "desinger: 164 searches, zero results" off the dashboard as
 * lost demand. It was scan-heartbeat's hourly probe (caller maintenance).
 * Here one range holds the site, the MCP connector, the API, our own checks,
 * a digest and an unlabelled call, first pages and Load more, and every
 * board-search figure is checked: our own checks are in no term list, appear
 * once in the maintenance count, and the per-caller split adds up to every
 * call. The miss log (no caller) is matched to its search event.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { freshDb, ingest, one, rows } from "./db";

const FROM = "2026-03-02T05:00:00Z", TO = "2026-03-09T05:00:00Z";
type Board = {
  scope: string; total: number; zero: number; requests: number; all_calls: number; own_checks: number; not_counted: number;
  by_class: Array<{ class: string; counted: boolean; calls: number; searches: number; zero: number }>;
  callers: Array<{ caller: string; n: number }>;
  top_terms: Array<{ q: string; n: number; zero: number; site: number; mcp: number; api: number; other: number; supply: number }>;
  zero_terms: Array<{ q: string; location: string; n: number; did_you_mean: string | null }>;
  own_check_terms: Array<{ q: string; n: number; zero: number }>;
  agent_terms: Array<{ caller: string; q: string; n: number }>;
  places: Array<{ location: string; n: number }>;
  trend: Array<{ day: string; n: number; zero: number }>;
};
const board = async (db: PGlite, f: Record<string, unknown> = {}) =>
  (await one<{ board: Board }>(db, "SELECT public.analytics_searches($1, $2, $3::jsonb) AS x", [FROM, TO, JSON.stringify(f)])).board;

// (q, location, results, total, offset, caller, at)
const EVENTS: Array<[string, string, number, number | null, number, string | null, string]> = [
  ["nurse", "boston", 20, 400, 0, "web", "2026-03-03T15:00:00Z"],
  ["nurse", "boston", 20, 400, 20, "web", "2026-03-03T15:00:30Z"], // Load more: a request, not a search
  ["Nurse ", "", 20, 380, 0, "web", "2026-03-04T15:00:00Z"],
  ["nurse", "", 20, 390, 0, "mcp", "2026-03-04T16:00:00Z"],
  ["accountant", "", 5, 5, 0, "api", "2026-03-05T15:00:00Z"],
  ["welder", "boise", 0, 0, 0, "web", "2026-03-05T16:00:00Z"],
  ["desinger", "", 0, 0, 0, "maintenance", "2026-03-03T10:00:00Z"],
  ["desinger", "", 0, 0, 0, "maintenance", "2026-03-03T11:00:00Z"],
  ["desinger", "", 0, 0, 0, "maintenance", "2026-03-03T12:00:00Z"],
  ["nurse", "", 20, 400, 0, "maintenance", "2026-03-03T13:00:00Z"],
  ["nurse", "", 20, 400, 20, "maintenance", "2026-03-03T13:00:05Z"],
  ["zzzqqxnonsensequery", "", 0, 0, 0, "maintenance", "2026-03-03T14:00:00Z"],
  ["nurse", "", 20, 400, 0, "digest", "2026-03-06T08:00:00Z"],
  ["barista", "", 0, 0, 0, null, "2026-03-06T09:00:00Z"],
  ["nurse", "", 20, 400, 0, "web", "2026-03-10T15:00:00Z"], // outside the range
];
// (q, location, at): the board's miss log, which names no caller.
const MISSES: Array<[string, string, string]> = [
  ["desinger", "", "2026-03-03T10:00:01Z"], // our own check's
  ["welder", "boise", "2026-03-05T16:00:02Z"], // a person's
  ["barista", "", "2026-03-06T09:00:01Z"], // an unlabelled call's
  ["zookeeper", "", "2026-03-07T12:00:00Z"], // no event near: unknown
];

let db: PGlite;
beforeAll(async () => {
  db = await freshDb();
  for (const [q, loc, results, total, off, caller, at] of EVENTS) {
    await db.query("INSERT INTO public.job_board_search_events (q, location, results, total, offset_n, caller, at) VALUES ($1, $2, $3, $4, $5, $6, $7)", [q, loc, results, total, off, caller, at]);
  }
  for (const [q, loc, at] of MISSES) await db.query("INSERT INTO public.job_board_search_misses (q, location, src, at) VALUES ($1, $2, 'list', $3)", [q, loc, at]);
  await db.query(`INSERT INTO public.job_board_search_rollup (day, route, caller, searches, zero_results, clicked_searches, distinct_queries) VALUES
    ('2026-03-03', 'ranked', 'web', 2, 0, 1, 1), ('2026-03-03', 'ranked', 'maintenance', 5, 4, 0, 3), ('2026-03-03', 'ranked', 'unknown', 1, 1, 0, 1)`);
  // The page records the board's "did you mean" with its search (round 3).
  await ingest(db, [{
    event_id: "00000002-0000-4000-8000-000000000001", at: "2026-03-05T16:00:00.000Z", name: "board_search", route: "/jobs", element: null,
    target_kind: "search", target_id: "00000005-0000-4000-8000-000000000001", search_id: "00000005-0000-4000-8000-000000000001", position: null,
    visitor_id: "00000001-0000-4000-8000-000000000001", user_id: null, session_id: "00000004-0000-4000-8000-000000000001", seq: 1,
    source_class: "direct", referrer: null, utm_source: null, utm_medium: null, utm_campaign: null, country: "US", language: null, timezone: null,
    device: "desktop", browser: "Chrome", os: null, screen: null, is_bot: false, bot_reason: null, consent: "automatic",
    props: { kind: "search", q: "welder", location: "boise", results: 0, offset: 0, did_you_mean: "welding" },
  }]);
}, 60_000);
afterAll(async () => { await db?.close(); });

describe("analytics_searches, the board half", () => {
  it("a search by our own checks is in no term list, and in the maintenance count once", async () => {
    const b = await board(db);
    expect(b.scope).toBe("people");
    const terms = b.top_terms.map((t) => t.q);
    expect(terms).not.toContain("desinger");
    expect(terms).not.toContain("zzzqqxnonsensequery");
    expect(b.zero_terms.map((t) => t.q)).not.toContain("desinger");
    // own checks: 3 desinger + 2 nurse (a first page and a Load more) + 1 probe.
    expect(b.own_checks).toBe(6);
    expect(b.own_check_terms).toEqual([{ q: "desinger", n: 3, zero: 3 }, { q: "nurse", n: 2, zero: 0 }, { q: "zzzqqxnonsensequery", n: 1, zero: 1 }]);
  });

  it("people are the site, MCP and API; a search is its first page", async () => {
    const b = await board(db);
    // first pages by people: nurse ×2 web, nurse ×1 mcp, accountant api, welder web.
    expect(b.total).toBe(5);
    expect(b.zero).toBe(1);
    expect(b.requests).toBe(6); // + the web Load more
    const nurse = b.top_terms.find((t) => t.q === "nurse")!;
    expect(nurse).toMatchObject({ n: 3, site: 2, mcp: 1, api: 0, other: 0, zero: 0, supply: 390 });
    expect(b.zero_terms).toEqual([{ q: "welder", location: "boise", n: 1, site: 1, mcp: 0, api: 0, last_at: expect.any(String), did_you_mean: "welding" }]);
    expect(b.agent_terms.map((t) => t.caller).sort()).toEqual(["api", "mcp"]); // never "site"/"web", never maintenance
    expect(b.places).toEqual([{ location: "boston", n: 1 }, { location: "boise", n: 1 }].sort((x, y) => x.location.localeCompare(y.location)));
    expect(b.trend.reduce((s, d) => s + d.n, 0)).toBe(b.total);
  });

  it("the per-caller split adds up: every call is in one class, and the counted callers sum to the total", async () => {
    const b = await board(db);
    expect(b.all_calls).toBe(EVENTS.length - 1); // one is outside the range
    expect(b.by_class.reduce((s, r) => s + r.calls, 0)).toBe(b.all_calls);
    expect(b.callers.reduce((s, r) => s + r.n, 0)).toBe(b.total);
    expect(b.by_class.filter((r) => r.counted).reduce((s, r) => s + r.calls, 0) + b.not_counted).toBe(b.all_calls);
    const by = Object.fromEntries(b.by_class.map((r) => [r.class, r]));
    expect(by.own_checks).toMatchObject({ counted: false, calls: 6, searches: 5, zero: 4 });
    expect(by.digest).toMatchObject({ counted: false, calls: 1 });
    expect(by.unlabelled).toMatchObject({ counted: false, calls: 1, zero: 1 });
    expect(by.site).toMatchObject({ counted: true, calls: 4, searches: 3 });
    expect(b.not_counted).toBe(8);
    expect(Object.fromEntries(b.callers.map((r) => [r.caller, r.n]))).toEqual({ site: 3, mcp: 1, api: 1 });
  });

  it("search_callers=all counts every caller, our own checks included", async () => {
    const b = await board(db, { search_callers: "all" });
    expect(b.scope).toBe("all");
    expect(b.top_terms.find((t) => t.q === "desinger")).toMatchObject({ n: 3, zero: 3, other: 3 });
    expect(b.not_counted).toBe(0);
    expect(b.own_checks).toBe(6);
  });
});

describe("the other readers of the board's search log", () => {
  it("demand against supply counts people only", async () => {
    const ins = await one<{ demand: Array<{ q: string; searches: number }> }>(db, "SELECT public.analytics_insights($1, $2, '{}'::jsonb) AS x", [FROM, TO]);
    expect(ins.demand.map((d) => d.q)).toEqual(["nurse"]); // 3 people's first pages; desinger (3, ours) is gone
    expect(ins.demand[0].searches).toBe(3);
  });

  it("the miss log is matched to its search event: ours and unlabelled calls are left out, an unmatched one is kept and labelled", async () => {
    const ex = await one<{ board_misses: Array<{ q: string; n: number; people: number; unmatched: number }>; board_misses_split: Record<string, number> }>(
      db, "SELECT public.analytics_existing($1, $2) AS x", [FROM, TO]);
    expect(ex.board_misses_split).toEqual({ people: 1, unmatched: 1, own_checks: 1, other: 1 });
    expect(ex.board_misses.map((m) => [m.q, m.n, m.people, m.unmatched])).toEqual([["welder", 1, 1, 0], ["zookeeper", 1, 0, 1]]);
  });

  it("the board's daily rollup holds people's rows only", async () => {
    const ex = await one<{ board_rollup: Array<{ searches: number; zero_results: number }> }>(db, "SELECT public.analytics_existing($1, $2) AS x", [FROM, TO]);
    expect(ex.board_rollup).toHaveLength(1);
    expect(ex.board_rollup[0]).toMatchObject({ searches: 2, zero_results: 0 });
  });

  it("the site's zero-result terms carry the board's suggestion", async () => {
    const z = await one<{ terms: Array<{ q: string; did_you_mean: string | null }> }>(db, "SELECT public.analytics_zero_searches($1, $2, '{}'::jsonb) AS x", [FROM, TO]);
    expect(z.terms).toEqual([expect.objectContaining({ q: "welder", did_you_mean: "welding" })]);
  });

  it("no client role can call the new helpers", async () => {
    const r = await rows<{ f: string; anon: boolean; auth: boolean }>(db, `SELECT p.oid::regprocedure::text AS f, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon,
      has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth FROM pg_proc p WHERE p.proname IN ('analytics_search_class', 'analytics_search_counted')`);
    expect(r).toHaveLength(2);
    for (const x of r) expect([x.f, x.anon, x.auth]).toEqual([x.f, false, false]);
  });
});
