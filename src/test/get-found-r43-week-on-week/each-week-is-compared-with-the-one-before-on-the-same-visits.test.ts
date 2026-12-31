/**
 * GET FOUND ROUND 43: EACH WEEK IS COMPARED WITH THE ONE BEFORE, ON THE SAME
 * VISITS.
 *
 * analytics_get_found_week, analytics_week_change and the catalogue-checked
 * analytics_landing_path (20261231060000) on a fresh Supabase-shaped database
 * (SUPABASE_DEFAULTS: every new function granted to anon and authenticated
 * unless the migration revokes it), after the analytics migrations, round 41
 * and round 42, round 43 applied twice. p_to is 2026-12-15T00:00Z, so
 *   this week    [12-08, 12-15)
 *   week before  [12-01, 12-08)
 *   lookback     [11-10, 12-08)  (the 28 days before this week)
 *
 * The fixture, worked out by hand:
 *   lookback only  11-20 google.com (organic, /jobs); 11-25 a BOT from
 *                  botsite.example (a host seen, even by a bot, is not new);
 *                  11-26 "https://bob@sneaky.example/" (seen as sneaky.example)
 *   week before    25 google.com on /jobs/field/healthcare, 2 alert sign-ups;
 *                  3 chatgpt.com (ai) on /; one google.com visit on /jobs begun
 *                  12-07T23:00 whose reload (12-08T01:00) and apply click
 *                  (12-08T01:05) fall in this week: it is the week before's
 *                  visit only, and its apply click is this week's "not in a
 *                  visit" event, never this week's apply click
 *                  -> 29 visits: search 26, ai 3; field 25, home 3, board 1
 *   this week      30 google.com on /jobs/field/healthcare, 3 sign-ups;
 *                  6 chatgpt.com on /; 2 from newblog.example (a path, a query)
 *                  on /jobs/field/jane-doe (typed: :other); 1 from
 *                  " https://jane.doe@sneaky.example/" (leading space, a user
 *                  part: read as sneaky.example, seen before, never jane.doe); 1 from botsite.example (human now, seen before by a
 *                  bot); 1 direct at exactly 12-08T00:00 on /jobs/in/buffalo-ny
 *                  (the boundary is this week's); a BOT from botonly.example
 *                  -> 41 visits: search 30, ai 6, other_site 4, direct 1;
 *                     field 33 (30 + jane-doe 2 + sneaky 1), home 7 (6 +
 *                     botsite), city 1
 *   changes        visits 29 -> 41 (+12, +41.4%); search 26 -> 30 (+4,
 *                  +15.4%); ai 3 -> 6 (+3, no percent: base 3); field 25 -> 33
 *                  (+8, +32.0%); home 3 -> 7 (+4, none); sign-ups 2 -> 3 (+1, none)
 *   new hosts      newblog.example (other_site, 2 visits) only; with bots
 *                  included, botonly.example too
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { freshDb, one, plain, sqlOf } from "../analytics-v2-data/db";
import { BOARD_CATEGORY_SLUGS } from "@/lib/job-board-categories";
import { CITY_PAGE_SLUGS } from "@/data/city-pages";
import { TOWN_PAGE_ROUTE, TOWN_PAGE_SLUGS } from "@/data/town-pages";
import { FIELD_CITY_FIELDS, FIELD_CITY_METROS } from "@/data/field-city-landers";

const R41 = "20261231040000_where_visitors_come_from_and_what_they_do.sql";
const R42 = "20261231050000_each_landing_family_lists_its_top_landing_paths.sql";
const R43 = "20261231060000_the_weekly_report_compares_each_week_with_the_one_before.sql";
const TO = "2026-12-15T00:00:00Z";
const day = (iso: string) => new Date(iso).toISOString();
let n = 0;
const uid = () => `00000000-0000-4000-8000-${(++n).toString(16).padStart(12, "0")}`;
let sn = 0;
const sid = () => `00000000-0000-4000-9000-${(++sn).toString(16).padStart(12, "0")}`;
let vn = 0;
const vid = () => `00000000-0000-4000-a000-${(++vn).toString(16).padStart(12, "0")}`;

interface Ev { at: string; name: string; s: string; v: string; route: string; cls: string; ref: string | null; bot?: boolean }
const EVENTS: Ev[] = [];
/** One visit at `at`: its session_start, then its steps a minute apart. */
function visit(at: string, route: string, cls: string, ref: string | null, steps: string[] = [], bot = false): string {
  const s = sid();
  const v = vid();
  EVENTS.push({ at: day(at), name: "session_start", s, v, route, cls, ref, bot });
  steps.forEach((name, i) => EVENTS.push({ at: new Date(Date.parse(at) + (i + 1) * 60_000).toISOString(), name, s, v, route, cls, ref, bot }));
  return s;
}
const SENT = "funnel:job_board.alert_sent_lander";
const G = "https://www.google.com/search?q=nurse";
const AI = "https://chatgpt.com/";
const at = (d: string, i: number) => new Date(Date.parse(d) + i * 600_000).toISOString();

// The lookback only.
visit("2026-11-20T10:00:00Z", "/jobs", "organic", G);
visit("2026-11-25T10:00:00Z", "/", "referral", "https://botsite.example/", [], true);
// A user part in the lookback hides nothing: sneaky.example was seen, under its own host.
visit("2026-11-26T10:00:00Z", "/", "referral", "https://bob@sneaky.example/");
// The week before.
for (let i = 0; i < 25; i++) visit(at("2026-12-02T00:00:00Z", i), "/jobs/field/healthcare", "organic", G, i < 2 ? [SENT] : []);
for (let i = 0; i < 3; i++) visit(at("2026-12-03T00:00:00Z", i), "/", "ai", AI);
const straddle = visit("2026-12-07T23:00:00Z", "/jobs", "organic", G);
EVENTS.push({ at: "2026-12-08T01:00:00.000Z", name: "session_start", s: straddle, v: vid(), route: "/jobs", cls: "organic", ref: G });
EVENTS.push({ at: "2026-12-08T01:05:00.000Z", name: "apply_click", s: straddle, v: vid(), route: "/jobs", cls: "organic", ref: G });
// This week.
for (let i = 0; i < 30; i++) visit(at("2026-12-09T00:00:00Z", i), "/jobs/field/healthcare", "organic", G, i < 3 ? [SENT] : []);
for (let i = 0; i < 6; i++) visit(at("2026-12-10T00:00:00Z", i), "/", "ai", AI);
visit("2026-12-11T00:00:00Z", "/jobs/field/jane-doe", "referral", "https://newblog.example/post/jane?ref=x");
visit("2026-12-11T01:00:00Z", "/jobs/field/jane-doe", "referral", "https://www.newblog.example/");
visit("2026-12-11T02:00:00Z", "/jobs/field/healthcare", "referral", " https://jane.doe@sneaky.example/");
visit("2026-12-11T03:00:00Z", "/", "referral", "https://botsite.example/");
visit("2026-12-08T00:00:00Z", "/jobs/in/buffalo-ny", "direct", null);
visit("2026-12-12T00:00:00Z", "/", "referral", "https://botonly.example/", [], true);

let db: PGlite;
const W = (filter: Record<string, unknown> = {}) =>
  one<Record<string, any>>(db, "SELECT public.analytics_get_found_week($1::timestamptz, $2::jsonb) AS x", [TO, JSON.stringify(filter)]);
const GF = (from: string, to: string, filter: Record<string, unknown> = {}) =>
  one<Record<string, any>>(db, "SELECT public.analytics_get_found($1::timestamptz, $2::timestamptz, $3::jsonb, 50) AS x", [from, to, JSON.stringify(filter)]);
const path = (p: string | null) => one<string | null>(db, "SELECT public.analytics_landing_path($1) AS x", [p]);
const fam = (p: string | null) => one<string>(db, "SELECT public.analytics_landing_family($1) AS x", [p]);
const STAGES = ["visits", "people", "searched", "alert_signups", "alert_confirmed", "shared", "applied", "signed_up"] as const;
const rowOf = (r: Record<string, any>, part: string, key: string) => r[part].find((x: any) => x.key === key);

beforeAll(async () => {
  db = await freshDb();
  await db.exec(sqlOf(R41));
  await db.exec(sqlOf(R42));
  await db.exec(sqlOf(R43));
  await db.exec(sqlOf(R43));
  let seq = 0;
  for (const e of EVENTS) {
    await db.query(
      `INSERT INTO public.analytics_events (event_id, at, name, route, props, visitor_id, session_id, seq, source_class, referrer, is_bot)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11)`,
      [uid(), e.at, e.name, e.route, JSON.stringify(e.name === "session_start" ? { touch: { landing: e.route } } : {}), e.v, e.s, ++seq, e.cls, e.ref, e.bot ?? false],
    );
  }
}, 120_000);
afterAll(async () => { await db?.close(); });

describe("who can call it", () => {
  it("only the service role, each with one argument list; the week reader is SECURITY DEFINER", async () => {
    const r = plain((await db.query<{ f: string; anon: boolean; auth: boolean; svc: boolean; def: boolean }>(`
      SELECT p.oid::regprocedure::text AS f, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon,
             has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth, has_function_privilege('service_role', p.oid, 'EXECUTE') AS svc, p.prosecdef AS def
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname IN ('analytics_get_found_week', 'analytics_week_change', 'analytics_landing_family', 'analytics_landing_path', 'analytics_get_found', 'analytics_referrer_host')
       ORDER BY 1`)).rows);
    expect(r.map((x) => x.f)).toEqual([
      "analytics_get_found(timestamp with time zone,timestamp with time zone,jsonb,integer)", "analytics_get_found_week(timestamp with time zone,jsonb)",
      "analytics_landing_family(text)", "analytics_landing_path(text)", "analytics_referrer_host(text)", "analytics_week_change(bigint,bigint)",
    ]);
    for (const x of r) expect([x.f, x.anon, x.auth, x.svc]).toEqual([x.f, false, false, true]);
    expect(r.find((x) => x.f.startsWith("analytics_get_found_week"))!.def).toBe(true);
  });

  it("starts with the lovable reviewed line, replaces only, revokes by name, and splices one migrationOrder entry after round 42", () => {
    const sql = sqlOf(R43);
    expect(sql.split("\n")[0]).toMatch(/^-- lovable-cron-fallback-reviewed: \S/);
    expect(sql).not.toMatch(/cron\.schedule/);
    expect(sql).not.toMatch(/^\s*(DROP|ALTER|CREATE TABLE|CREATE INDEX|INSERT|UPDATE|DELETE)\b/im);
    expect(sql.match(/^CREATE (?!OR REPLACE)/gm)).toBeNull();
    for (const f of ["analytics_landing_family\\(text\\)", "analytics_landing_path\\(text\\)", "analytics_referrer_host\\(text\\)", "analytics_week_change\\(bigint, bigint\\)", "analytics_get_found_week\\(timestamp with time zone, jsonb\\)"]) {
      expect(sql).toMatch(new RegExp(`^REVOKE ALL ON FUNCTION public\\.${f} FROM PUBLIC, anon, authenticated;$`, "m"));
      expect(sql).toMatch(new RegExp(`^GRANT EXECUTE ON FUNCTION public\\.${f} TO service_role;$`, "m"));
    }
    expect(sql).toMatch(/^DO \$check\$/m);
    const ledgerText = readFileSync(resolve(__dirname, "../../../docs/deploy-ledger.json"), "utf8");
    const ledger = JSON.parse(ledgerText);
    expect(ledger.migrationOrder["20261231060000"].afterMigrations).toEqual(["20261231050000"]);
    expect(ledgerText.match(/"20261231060000": \{/g)).toHaveLength(1);
    expect(ledger.absentTolerant["analytics-dashboard:analytics_get_found_week"]).toMatch(/20261231060000/);
  });
});

describe("a percent only on a base of 20 or more", () => {
  it("gives the change as a count under it, and a percent from it", async () => {
    const c = (a: number | null, b: number | null) => one<Record<string, unknown>>(db, "SELECT public.analytics_week_change($1::bigint, $2::bigint) AS x", [a, b]);
    expect(await c(6, 3)).toEqual({ this: 6, prev: 3, change: 3, pct: null, small_base: true });
    expect(await c(0, 19)).toEqual({ this: 0, prev: 19, change: -19, pct: null, small_base: true });
    expect(await c(5, 0)).toEqual({ this: 5, prev: 0, change: 5, pct: null, small_base: true });
    expect(await c(30, 20)).toEqual({ this: 30, prev: 20, change: 10, pct: 50, small_base: false });
    expect(await c(10, 40)).toEqual({ this: 10, prev: 40, change: -30, pct: -75, small_base: false });
    expect(await c(null, null)).toEqual({ this: 0, prev: 0, change: 0, pct: null, small_base: true });
  });
});

describe("the catalogue", () => {
  it("is the site's own: the board's fields, every metro page and every town page, word for word", () => {
    const sql = sqlOf(R43);
    const arr = (label: string) => {
      const m = new RegExp(`-- ${label}[^\\n]*\\n([\\s\\S]*?)\\]::text\\[\\]`).exec(sql);
      return [...(m?.[1] ?? "").matchAll(/'([^']+)'/g)].map((x) => x[1]);
    };
    expect(arr("BOARD_CATEGORY_SLUGS")).toEqual([...BOARD_CATEGORY_SLUGS]);
    expect(arr("CITY_PAGE_SLUGS")).toEqual([...CITY_PAGE_SLUGS]);
    // Round 19's town pages, "<metro>/<town>", each under a metro the catalogue names.
    expect(arr("TOWN_PAGE_SLUGS")).toEqual([...TOWN_PAGE_SLUGS]);
    expect(TOWN_PAGE_SLUGS.length).toBeGreaterThan(0);
    for (const t of TOWN_PAGE_SLUGS) expect(CITY_PAGE_SLUGS).toContain(t.split("/")[0]);
    for (const m of FIELD_CITY_METROS) expect(CITY_PAGE_SLUGS).toContain(m.slug);
    for (const f of FIELD_CITY_FIELDS) expect(BOARD_CATEGORY_SLUGS as readonly string[]).toContain(f);
  });

  it("reads a referrer's host after its user part, never the user part", async () => {
    const host = (r: string | null) => one<string | null>(db, "SELECT public.analytics_referrer_host($1) AS x", [r]);
    expect(await host("https://jane.doe@example.org/x")).toBe("example.org");
    expect(await host("  https://a:b@WWW.Example.org:8080/p?q=1")).toBe("example.org");
    expect(await host("https://WWW.Google.co.uk/search")).toBe("google.co.uk");
    expect(await host("android-app://com.google.android.gm/")).toBe("com.google.android.gm");
    expect(await host("https://@/")).toBeNull();
    // Nothing valid after the @ is no host, never the user part; several @ read as a browser does (the last).
    expect(await host("https://jane.doe@/")).toBeNull();
    expect(await host("https://jane.doe@:80/")).toBeNull();
    expect(await host("https://jane.doe@?x")).toBeNull();
    expect(await host("https://a@b@c.example/")).toBe("c.example");
    expect(await host("https://x@jane.doe@evil.example/")).toBe("evil.example");
    expect(await host("https://[2001:db8::1]:8080/")).toBeNull();
    expect(await host("https://example.org")).toBe("example.org");
    expect(await host("not a url")).toBeNull();
    expect(await host(null)).toBeNull();
  });

  it("keeps a field or city the catalogue names, and makes anything typed :other", async () => {
    const cases: Array<[string | null, string | null]> = [
      ["/jobs/field/healthcare", "/jobs/field/healthcare"], ["/jobs/field/Data_AI/", "/jobs/field/data_ai"],
      ["/jobs/field/people_hr?x=1", "/jobs/field/people_hr"], ["/jobs/field/jane-doe", "/jobs/field/:other"],
      ["/jobs/field/a%40b.com", "/jobs/field/:other"], ["/jobs/field/other", "/jobs/field/:other"],
      ["/jobs/field/healthcare/chicago-il", "/jobs/field/healthcare/chicago-il"], ["/jobs/field/Healthcare/Chicago-IL#top", "/jobs/field/healthcare/chicago-il"],
      ["/jobs/field/healthcare/jane-doe", "/jobs/field/healthcare/:other"], ["/jobs/field/jane/chicago-il", "/jobs/field/:other/chicago-il"],
      ["/jobs/field/legal/buffalo-ny", "/jobs/field/legal/buffalo-ny"], ["/jobs/in/buffalo-ny", "/jobs/in/buffalo-ny"],
      ["/jobs/in/jane-doe", "/jobs/in/:other"], ["/jobs/in/new-york-ny", "/jobs/in/new-york-ny"],
      // round 19's town pages: the town is kept only under its own metro
      ["/jobs/in/seattle-wa/bellevue-wa", "/jobs/in/seattle-wa/bellevue-wa"], ["/jobs/in/Washington-DC/McLean-VA/?x=1", "/jobs/in/washington-dc/mclean-va"],
      ["/jobs/in/seattle-wa/jane-doe", "/jobs/in/seattle-wa/:other"], ["/jobs/in/denver-co/bellevue-wa", "/jobs/in/denver-co/:other"],
      ["/jobs/in/jane-doe/bellevue-wa", "/jobs/in/:other/:other"], ["/jobs/in/seattle-wa/a%40b.com", "/jobs/in/seattle-wa/:other"],
      ["/jobs/in/seattle-wa/bellevue-wa/extra", "(unrouted page)"],
      // round 42's other arms are unchanged
      ["/", "/"], [null, null], ["/jobs/?q=jane@example.com", "/jobs"], ["/jobs/posting/greenhouse/acme/123", "/jobs/posting/:id"],
      ["/jobs/company/acme", "/jobs/company/:company"], ["/r/ABC123", "/r/:code"], ["/guides/a@b.c", "/guides/:slug"],
      ["/someone@example.com", "(unrouted page)"], ["/research/a.b", "/research/:other"], ["/alerts/confirm?token=abc", "/alerts/confirm"],
    ];
    for (const [p, want] of cases) expect([p, await path(p)]).toEqual([p, want]);
    for (const f of BOARD_CATEGORY_SLUGS) expect(await path(`/jobs/field/${f}`)).toBe(`/jobs/field/${f}`);
    for (const c of CITY_PAGE_SLUGS) expect(await path(`/jobs/in/${c}`)).toBe(`/jobs/in/${c}`);
    for (const t of TOWN_PAGE_SLUGS) expect([t, await path(`/jobs/in/${t}`), await fam(`/jobs/in/${t}`)]).toEqual([t, `/jobs/in/${t}`, "city"]);
  });

  it("never moves a path out of its family, and still knows every route the site serves", async () => {
    // The site's routes move on after round 43 (round 20's city x hub pages),
    // and a later migration re-issues the helpers to know them; so, as round
    // 42's test does, this is held against the NEWEST helpers: rounds 41, 42
    // and 43, then every later migration that re-issues analytics_landing_path,
    // in order (on round 43's own branch that is round 43 alone).
    const dir = resolve(__dirname, "../../../supabase/migrations");
    const later = readdirSync(dir).filter((f) => f.endsWith(".sql") && f > R43).sort()
      .filter((f) => /^CREATE OR REPLACE FUNCTION public\.analytics_landing_path\(/m.test(sqlOf(f)));
    const latest = await freshDb();
    try {
      for (const f of [R41, R42, R43, ...later]) await latest.exec(sqlOf(f));
      const path = (p: string | null) => one<string | null>(latest, "SELECT public.analytics_landing_path($1) AS x", [p]);
      const fam = (p: string | null) => one<string>(latest, "SELECT public.analytics_landing_family($1) AS x", [p]);
      for (const p of ["/jobs/field/jane", "/jobs/field/jane/doe", "/jobs/in/jane", "/jobs/in/jane/doe", "/jobs/in/seattle-wa/x", "/jobs/in/a/b/c", "/jobs/field/healthcare/x", "/jobs/remote", "/pricing", "/nope"]) {
        const out = await path(p);
        if (out === "(unrouted page)") expect([p, await fam(p)]).toEqual([p, "other"]);
        else expect([p, await fam(out)]).toEqual([p, await fam(p)]);
      }
      const app = readFileSync(resolve(__dirname, "../../App.tsx"), "utf8");
      const routes = [...new Set([...app.matchAll(/path="([^"]+)"/g)].map((m) => m[1]))].filter((r) => r !== "*");
      expect(routes.length).toBeGreaterThan(50);
      expect(routes).toEqual(expect.arrayContaining(["/jobs/field/:category", "/jobs/field/:category/:city", "/jobs/in/:city", TOWN_PAGE_ROUTE]));
      const unrouted: string[] = [];
      for (const r of routes) {
        if ((await path(r.replace(/:[A-Za-z]+/g, "sample-slug"))) === "(unrouted page)") unrouted.push(r);
        // A typed slug in a field or city route never survives (content routes keep a plain slug: round 42).
        if (/^\/jobs\/(field|in)\/:/.test(r)) {
          const typed = await path(r.replace(/:[A-Za-z]+/g, "jane-doe"));
          expect([r, typed?.includes("jane")]).toEqual([r, false]);
        }
      }
      expect(unrouted).toEqual([]);
    } finally {
      await latest.close();
    }
  });
});

describe("the week on the fixture", () => {
  it("names its windows, which touch and never overlap", async () => {
    const r = await W();
    expect([r.this_week.from, r.this_week.to].map(day)).toEqual(["2026-12-08T00:00:00.000Z", "2026-12-15T00:00:00.000Z"]);
    expect([r.week_before.from, r.week_before.to].map(day)).toEqual(["2026-12-01T00:00:00.000Z", "2026-12-08T00:00:00.000Z"]);
    expect([r.lookback.from, r.lookback.to].map(day)).toEqual(["2026-11-10T00:00:00.000Z", "2026-12-08T00:00:00.000Z"]);
    expect(r.min_base).toBe(20);
  });

  it("compares the totals, every source and every landing page, as worked out by hand", async () => {
    const r = await W();
    expect(r.totals.visits).toEqual({ this: 41, prev: 29, change: 12, pct: 41.4, small_base: false });
    expect(r.totals.alert_signups).toEqual({ this: 3, prev: 2, change: 1, pct: null, small_base: true });
    // The straddling visit's apply click is this week's but its visit is not.
    expect(r.totals.applied).toEqual({ this: 0, prev: 0, change: 0, pct: null, small_base: true });
    expect(rowOf(r, "by_group", "search").visits).toEqual({ this: 30, prev: 26, change: 4, pct: 15.4, small_base: false });
    expect(rowOf(r, "by_group", "ai").visits).toEqual({ this: 6, prev: 3, change: 3, pct: null, small_base: true });
    expect(rowOf(r, "by_group", "other_site").visits).toMatchObject({ this: 4, prev: 0 });
    expect(rowOf(r, "by_group", "direct").visits).toMatchObject({ this: 1, prev: 0 });
    expect(rowOf(r, "by_group", "search").label).toBe("Search engines");
    expect(rowOf(r, "by_family", "field").visits).toEqual({ this: 33, prev: 25, change: 8, pct: 32, small_base: false });
    expect(rowOf(r, "by_family", "home").visits).toEqual({ this: 7, prev: 3, change: 4, pct: null, small_base: true });
    expect(rowOf(r, "by_family", "board").visits).toMatchObject({ this: 0, prev: 1, change: -1 });
    expect(rowOf(r, "by_family", "city").visits).toMatchObject({ this: 1, prev: 0, change: 1 });
    expect(r.by_group).toHaveLength(10);
    expect(r.by_family).toHaveLength(12);
  });

  it("is round 41's reader over each window, row for row, and each side sums to its totals", async () => {
    const r = await W();
    const w = await GF("2026-12-08T00:00:00Z", TO);
    const p = await GF("2026-12-01T00:00:00Z", "2026-12-08T00:00:00Z");
    for (const k of STAGES) expect([k, r.totals[k].this, r.totals[k].prev]).toEqual([k, w.totals[k], p.totals[k]]);
    for (const part of ["by_group", "by_family"]) {
      expect(r[part].map((x: any) => x.key)).toEqual(w[part].map((x: any) => x.key));
      for (const x of r[part]) {
        for (const k of STAGES) {
          expect([part, x.key, k, x[k].this, x[k].prev]).toEqual([part, x.key, k, rowOf(w, part, x.key)[k], rowOf(p, part, x.key)[k]]);
          expect(x[k].change).toBe(x[k].this - x[k].prev);
          if (x[k].prev < 20) expect([part, x.key, k, x[k].pct]).toEqual([part, x.key, k, null]);
        }
      }
      for (const k of STAGES.filter((s) => s !== "people")) {
        for (const side of ["this", "prev"] as const) {
          expect([part, k, side, r[part].reduce((a: number, x: any) => a + x[k][side], 0)]).toEqual([part, k, side, r.totals[k][side]]);
        }
      }
    }
    // Every visit is in one window only: the two windows' visits are the 14 days'.
    const both = await GF("2026-12-01T00:00:00Z", TO);
    expect(r.totals.visits.this + r.totals.visits.prev).toBe(both.totals.visits);
  });

  it("lists only the hosts no visit of the 28 days before came from, host only", async () => {
    const r = await W();
    expect(r.new_hosts).toEqual([{ host: "newblog.example", group: "other_site", group_label: "Other sites", visits: 2 }]);
    expect([r.new_hosts_count, r.new_host_rows, r.new_host_visits, r.new_hosts_listed_max]).toEqual([1, 1, 2, 50]);
    const text = JSON.stringify(r);
    for (const leak of ["sneaky", "jane.doe", "bob", "@", "jane", "post/", "?ref", "search?q", "botsite", "botonly"]) expect([leak, text.includes(leak)]).toEqual([leak, false]);
    expect(r.new_host_visits).toBeLessThanOrEqual(r.totals.visits.this);
  });

  it("leaves a partner widget's frame (/embed/jobs) out of new hosts and out of their lookback", async () => {
    // Added for this case only, then removed, so the hand-worked fixture above is unchanged.
    const ids: string[] = [];
    const add = async (when: string, route: string, ref: string) => {
      const id = uid();
      ids.push(id);
      await db.query(
        `INSERT INTO public.analytics_events (event_id, at, name, route, props, visitor_id, session_id, seq, source_class, referrer, is_bot)
         VALUES ($1, $2, 'session_start', $3, $4::jsonb, $5, $6, 1, 'referral', $7, false)`,
        [id, when, route, JSON.stringify({ touch: { landing: route } }), vid(), sid(), ref],
      );
    };
    try {
      // This week: a widget frame on a partner's page, two ways the landing is spelt.
      await add("2026-12-12T05:00:00Z", "/embed/jobs", "https://partnerpage.example/careers");
      await add("2026-12-12T06:00:00Z", "/embed/jobs/?utm_medium=x", "https://otherpartner.example/");
      // The lookback: newblog.example seen only through a widget frame, so it is still new this week.
      await add("2026-11-28T05:00:00Z", "/embed/jobs", "https://newblog.example/sidebar");
      const r = await W();
      expect(r.new_hosts).toEqual([{ host: "newblog.example", group: "other_site", group_label: "Other sites", visits: 2 }]);
      expect([r.new_hosts_count, r.new_host_rows, r.new_host_visits]).toEqual([1, 1, 2]);
      const text = JSON.stringify(r.new_hosts);
      for (const leak of ["partnerpage", "otherpartner"]) expect([leak, text.includes(leak)]).toEqual([leak, false]);
      // The frames are still this week's visits; only the new-host list leaves them out.
      expect(r.totals.visits.this).toBe(43);
      expect(r.basis.new_hosts).toMatch(/\/embed\/jobs/);
      // A real visit from the partner's page is a new host as before.
      await add("2026-12-12T07:00:00Z", "/jobs", "https://partnerpage.example/careers");
      expect((await W()).new_hosts.map((h: any) => h.host)).toEqual(["newblog.example", "partnerpage.example"]);
    } finally {
      await db.query("DELETE FROM public.analytics_events WHERE event_id = ANY ($1::uuid[])", [ids]);
    }
    expect((await W()).totals.visits.this).toBe(41);
  });

  it("reads the same visits under a filter and with bots", async () => {
    const ai = await W({ source: "ai" });
    expect(ai.totals.visits).toMatchObject({ this: 6, prev: 3 });
    expect(ai.new_hosts).toEqual([]);
    const bots = await W({ humans_only: false });
    expect(bots.totals.visits).toMatchObject({ this: 42, prev: 29 });
    expect(bots.new_hosts.map((h: any) => [h.host, h.visits])).toEqual([["newblog.example", 2], ["botonly.example", 1]]);
    expect(bots.basis.humans).toBe("bots included");
    expect((await W()).basis.humans).toBe("bots left out");
  });

  it("answers a week with no visit as zeros, and refuses no end", async () => {
    const r = await one<Record<string, any>>(db, "SELECT public.analytics_get_found_week('2026-06-01'::timestamptz, '{}'::jsonb) AS x");
    expect(r.totals.visits).toEqual({ this: 0, prev: 0, change: 0, pct: null, small_base: true });
    expect([r.new_hosts, r.new_hosts_count, r.new_host_visits]).toEqual([[], 0, 0]);
    await expect(db.query("SELECT public.analytics_get_found_week(NULL, '{}'::jsonb)")).rejects.toThrow(/p_to is required/);
  });
});
