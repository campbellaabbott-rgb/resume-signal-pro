/**
 * GET FOUND ROUND 42: EACH LANDING FAMILY LISTS ITS TOP LANDING PATHS.
 *
 * analytics_landing_path and analytics_get_found's by_path (20261231050000)
 * on a fresh Supabase-shaped database (SUPABASE_DEFAULTS: every new function
 * granted to anon and authenticated unless the migration revokes it), after
 * the analytics migrations and round 41's, round 42 applied twice. The
 * fixture, worked out by hand:
 *
 *   field family, 20 visits on 17 paths (the cap is 15):
 *     /jobs/field/nursing       4 visits (n1 n2 n3 n4): n4 lands as
 *                               "/jobs/field/Nursing/?x=1" and reads as the
 *                               same path; n1 searches and signs up for an
 *                               alert, which visitor P confirms later (c1);
 *                               n2 shares
 *     /jobs/field/:other        1 visit landing on "/jobs/field/a%40b.com"
 *                               (an address typed into the URL: never a row)
 *     /jobs/field/f01 … f15     1 visit each; f14 signs up, f15 clicks apply
 *     ranked by visits then path (':' sorts before 'f'): nursing, :other,
 *     f01 … f13 are listed; f14 and f15 are ONE rest row: 2 paths, 2
 *     visits, 1 alert sign-up, 1 apply click
 *   posting  /jobs/posting/greenhouse/acme/1 and /jobs/posting/lever/acme2/2:
 *            one path /jobs/posting/:id, 2 visits, 1 apply click
 *   other    /pricing, "/someone@example.com" -> (unrouted page), /r/XYZ9 -> /r/:code
 *   alert_pages  c1 "/alerts/confirm?token=abc" -> /alerts/confirm
 *   unknown  a visit with no path recorded -> (not recorded)
 *   home     /
 *   left out: a bot on /jobs/field/f01, and a visit begun before the range on
 *   /jobs/field/nursing (its reload inside the range is not a visit)
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { freshDb, one, plain, sqlOf } from "../analytics-v2-data/db";

const R41 = "20261231040000_where_visitors_come_from_and_what_they_do.sql";
const R42 = "20261231050000_each_landing_family_lists_its_top_landing_paths.sql";
const FROM = "2026-12-01T00:00:00Z";
const TO = "2026-12-08T00:00:00Z";
const at = (h: number) => new Date(Date.parse(FROM) + h * 3_600_000).toISOString();
let n = 0;
const uid = () => `00000000-0000-4000-8000-${(++n).toString(16).padStart(12, "0")}`;
let sn = 0;
const sid = () => `00000000-0000-4000-9000-${(++sn).toString(16).padStart(12, "0")}`;
let vn = 0;
const vid = () => `00000000-0000-4000-a000-${(++vn).toString(16).padStart(12, "0")}`;

interface Ev { h: number; name: string; s: string | null; v: string; route: string | null; cls?: string; bot?: boolean; props?: Record<string, unknown> }
const EVENTS: Ev[] = [];
let h = 1;
/** One visit: its session_start, then its steps. Returns its session id. */
function visit(route: string | null, steps: string[] = [], opts: { v?: string; cls?: string; bot?: boolean; at?: number } = {}): string {
  const s = sid();
  const v = opts.v ?? vid();
  const t = opts.at ?? (h += 0.5);
  EVENTS.push({ h: t, name: "session_start", s, v, route, cls: opts.cls ?? "organic", bot: opts.bot, props: route === null ? {} : { touch: { landing: route } } });
  steps.forEach((name, i) => EVENTS.push({ h: t + (i + 1) * 0.01, name, s, v, route, bot: opts.bot, props: name === "board_search" ? { kind: "search", q: "rn" } : {} }));
  return s;
}

const P = "00000000-0000-4000-b000-000000000001";
const SENT = "funnel:job_board.alert_sent_lander";
// Before the range: its reload inside the range is not a visit of the range.
const early = visit("/jobs/field/nursing", [], { at: -0.5 });
EVENTS.push({ h: 0.2, name: "session_start", s: early, v: vid(), route: "/jobs/field/nursing", cls: "organic", props: {} });
visit("/jobs/field/nursing", ["board_search", SENT], { v: P });
visit("/jobs/field/nursing", ["funnel:job_board.posting_share"]);
visit("/jobs/field/nursing");
visit("/jobs/field/Nursing/?x=1");
visit("/jobs/field/a%40b.com");
for (let i = 1; i <= 15; i++) {
  const f = `f${String(i).padStart(2, "0")}`;
  visit(`/jobs/field/${f}`, i === 14 ? ["funnel:job_board.alert_sent_board"] : i === 15 ? ["apply_click"] : []);
}
visit("/jobs/posting/greenhouse/acme/1", ["apply_click"]);
visit("/jobs/posting/lever/acme2/2");
visit("/pricing");
visit("/someone@example.com");
visit("/r/XYZ9");
visit("/alerts/confirm?token=abc", ["funnel:job_board.alert_confirmed"], { v: P, cls: "email" });
visit(null);
visit("/", [], { cls: "direct" });
visit("/jobs/field/f01", ["apply_click"], { bot: true });

let db: PGlite;
const G = (filter: Record<string, unknown> = {}) =>
  one<Record<string, any>>(db, "SELECT public.analytics_get_found($1::timestamptz, $2::timestamptz, $3::jsonb, 50) AS x", [FROM, TO, JSON.stringify(filter)]);
const path = (p: string | null) => one<string | null>(db, "SELECT public.analytics_landing_path($1) AS x", [p]);
const fam = (p: string | null) => one<string>(db, "SELECT public.analytics_landing_family($1) AS x", [p]);
const STAGES = ["visits", "searched", "alert_signups", "alert_confirmed", "shared", "applied", "signed_up"] as const;

beforeAll(async () => {
  db = await freshDb();
  await db.exec(sqlOf(R41));
  await db.exec(sqlOf(R42));
  await db.exec(sqlOf(R42));
  let seq = 0;
  for (const e of EVENTS) {
    await db.query(
      `INSERT INTO public.analytics_events (event_id, at, name, route, props, visitor_id, session_id, seq, source_class, is_bot)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10)`,
      [uid(), at(e.h), e.name, e.route, JSON.stringify(e.props ?? {}), e.v, e.s, ++seq, e.cls ?? null, e.bot ?? false],
    );
  }
}, 120_000);
afterAll(async () => { await db?.close(); });

describe("who can call it", () => {
  it("only the service role, the helper and the replaced reader alike, each with one argument list", async () => {
    const r = plain((await db.query<{ f: string; anon: boolean; auth: boolean; svc: boolean }>(`
      SELECT p.oid::regprocedure::text AS f, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon,
             has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth, has_function_privilege('service_role', p.oid, 'EXECUTE') AS svc
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname IN ('analytics_get_found', 'analytics_landing_path')`)).rows);
    expect(r).toHaveLength(2);
    for (const x of r) expect([x.f, x.anon, x.auth, x.svc]).toEqual([x.f, false, false, true]);
  });

  it("starts with the lovable reviewed line, replaces only, and splices one migrationOrder entry after round 41", () => {
    const sql = sqlOf(R42);
    expect(sql.split("\n")[0]).toMatch(/^-- lovable-cron-fallback-reviewed: \S/);
    expect(sql).not.toMatch(/cron\.schedule/);
    expect(sql).not.toMatch(/^\s*(DROP|ALTER|CREATE TABLE|CREATE INDEX|INSERT|UPDATE|DELETE)\b/im);
    expect(sql.match(/^CREATE (?!OR REPLACE)/gm)).toBeNull();
    const ledgerText = readFileSync(resolve(__dirname, "../../../docs/deploy-ledger.json"), "utf8");
    const ledger = JSON.parse(ledgerText);
    expect(ledger.migrationOrder["20261231050000"].afterMigrations).toEqual(["20261231040000"]);
    expect(ledgerText.match(/"20261231050000": \{/g)).toHaveLength(1);
  });
});

describe("the normalisation", () => {
  it("keeps a page and drops everything that could name a person", async () => {
    const cases: Array<[string | null, string | null]> = [
      ["/", "/"], ["", null], ["   ", null], [null, null], ["/jobs/?q=jane@example.com", "/jobs"], ["/jobs#x", "/jobs"],
      ["/jobs/posting/greenhouse/acme/123?utm_source=x", "/jobs/posting/:id"], ["/jobs/posting/987", "/jobs/posting/:id"],
      ["/jobs/company/acme", "/jobs/company/:company"], ["/companies", "/companies"], ["/companies/acme", "/companies/:slug"],
      ["/jobs/field/Healthcare/", "/jobs/field/healthcare"], ["/jobs/field/healthcare/Chicago-IL", "/jobs/field/healthcare/chicago-il"],
      ["/jobs/field/a%40b.com", "/jobs/field/:other"], ["/jobs/field/healthcare/x@y.z", "/jobs/field/healthcare/:other"],
      ["/jobs/in/chicago-il", "/jobs/in/chicago-il"], ["/jobs/in/jane%20doe", "/jobs/in/:other"],
      ["/jobs/remote", "/jobs/remote"], ["/ghost-job-index", "/ghost-job-index"], ["/research/ats-score-benchmarks", "/research/ats-score-benchmarks"],
      ["/research/a.b", "/research/:other"], ["/alerts/confirm?token=abc", "/alerts/confirm"], ["/email/unsubscribe?t=1", "/email/unsubscribe"],
      ["/pricing", "/pricing"], ["/r/ABC123", "/r/:code"], ["/guides/how-to-apply", "/guides/how-to-apply"], ["/guides/a@b.c", "/guides/:slug"],
      ["/es/normas-cv/mx", "/es/normas-cv/mx"], ["/someone@example.com", "(unrouted page)"], ["/jobs/field", "(unrouted page)"],
      ["https://evil.example/x", "(unrouted page)"], ["//jobs", "(unrouted page)"],
    ];
    for (const [p, want] of cases) expect([p, await path(p)]).toEqual([p, want]);
  });

  it("never moves a path out of the family its input is in", async () => {
    for (const p of ["/", "/jobs", "/jobs/posting/x/acme/1", "/jobs/company/acme", "/companies/acme", "/jobs/field/a%40b", "/jobs/field/a/b%40c",
      "/jobs/in/x", "/jobs/remote", "/research/x.y", "/job-alerts", "/r/x", "/guides/x", "/pricing", "/nope"]) {
      const out = await path(p);
      if (out === "(unrouted page)") expect([p, await fam(p)]).toEqual([p, "other"]);
      else expect([p, await fam(out)]).toEqual([p, await fam(p)]);
    }
  });

  it("knows every route the site serves (src/App.tsx): a new route is listed in the helper, or it reads as unrouted", async () => {
    // The site's routes move on after round 42 (round 19's town pages), and a
    // later migration re-issues the helper to know them; so this is held
    // against the NEWEST helper: round 41, round 42, then every later
    // migration that re-issues analytics_landing_path, in order (on round
    // 42's own branch that is round 42 alone).
    const dir = resolve(__dirname, "../../../supabase/migrations");
    const later = readdirSync(dir).filter((f) => f.endsWith(".sql") && f > R42).sort()
      .filter((f) => /^CREATE OR REPLACE FUNCTION public\.analytics_landing_path\(/m.test(sqlOf(f)));
    const latest = await freshDb();
    try {
      for (const f of [R41, R42, ...later]) await latest.exec(sqlOf(f));
      const newest = (p: string) => one<string | null>(latest, "SELECT public.analytics_landing_path($1) AS x", [p]);
      const app = readFileSync(resolve(__dirname, "../../App.tsx"), "utf8");
      const routes = [...new Set([...app.matchAll(/path="([^"]+)"/g)].map((m) => m[1]))].filter((r) => r !== "*");
      expect(routes.length).toBeGreaterThan(40);
      const unrouted: string[] = [];
      for (const r of routes) {
        const sample = r.replace(/:[A-Za-z]+/g, "sample-slug");
        const out = await newest(sample);
        if (out === "(unrouted page)") unrouted.push(r);
        // A typed address in any route's parameter never survives.
        if (/:/.test(r)) {
          const typed = await newest(r.replace(/:[A-Za-z]+/g, "jane@example.com"));
          expect([r, typed?.includes("@") || typed?.includes("example")]).toEqual([r, false]);
        }
      }
      expect(unrouted).toEqual([]);
    } finally {
      await latest.close();
    }
  }, 60_000);
});

describe("the drill on the fixture", () => {
  it("lists the field family's top 15 paths, then one rest row, and they add up to the family's row", async () => {
    const r = await G();
    const field = r.by_path.filter((x: any) => x.family === "field");
    expect(field.map((x: any) => x.path)).toEqual([
      "/jobs/field/nursing", "/jobs/field/:other", ...Array.from({ length: 13 }, (_, i) => `/jobs/field/f${String(i + 1).padStart(2, "0")}`), null,
    ]);
    expect(field[0]).toMatchObject({ rank: 1, rest: false, paths: 1, visits: 4, people: 4, searched: 1, alert_signups: 1, alert_confirmed: 1, shared: 1, applied: 0 });
    expect(field[15]).toEqual({ family: "field", path: null, rank: null, rest: true, paths: 2, visits: 2, people: 2, searched: 0, alert_signups: 1, alert_confirmed: 0, shared: 0, applied: 1, signed_up: 0 });
    expect(r.paths_per_family).toBe(15);
    expect(r.path_counts.field).toBe(17);
    const famRow = r.by_family.find((x: any) => x.key === "field");
    expect(famRow).toMatchObject({ visits: 20, searched: 1, alert_signups: 2, alert_confirmed: 1, shared: 1, applied: 1 });
  });

  it("collapses ids and tokens, and every family's paths sum to its row, stage by stage", async () => {
    const r = await G();
    const rowsOf = (f: string) => r.by_path.filter((x: any) => x.family === f).map((x: any) => [x.path, x.visits]);
    expect(rowsOf("posting")).toEqual([["/jobs/posting/:id", 2]]);
    expect(rowsOf("other")).toEqual([["(unrouted page)", 1], ["/pricing", 1], ["/r/:code", 1]]);
    expect(rowsOf("alert_pages")).toEqual([["/alerts/confirm", 1]]);
    expect(rowsOf("unknown")).toEqual([["(not recorded)", 1]]);
    expect(rowsOf("home")).toEqual([["/", 1]]);
    expect(rowsOf("board")).toEqual([]);
    for (const f of r.by_family) {
      const mine = r.by_path.filter((x: any) => x.family === f.key);
      for (const k of STAGES) expect([f.key, k, mine.reduce((a: number, x: any) => a + x[k], 0)]).toEqual([f.key, k, f[k]]);
    }
    expect(r.totals.visits).toBe(28);
    const text = JSON.stringify(r.by_path);
    for (const leak of ["@", "%", "?", "#", "token", "xyz9", "acme", "greenhouse", "example"]) expect([leak, text.toLowerCase().includes(leak)]).toEqual([leak, false]);
  });

  it("reads the same visits under a filter and with bots, and still adds up", async () => {
    for (const filter of [{ source: "organic" }, { humans_only: false }, { source: "email" }]) {
      const r = await G(filter);
      for (const f of r.by_family) {
        const mine = r.by_path.filter((x: any) => x.family === f.key);
        for (const k of STAGES) expect([filter, f.key, k, mine.reduce((a: number, x: any) => a + x[k], 0)]).toEqual([filter, f.key, k, f[k]]);
      }
    }
    const bots = await G({ humans_only: false });
    expect(bots.by_path.find((x: any) => x.path === "/jobs/field/f01")).toMatchObject({ visits: 2, applied: 1 });
    const email = await G({ source: "email" });
    expect(email.by_path.map((x: any) => [x.path, x.visits])).toEqual([["/alerts/confirm", 1]]);
  });

  it("answers a range with no visit as no rows", async () => {
    const r = await one<Record<string, any>>(db, "SELECT public.analytics_get_found('2026-11-01'::timestamptz, '2026-11-02'::timestamptz, '{}'::jsonb, 50) AS x");
    expect([r.by_path, r.path_counts, r.paths_per_family]).toEqual([[], {}, 15]);
  });
});
