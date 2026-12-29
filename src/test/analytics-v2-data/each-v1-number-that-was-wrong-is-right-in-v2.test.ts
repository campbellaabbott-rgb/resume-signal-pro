/**
 * EACH V1 NUMBER THAT WAS WRONG, SHOWN WRONG ON v1 AND RIGHT ON v2.
 *
 * One small case per finding in docs/analytics-v2-data-audit.md (A-01 …):
 * the same rows go into a database with v1 alone and one with v1 then v2;
 * v1's answer is asserted to be the wrong one (so the case has teeth) and
 * v2's to be the one the oracle (oracle.ts) gives.
 */
import { describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { freshDb, ingest, one, rows, v1Db } from "./db";
import * as O from "./oracle";

const id = (k: number, n: number) => `${k.toString(16).padStart(8, "0")}-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const V = id(1, 1), V2 = id(1, 2), U = id(9, 1), S = id(4, 1), S2 = id(4, 2);
let n = 0;
const ev = (at: string, name: string, extra: Partial<O.Row> = {}): O.Row => ({
  event_id: id(2, ++n), at, name, route: "/jobs", element: null, target_kind: null, target_id: null, search_id: null, position: null, props: {},
  visitor_id: V, user_id: null, session_id: S, seq: n, source_class: "direct", referrer: null, utm_source: null, utm_medium: null, utm_campaign: null,
  country: "US", language: null, timezone: null, device: "desktop", browser: "Chrome", os: null, screen: null, is_bot: false, bot_reason: null, consent: "automatic", ...extra,
});

async function both(batches: O.Row[][]): Promise<[PGlite, PGlite]> {
  const a = await v1Db(), b = await freshDb();
  for (const x of batches) { await ingest(a, x); await ingest(b, x); }
  return [a, b];
}
const series = (db: PGlite, d1: string, d2: string, f: O.Filter = {}) =>
  rows<{ day: Date; events: number; visitors: number; searches: number }>(db, "SELECT * FROM public.analytics_daily_series($1::date, $2::date, $3::jsonb)", [d1, d2, JSON.stringify(f)])
    .then((rs) => rs.map((r) => ({ day: new Date(r.day).toISOString().slice(0, 10), events: r.events, visitors: r.visitors, searches: r.searches })));

describe("the trend (analytics_daily, analytics_daily_series)", () => {
  it("A-01: a day is the owner's day, as in the overview, not a UTC day", { timeout: 60_000 }, async () => {
    // 21:30 in New York on 2 March is 02:30 UTC on 3 March.
    const [a, b] = await both([[ev("2026-03-03T02:30:00.000Z", "page_view")]]);
    for (const db of [a, b]) await db.query("SELECT public.analytics_rollup($1::date)", ["2026-03-02"]), await db.query("SELECT public.analytics_rollup($1::date)", ["2026-03-03"]);
    expect((await series(a, "2026-03-02", "2026-03-02")).length, "v1 puts it on 3 March").toBe(0);
    expect(await series(b, "2026-03-02", "2026-03-02")).toEqual([{ day: "2026-03-02", events: 1, visitors: 1, searches: 0 }]);
    await a.close(); await b.close();
  });

  it("A-02: one browser in two segments on one day is one visitor", { timeout: 60_000 }, async () => {
    const rs = [ev("2026-03-04T15:00:00.000Z", "page_view"), ev("2026-03-04T16:00:00.000Z", "page_view", { source_class: "email", session_id: S2 })];
    const [a, b] = await both([[rs[0]], [rs[1]]]);
    for (const db of [a, b]) await db.query("SELECT public.analytics_rollup($1::date)", ["2026-03-04"]);
    expect((await series(a, "2026-03-04", "2026-03-04"))[0].visitors, "v1 sums the segments").toBe(2);
    expect((await series(b, "2026-03-04", "2026-03-04"))[0].visitors).toBe(1);
    await a.close(); await b.close();
  });

  it("A-03: a board load with nothing chosen is not a search in the trend either", { timeout: 60_000 }, async () => {
    const rs = [ev("2026-03-04T15:00:00.000Z", "board_search", { props: { kind: "browse" } }), ev("2026-03-04T15:01:00.000Z", "board_search", { props: { kind: "search", q: "nurse" } })];
    const [a, b] = await both([rs]);
    for (const db of [a, b]) await db.query("SELECT public.analytics_rollup($1::date)", ["2026-03-04"]);
    expect((await series(a, "2026-03-04", "2026-03-04"))[0].searches, "v1 counts the browse").toBe(2);
    expect((await series(b, "2026-03-04", "2026-03-04"))[0].searches).toBe(O.overview(rs, "2026-03-04T05:00:00.000Z", "2026-03-05T05:00:00.000Z", {}).searches);
    expect((await series(b, "2026-03-04", "2026-03-04", { all_searches: true }))[0].searches).toBe(2);
    await a.close(); await b.close();
  });

  it("A-04: a row that lands on a day already rolled up is counted at once, and the next hourly job rebuilds that day", { timeout: 60_000 }, async () => {
    const [a, b] = await both([[ev("2026-03-04T15:00:00.000Z", "page_view")]]);
    for (const db of [a, b]) await db.query("SELECT public.analytics_rollup($1::date)", ["2026-03-04"]);
    const late = [ev("2026-03-04T15:30:00.000Z", "page_view")];
    await ingest(a, late); await ingest(b, late);
    for (const db of [a, b]) await db.query("SELECT public.analytics_rollup_recent()");
    expect((await series(a, "2026-03-04", "2026-03-04"))[0].events, "v1 never rebuilds an older day").toBe(1);
    expect((await series(b, "2026-03-04", "2026-03-04"))[0].events).toBe(2);
    const c = await one<{ raw: number; rollup: number; clean: boolean }>(b, "SELECT public.analytics_rollup_check('2026-03-04'::date) AS x");
    expect([c.rollup, c.clean]).toEqual([c.raw, true]);
    await a.close(); await b.close();
  });
});

describe("the writer", () => {
  it("A-05: after an Accept the stored browser is first seen when its tab was, so it counts as returning", { timeout: 60_000 }, async () => {
    const tab = id(5, 1), stored = id(1, 9);
    const t1 = ev("2026-03-04T15:00:00.000Z", "page_view", { visitor_id: tab, consent: "cookieless", country: "DE" });
    const t2 = ev("2026-03-04T15:10:00.000Z", "consent_granted", { visitor_id: stored, consent: "granted", country: "DE", props: { from_visitor: tab } });
    const t3 = ev("2026-03-04T15:20:00.000Z", "page_view", { visitor_id: stored, consent: "granted", country: "DE" });
    const [a, b] = await both([[t1], [t2], [t3]]);
    const firstSeen = (db: PGlite) => one<string>(db, "SELECT first_seen AS x FROM public.analytics_visitors WHERE visitor_id = $1", [stored]).then((x) => new Date(x).toISOString());
    expect(await firstSeen(a), "v1 keeps the Accept's time").toBe(t2.at);
    expect(await firstSeen(b)).toBe(t1.at);
    const ov = (db: PGlite) => one<{ returning_visitors: number }>(db, "SELECT public.analytics_overview('2026-03-04T15:05:00Z', '2026-03-05T00:00:00Z', '{}'::jsonb) AS x");
    expect((await ov(a)).returning_visitors).toBe(0);
    expect((await ov(b)).returning_visitors).toBe(O.overview(O.ingestModel([[t1], [t2], [t3]]), "2026-03-04T15:05:00.000Z", "2026-03-05T00:00:00.000Z", {}).returning_visitors);
    expect((await ov(b)).returning_visitors).toBe(1);
    await a.close(); await b.close();
  });
});

describe("the readers fixed in place", () => {
  it("A-06/A-10: a page view with no route mid-visit is a move, not a second exit", { timeout: 60_000 }, async () => {
    const rs = [ev("2026-03-04T15:00:00.000Z", "page_view", { route: "/a" }), ev("2026-03-04T15:01:00.000Z", "page_view", { route: null }), ev("2026-03-04T15:02:00.000Z", "page_view", { route: "/b" })];
    const [a, b] = await both([rs]);
    const p = (db: PGlite) => one<{ exits: Array<{ n: number }> }>(db, "SELECT public.analytics_paths('2026-03-04T00:00Z', '2026-03-05T00:00Z', '{}'::jsonb) AS x");
    expect((await p(a)).exits.reduce((s, x) => s + x.n, 0), "v1: two exits from one visit").toBe(2);
    expect((await p(b)).exits).toEqual([{ route: "/b", n: 1 }]);
    await a.close(); await b.close();
  });

  it("A-07: the board's search trend is in the owner's days", { timeout: 60_000 }, async () => {
    const [a, b] = await both([]);
    for (const db of [a, b]) await db.query("INSERT INTO public.job_board_search_events (q, location, results, at, caller) VALUES ('nurse', '', 3, '2026-03-03T02:30:00Z', 'web')");
    const t = (db: PGlite) => one<{ board: { trend: Array<{ day: string }> } }>(db, "SELECT public.analytics_searches('2026-03-02T05:00Z', '2026-03-04T05:00Z', '{}'::jsonb) AS x");
    expect((await t(a)).board.trend[0].day).toBe("2026-03-03");
    expect((await t(b)).board.trend[0].day).toBe("2026-03-02");
    await a.close(); await b.close();
  });

  it("A-08: a range that ends at midnight does not read the day after it from a daily table", { timeout: 60_000 }, async () => {
    const [a, b] = await both([]);
    for (const db of [a, b]) await db.query("INSERT INTO public.mcp_calls_daily VALUES ('2026-03-10', 'claude.ai', 'mcp', 'search_jobs', 'ok', 5), ('2026-03-09', 'claude.ai', 'mcp', 'search_jobs', 'ok', 2)");
    const m = (db: PGlite) => one<{ mcp: Array<{ calls: number }> }>(db, "SELECT public.analytics_agents('2026-03-09T00:00Z', '2026-03-10T00:00Z') AS x");
    expect((await m(a)).mcp[0].calls).toBe(7);
    expect((await m(b)).mcp[0].calls).toBe(2);
    await a.close(); await b.close();
  });

  it("A-09: search to apply by source counts a person under the source they arrived by, not the alphabetically last one", { timeout: 60_000 }, async () => {
    const rs = [ev("2026-03-04T15:00:00.000Z", "board_search", { source_class: "direct", props: { kind: "search", q: "x" } }), ev("2026-03-05T15:00:00.000Z", "apply_click", { source_class: "social", session_id: S2 })];
    const [a, b] = await both([rs]);
    const k = (db: PGlite) => one<{ conversion: { by_source: Array<{ key: string }> } }>(db, "SELECT public.analytics_insights('2026-03-04T00:00Z', '2026-03-06T00:00Z', '{}'::jsonb) AS x");
    expect((await k(a)).conversion.by_source.map((x) => x.key)).toEqual(["social"]);
    expect((await k(b)).conversion.by_source.map((x) => x.key)).toEqual(["direct"]);
    await a.close(); await b.close();
  });

  it("A-11: paging raw events never skips rows that share the last row's time", { timeout: 60_000 }, async () => {
    const at = "2026-03-04T15:00:00.000Z";
    const rs = [ev(at, "page_view"), ev(at, "click"), ev(at, "page_leave")];
    const [a, b] = await both([rs]);
    const p1 = await one<Array<{ at: string }>>(a, "SELECT public.analytics_raw('2026-03-04T00:00Z', '2026-03-05T00:00Z', '{}'::jsonb, NULL, NULL, 1) AS x");
    const p2 = await one<unknown[]>(a, "SELECT public.analytics_raw('2026-03-04T00:00Z', '2026-03-05T00:00Z', '{}'::jsonb, NULL, $1, 1) AS x", [p1[0].at]);
    expect(p2, "v1's strict cursor skips the other two").toEqual([]);
    const seen: string[] = [];
    let next: { before_at: string; before_id: string } | null = null;
    for (let i = 0; i < 5; i++) {
      const page: { events: Array<{ event_id: string }>; next: typeof next } = await one(b, "SELECT public.analytics_raw_page('2026-03-04T00:00Z', '2026-03-05T00:00Z', '{}'::jsonb, NULL, $1, $2, 1) AS x", [next?.before_at ?? null, next?.before_id ?? null]);
      if (!page.events.length) break;
      seen.push(...page.events.map((e) => e.event_id));
      next = page.next;
    }
    expect(seen.sort()).toEqual(rs.map((e) => e.event_id).sort());
    await a.close(); await b.close();
  });

  it("A-12: sign-ups by day are the owner's days", { timeout: 60_000 }, async () => {
    const [a, b] = await both([]);
    for (const db of [a, b]) await db.query("INSERT INTO auth.users (id, email, created_at) VALUES ($1, 'x@example.org', '2026-03-03T02:30:00Z')", [U]);
    const d = (db: PGlite) => one<{ sign_ups: { daily: Array<{ day: string }> } }>(db, "SELECT public.analytics_existing('2026-03-02T05:00Z', '2026-03-04T05:00Z') AS x");
    expect((await d(a)).sign_ups.daily[0].day).toBe("2026-03-03");
    expect((await d(b)).sign_ups.daily[0].day).toBe("2026-03-02");
    await a.close(); await b.close();
  });

  it("v2 keeps a second browser of the same member as one actor, and leaves V2 alone", { timeout: 60_000 }, async () => {
    const rs = [ev("2026-03-04T15:00:00.000Z", "page_view", { user_id: U }), ev("2026-03-04T15:00:00.000Z", "page_view", { visitor_id: V2, user_id: U, session_id: S2 })];
    const [a, b] = await both([[rs[0]], [rs[1]]]);
    const o = await one<{ actors: number; visitors: number }>(b, "SELECT public.analytics_overview('2026-03-04T00:00Z', '2026-03-05T00:00Z', '{}'::jsonb) AS x");
    expect([o.actors, o.visitors]).toEqual([1, 2]);
    await a.close(); await b.close();
  });
});
