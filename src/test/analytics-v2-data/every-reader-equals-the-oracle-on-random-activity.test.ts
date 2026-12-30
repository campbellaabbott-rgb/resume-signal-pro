/**
 * EVERY READER EQUALS THE ORACLE, ON SEEDED RANDOM ACTIVITY.
 *
 * For each seed: random browsers, members, robots, cookieless tabs, sessions
 * around midnight in three zones across the US clock change, resends and a
 * shuffled arrival order (generate.ts). The first part arrives while only v1
 * is applied (as production holds it) and v1's hourly rollup runs; then v2
 * is applied twice; then the rest arrives. After each phase — rows on days
 * the rollup has not caught up with, then every day rolled up, then late rows
 * and back-fills landing on rolled-up days — every reader, over ranges that
 * start at midnight and ranges that do not, under every filter, must equal
 * oracle.ts exactly, and the rollup must equal a recount of the raw rows.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { applyV2, ingest, one, rows, v1Db } from "./db";
import { generate } from "./generate";
import * as O from "./oracle";
import { canon, pick } from "./compare";
import { addDays, dayIn, midnightIn } from "@/pages/admin/analytics/range";

// CI runs one seed over a sample of ranges and filters (well under a minute);
// ANALYTICS_DEEP=1 runs three seeds over every range and filter (~6 minutes).
const DEEP = process.env.ANALYTICS_DEEP === "1";
const SEEDS = DEEP ? [11, 2026, 90210] : [2026];
const FILTERS: O.Filter[] = [
  {}, { humans_only: false }, { country: "de" }, { device: "mobile" }, { source: "email" },
  { signed_in: "yes", tz: "Europe/Berlin" }, { signed_in: "no", all_searches: true }, { tz: "UTC", humans_only: false },
];
const NY = "America/New_York";
const RANGES: Array<[string, string]> = [
  [new Date(midnightIn(NY, "2026-03-01")).toISOString(), new Date(midnightIn(NY, "2026-03-17")).toISOString()],
  [new Date(midnightIn(NY, "2026-03-07")).toISOString(), new Date(midnightIn(NY, "2026-03-09")).toISOString()], // over the clock change
  ["2026-03-03T13:17:00.000Z", "2026-03-11T04:59:59.000Z"],
];

async function stored(db: PGlite): Promise<O.Row[]> {
  const rs = await rows<O.Row>(db, "SELECT to_jsonb(e) AS j FROM public.analytics_events e").then((xs) => xs.map((x) => (x as unknown as { j: O.Row }).j));
  return rs.map((r) => ({ ...r, at: new Date(Date.parse(r.at)).toISOString() }));
}
const eq = (got: unknown, want: unknown, label: string) => expect(canon(pick(got, want)), label).toEqual(canon(want));
const f$ = (f: O.Filter) => JSON.stringify(f);

/** Every reader against the oracle, for every range and filter. */
async function checkAll(db: PGlite, model: O.Row[], phase: string, combos: Array<[number, number]>) {
  for (const [ri, fi] of DEEP ? RANGES.flatMap((_, r) => FILTERS.map((_, k) => [r, k] as [number, number])) : combos) {
    const [from, to] = RANGES[ri];
    const f = FILTERS[fi];
    {
      const L = `${phase} ${from.slice(5, 16)}→${to.slice(5, 16)} ${f$(f)}`;
      const P = [from, to, f$(f)];
      eq(await one(db, "SELECT public.analytics_overview($1, $2, $3::jsonb) AS x", P), O.overview(model, from, to, f), `overview ${L}`);
      for (const [dim, name] of [["route", "page_view"], ["element", "click"], ["source_class", null], ["landing", null], ["country", null], ["device", null], ["target_id", null], ["name", null], ["referrer", null], ["utm_campaign", null]] as const) {
        eq(await rows(db, "SELECT * FROM public.analytics_top($1, $2, $3, $4::jsonb, $5, 500)", [dim, ...P, name]), O.top(model, dim, from, to, f, name), `top ${dim} ${L}`);
      }
      for (const steps of [["page_view", "board_search", "result_click", "check_fit_scored", "apply_click"], ["board_search", "board_search"], ["click|button:Save", "apply_click"]]) {
        eq(await rows(db, "SELECT * FROM public.analytics_funnel($1::text[], $2, $3, $4::jsonb)", [steps, ...P]), O.funnel(model, steps, from, to, f), `funnel ${steps} ${L}`);
      }
      eq(await rows(db, "SELECT * FROM public.analytics_retention($1, $2, $3::jsonb, 4)", P), O.retention(model, from, to, f, 4), `retention ${L}`);
      eq(await one(db, "SELECT public.analytics_paths($1, $2, $3::jsonb, 500) AS x", P), O.paths(model, from, to, f), `paths ${L}`);
      eq((await one<{ site: unknown }>(db, "SELECT public.analytics_searches($1, $2, $3::jsonb, 500) AS x", P)).site, O.siteSearches(model, from, to, f), `searches ${L}`);
      eq(await rows(db, "SELECT * FROM public.analytics_frustration($1, $2, $3::jsonb, 500)", P), O.frustration(model, from, to, f), `frustration ${L}`);
      eq(await one(db, "SELECT public.analytics_health($1, $2, $3::jsonb, 500) AS x", P), O.health(model, from, to, f), `health ${L}`);
      eq(await rows(db, "SELECT * FROM public.analytics_actors($1, $2, $3::jsonb, 1000)", P), O.actors(model, from, to, f), `actors ${L}`);
      eq(await one(db, "SELECT public.analytics_insights($1, $2, $3::jsonb) AS x", P), O.insights(model, from, to, f), `insights ${L}`);
      eq(await one(db, "SELECT public.analytics_series($1, $2, $3::jsonb) AS x", P), O.series(model, from, to, f), `series ${L}`);
      eq(await one(db, "SELECT public.analytics_cohorts($1, $2, $3::jsonb, 3) AS x", P), O.cohorts(model, from, to, f, 3), `cohorts ${L}`);
      eq(await one(db, "SELECT public.analytics_zero_searches($1, $2, $3::jsonb, 500) AS x", P), O.zeroSearches(model, from, to, f), `zero_searches ${L}`);
      eq(await one(db, "SELECT public.analytics_pages($1, $2, $3::jsonb, 500) AS x", P), O.pages(model, from, to, f), `pages ${L}`);
      eq(await one(db, "SELECT public.analytics_session_lengths($1, $2, $3::jsonb) AS x", P), O.sessionLengths(model, from, to, f), `session_lengths ${L}`);
      for (const dim of ["source_class", "country", "device", "landing", "utm_campaign"] as const) {
        eq(await one(db, "SELECT public.analytics_conversion($1, $2, $3::jsonb, $4, 500) AS x", [...P, dim]), O.conversion(model, from, to, f, dim), `conversion ${dim} ${L}`);
      }
      eq(await one(db, "SELECT public.analytics_journeys($1, $2, $3::jsonb, 'sign_up', 200) AS x", P), O.journeys(model, from, to, f), `journeys ${L}`);
      eq(await one(db, "SELECT public.analytics_sessions($1, $2, $3::jsonb, 1000) AS x", P), O.sessions(model, from, to, f), `sessions ${L}`);
      // The keyset pager reads every row exactly once, however many share a time (A-11).
      const paged: string[] = [];
      let cursor: { before_at: string; before_id: string } | null = null;
      for (let guard = 0; guard < 500; guard++) {
        const page: { events: Array<{ event_id: string }>; next: { before_at: string; before_id: string } | null } = await one(db,
          "SELECT public.analytics_raw_page($1, $2, $3::jsonb, NULL, $4, $5, 7) AS x", [...P, cursor?.before_at ?? null, cursor?.before_id ?? null]);
        paged.push(...page.events.map((e) => e.event_id));
        if (page.events.length < 7 || !page.next) break;
        cursor = page.next;
      }
      expect(paged.sort(), `raw_page ${L}`).toEqual(O.raw(model, from, to, f, null).map((e) => e.event_id).sort());
      const raw = await one<Array<{ event_id: string }>>(db, "SELECT public.analytics_raw($1, $2, $3::jsonb, NULL, NULL, 1000) AS x", P);
      expect(raw.map((e) => e.event_id).sort(), `raw ${L}`).toEqual(O.raw(model, from, to, f, null).map((e) => e.event_id).sort());
      // The trend, for the owner's days the range touches.
      const tz = O.tzOf(f);
      const d1 = dayIn(tz, Date.parse(from)), d2 = dayIn(tz, Date.parse(to) - 1);
      eq(await rows(db, "SELECT * FROM public.analytics_daily_series($1::date, $2::date, $3::jsonb)", [d1, d2, f$(f)]), O.dailySeries(model, d1, d2, f), `daily_series ${L}`);
    }
  }
}

async function checkRollup(db: PGlite, model: O.Row[], phase: string) {
  const days = [...new Set(model.map((e) => dayIn(NY, O.T(e))))];
  for (const day of days) {
    const c = await one<{ raw: number; rollup: number; rollup_star: number; rollup_actors: number; clean: boolean }>(db, "SELECT public.analytics_rollup_check($1::date) AS x", [day]);
    expect(c.raw, `${phase} raw ${day}`).toBe(O.rawOfOwnerDay(model, day));
    if (c.clean) {
      expect([c.rollup, c.rollup_star, c.rollup_actors], `${phase} rollup ${day}`).toEqual([c.raw, c.raw, c.raw]);
    }
  }
  return days;
}

for (const seed of SEEDS) {
  describe(`seed ${seed}`, () => {
    const gen = generate(seed);
    const n = gen.batches.length;
    const early = gen.batches.slice(0, Math.floor(n * 0.5));
    const middle = gen.batches.slice(Math.floor(n * 0.5), Math.floor(n * 0.85));
    const late = gen.batches.slice(Math.floor(n * 0.85));
    let db: PGlite;

    beforeAll(async () => {
      db = await v1Db();
      for (const b of early) await ingest(db, b);
      // v1's hourly job, for the UTC days it would have rolled up.
      for (const d of ["2026-03-02", "2026-03-05", "2026-03-08"]) await db.query("SELECT public.analytics_rollup($1::date)", [d]);
      await applyV2(db);
      for (const b of middle) await ingest(db, b);
    }, 120_000);
    afterAll(async () => { await db?.close(); });

    it("the activity reaches every branch of the stitch: a sign_out, an unclaimed row, two members in one visit", () => {
      const all = gen.batches.flat();
      expect(all.some((e) => e.name === "sign_out"), "a sign_out").toBe(true);
      expect(all.some((e) => e.props?.unclaimed === true), "an unclaimed row").toBe(true);
      const members = new Map<string, Set<string>>();
      for (const e of all) if (e.user_id && e.session_id) (members.get(e.session_id) ?? members.set(e.session_id, new Set()).get(e.session_id)!).add(e.user_id);
      expect([...members.values()].some((m) => m.size > 1), "two members in one visit").toBe(true);
      // And a batch never mixes members (the page's rule since round 5).
      for (const b of gen.batches) expect(new Set(b.map((e) => e.user_id)).size).toBe(1);
    });

    it("the table holds exactly what the writer's model says, once each", { timeout: 60_000 }, async () => {
      // The early batches went through v1's writer (cross-visit stitch); the rest through v2's.
      const model = O.ingestModel([...early, ...middle], early.length);
      const got = await stored(db);
      const by = (xs: O.Row[]) => xs.map((e) => [e.event_id, e.visitor_id, e.user_id, e.at] as const).sort((a, b) => (a[0] < b[0] ? -1 : 1));
      expect(by(got)).toEqual(by(model));
      // Every browser's first seen is its earliest row (v1 kept a later one after an Accept: A-05).
      const vis = await rows<{ visitor_id: string; first_seen: Date }>(db, "SELECT visitor_id, first_seen FROM public.analytics_visitors");
      for (const v of vis) {
        const mine = model.filter((e) => e.visitor_id === v.visitor_id);
        if (mine.length) expect(new Date(v.first_seen).getTime(), v.visitor_id).toBe(Math.min(...mine.map(O.T)));
      }
    });

    it("before the rollup catches up: every reader equals the oracle", { timeout: 600_000 }, async () => {
      const model = await stored(db);
      expect(O.ingestModel([...early, ...middle]).length).toBe(model.length);
      await checkAll(db, model, "unrolled", [[0, 0], [1, 5], [2, 3], [0, 6]]);
      await checkRollup(db, model, "unrolled");
    });

    it("every day rolled up: the rollup equals the raw rows and every reader still equals the oracle", { timeout: 600_000 }, async () => {
      await db.query("SELECT public.analytics_rollup_recent()");
      const model = await stored(db);
      const days = await checkRollup(db, model, "rolled");
      for (const day of days) expect((await one<{ clean: boolean }>(db, "SELECT public.analytics_rollup_check($1::date) AS x", [day])).clean, day).toBe(true);
      await checkAll(db, model, "rolled", [[0, 1], [2, 2], [1, 7]]);
    });

    it("late rows, resends and back-fills on rolled-up days: still exact before and after the next rollup", { timeout: 600_000 }, async () => {
      for (const b of late) await ingest(db, b);
      // A member signs in on a browser whose rows are on old, rolled-up days: the back-fill reaches them.
      // Round 5 (review LOW-4): the row is picked so the stitch must move it, whatever the seed: a person's
      // row in a visit that has no member row, no sign_out and no unclaimed row at all.
      const all = await stored(db);
      const plain = (e: O.Row) => !e.user_id && e.name !== "sign_out" && e.props?.unclaimed !== true;
      const old = all.find((e) => e.visitor_id && e.session_id && !e.is_bot
        && all.every((o) => o.session_id !== e.session_id || o.visitor_id !== e.visitor_id || plain(o)));
      expect(old, "a signed-out visit to back-fill").toBeTruthy();
      if (old) {
        await ingest(db, [{ ...old, event_id: "ffffffff-0000-4000-8000-000000000001", name: "sign_in", at: "2026-03-16T15:00:00.000Z", user_id: "eeeeeeee-0000-4000-8000-000000000001" }]);
      }
      let model = await stored(db);
      expect(O.ingestModel([...early, ...middle, ...late, ...(old ? [[{ ...old, event_id: "ffffffff-0000-4000-8000-000000000001", name: "sign_in", at: "2026-03-16T15:00:00.000Z", user_id: "eeeeeeee-0000-4000-8000-000000000001" }]] : [])]).length).toBe(model.length);
      if (old) {
        const dirty = await one<boolean>(db, "SELECT NOT public.analytics_rollup_check($1::date)->>'clean' = 'true' AS x", [dayIn(NY, O.T(old))]);
        expect(dirty, "a back-filled day is marked stale").toBe(true);
      }
      await checkAll(db, model, "late", [[0, 0], [2, 4]]);
      await db.query("SELECT public.analytics_rollup_recent()");
      model = await stored(db);
      await checkRollup(db, model, "late+rolled");
      for (const f of FILTERS) {
        const tz = O.tzOf(f);
        const [from, to] = RANGES[0];
        const d1 = dayIn(tz, Date.parse(from)), d2 = addDays(dayIn(tz, Date.parse(to) - 1), 0);
        eq(await rows(db, "SELECT * FROM public.analytics_daily_series($1::date, $2::date, $3::jsonb)", [d1, d2, f$(f)]), O.dailySeries(model, d1, d2, f), `daily_series late+rolled ${f$(f)}`);
        eq(await one(db, "SELECT public.analytics_series($1, $2, $3::jsonb) AS x", [from, to, f$(f)]), O.series(model, from, to, f), `series late+rolled ${f$(f)}`);
      }
    });
  });
}
