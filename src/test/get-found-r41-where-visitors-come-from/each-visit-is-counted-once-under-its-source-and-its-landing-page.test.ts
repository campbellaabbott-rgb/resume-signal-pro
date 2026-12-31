/**
 * GET FOUND ROUND 41: WHERE VISITORS COME FROM AND WHAT THEY DO.
 *
 * analytics_get_found (20261231040000) on a fresh Supabase-shaped database
 * (SUPABASE_DEFAULTS: every new function granted to anon and authenticated
 * unless the migration revokes it), after the analytics migrations, applied
 * twice. A small fixture whose every number is worked out by hand below:
 *
 *   s1  visitor A, Google, lands on a field × city page, searches twice, signs
 *       up for an alert twice (one visit), clicks apply; a reload later in the
 *       same visit sends session_start again from /jobs (not a second visit,
 *       not a second landing)
 *   s6  visitor A again, a city page, signs up again: the confirmation that
 *       follows goes to this visit (the latest sign-up before it), never to s1 too
 *   s5  visitor A opens the confirm link from the mail: an email visit on the
 *       alert pages
 *   s2  visitor B, ChatGPT, a posting, shares it, clicks apply
 *   s3  visitor C, a shared link (utm_source=share) to a posting, no referrer
 *   s4  visitor D, a partner's job widget (utm_medium=widget, utm_source=partner.org)
 *   s7  a bot: left out unless humans_only is false
 *   s0  a visit begun before the range: its reload's session_start inside the
 *       range is not a visit, and its apply click is unattributed
 *   --  an apply click with no visit id, and a confirmation by a browser that
 *       never signed up here: unattributed
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { freshDb, one, plain, sqlOf } from "../analytics-v2-data/db";

const R41 = "20261231040000_where_visitors_come_from_and_what_they_do.sql";
const FROM = "2026-12-01T00:00:00Z";
const TO = "2026-12-08T00:00:00Z";
const at = (h: number) => new Date(Date.parse(FROM) + h * 3_600_000).toISOString();
let n = 0;
const uid = () => `00000000-0000-4000-8000-${(++n).toString(16).padStart(12, "0")}`;
const S = Object.fromEntries(["s0", "s1", "s2", "s3", "s4", "s5", "s6", "s7"].map((k, i) => [k, `00000000-0000-4000-9000-00000000000${i}`]));
const V = { A: "00000000-0000-4000-a000-00000000000a", B: "00000000-0000-4000-a000-00000000000b", C: "00000000-0000-4000-a000-00000000000c", D: "00000000-0000-4000-a000-00000000000d", Z: "00000000-0000-4000-a000-00000000000f", BOT: "00000000-0000-4000-a000-000000000b07" };

interface Ev { h: number; name: string; s?: string | null; v: string; route?: string; cls?: string | null; ref?: string | null; us?: string | null; um?: string | null; props?: Record<string, unknown>; bot?: boolean }

const start = (h: number, s: string, v: string, route: string, src: { cls?: string | null; ref?: string | null; us?: string | null; um?: string | null } = {}, bot = false): Ev =>
  ({ h, name: "session_start", s, v, route, cls: src.cls ?? null, ref: src.ref ?? null, us: src.us ?? null, um: src.um ?? null, props: { touch: { landing: route } }, bot });

const EVENTS: Ev[] = [
  // s0: began before the range; a reload inside it is not a visit of the range.
  start(-0.2, S.s0, V.D, "/jobs/field/healthcare", { cls: "organic", ref: "https://www.bing.com/" }),
  start(0.1, S.s0, V.D, "/jobs/remote", { cls: "organic", ref: "https://www.bing.com/" }),
  { h: 0.2, name: "apply_click", s: S.s0, v: V.D, route: "/jobs/remote" },
  // s1
  start(1, S.s1, V.A, "/jobs/field/healthcare/chicago-il", { cls: "organic", ref: "https://www.google.com/" }),
  { h: 1.1, name: "board_search", s: S.s1, v: V.A, props: { kind: "search", q: "nurse" } },
  { h: 1.2, name: "board_search", s: S.s1, v: V.A, props: { kind: "search", q: "rn" } },
  { h: 1.3, name: "funnel:job_board.alert_sent_lander", s: S.s1, v: V.A },
  { h: 1.4, name: "funnel:job_board.alert_sent_lander", s: S.s1, v: V.A },
  { h: 1.5, name: "apply_click", s: S.s1, v: V.A },
  start(1.6, S.s1, V.A, "/jobs", { cls: "organic", ref: "https://www.google.com/" }),
  // s6, then s5's confirmation
  start(3, S.s6, V.A, "/jobs/in/chicago-il", { cls: "organic", ref: "https://www.google.com/" }),
  { h: 3.1, name: "funnel:job_board.alert_sent_board", s: S.s6, v: V.A },
  start(4, S.s5, V.A, "/alerts/confirm", { cls: "email" }),
  { h: 4.1, name: "funnel:job_board.alert_confirmed", s: S.s5, v: V.A },
  // s2
  start(2, S.s2, V.B, "/jobs/posting/greenhouse/acme/123", { cls: "ai", ref: "https://chatgpt.com/" }),
  { h: 2.1, name: "funnel:job_board.posting_share", s: S.s2, v: V.B },
  { h: 2.2, name: "apply_click", s: S.s2, v: V.B },
  // s3
  start(5, S.s3, V.C, "/jobs/posting/greenhouse/acme/123", { cls: "direct", us: "share", um: "posting_link" }),
  // s4
  start(6, S.s4, V.D, "/jobs", { cls: "referral", ref: "https://partner.org/careers", us: "partner.org", um: "widget" }),
  { h: 6.1, name: "board_search", s: S.s4, v: V.D, props: { kind: "browse" } },
  // s7: a bot
  start(7, S.s7, V.BOT, "/", { cls: "direct" }, true),
  { h: 7.1, name: "apply_click", s: S.s7, v: V.BOT, bot: true },
  // lone events
  { h: 8, name: "apply_click", s: null, v: V.Z },
  { h: 8.1, name: "funnel:job_board.alert_confirmed", s: null, v: V.Z },
  // outside the range entirely
  start(24 * 8, uid(), V.C, "/", { cls: "direct" }),
];

let db: PGlite;
const G = (from = FROM, to = TO, filter: Record<string, unknown> = {}, limit = 50) =>
  one<Record<string, any>>(db, "SELECT public.analytics_get_found($1::timestamptz, $2::timestamptz, $3::jsonb, $4) AS x", [from, to, JSON.stringify(filter), limit]);

beforeAll(async () => {
  db = await freshDb();
  await db.exec(sqlOf(R41));
  await db.exec(sqlOf(R41));
  let seq = 0;
  for (const e of EVENTS) {
    await db.query(
      `INSERT INTO public.analytics_events (event_id, at, name, route, props, visitor_id, session_id, seq, source_class, referrer, utm_source, utm_medium, is_bot)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [uid(), at(e.h), e.name, e.route ?? null, JSON.stringify(e.props ?? {}), e.v, e.s ?? null, ++seq, e.cls ?? null, e.ref ?? null, e.us ?? null, e.um ?? null, e.bot ?? false],
    );
  }
}, 120_000);
afterAll(async () => { await db?.close(); });

const byKey = (rows: Array<Record<string, unknown>>, k = "key") => Object.fromEntries(rows.map((r) => [String(r[k]), r]));

describe("who can call it", () => {
  it("only the service role, for every function the migration adds", async () => {
    const r = plain((await db.query<{ f: string; anon: boolean; auth: boolean; svc: boolean }>(`
      SELECT p.oid::regprocedure::text AS f, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon,
             has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth, has_function_privilege('service_role', p.oid, 'EXECUTE') AS svc
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname IN ('analytics_get_found', 'analytics_landing_family', 'analytics_referrer_group', 'analytics_referrer_host')`)).rows);
    expect(r).toHaveLength(4);
    for (const x of r) expect([x.f, x.anon, x.auth, x.svc]).toEqual([x.f, false, false, true]);
  });

  it("starts with the lovable reviewed line and splices one migrationOrder entry", async () => {
    const sql = sqlOf(R41);
    expect(sql.split("\n")[0]).toMatch(/^-- lovable-cron-fallback-reviewed: \S/);
    expect(sql).not.toMatch(/cron\.schedule/);
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const ledger = JSON.parse(readFileSync(resolve(__dirname, "../../../docs/deploy-ledger.json"), "utf8"));
    expect(ledger.migrationOrder["20261231040000"].afterMigrations).toEqual(["20261227100000", "20261228100000"]);
    expect(ledger.absentTolerant["analytics-dashboard:analytics_get_found"]).toMatch(/502/);
  });
});

describe("the families and groups", () => {
  it("names each route the site serves", async () => {
    const cases: Array<[string | null, string]> = [
      ["/", "home"], ["/jobs", "board"], ["/jobs/", "board"], ["/jobs?q=nurse#x", "board"], ["/jobs/posting/greenhouse/acme/1", "posting"], ["/jobs/posting/123", "posting"],
      ["/jobs/company/acme", "company"], ["/companies", "company"], ["/companies/a", "company"], ["/jobs/field/healthcare", "field"],
      ["/jobs/field/healthcare/chicago-il", "field_city"], ["/jobs/in/chicago-il", "city"], ["/jobs/remote", "hub"], ["/jobs/entry-level", "hub"],
      ["/jobs/part-time", "hub"], ["/jobs/second-chance", "hub"], ["/jobs/no-degree", "hub"], ["/ghost-job-index", "study"], ["/entry-level-index", "study"],
      ["/hiring-trends", "study"], ["/pay-transparency", "study"], ["/research/ats-score-benchmarks", "study"], ["/job-alerts", "alert_pages"],
      ["/alerts/confirm", "alert_pages"], ["/pricing", "other"], ["/jobs/field", "other"], [null, "unknown"], ["", "unknown"],
    ];
    for (const [p, f] of cases) expect([p, await one(db, "SELECT public.analytics_landing_family($1) AS x", [p])]).toEqual([p, f]);
  });

  it("puts a widget link and a shared link ahead of the browser's class", async () => {
    const cases: Array<[string | null, string | null, string | null, string]> = [
      ["referral", "partner.org", "widget", "partner"], ["direct", "share", "search_link", "shared_link"], ["organic", null, null, "search"],
      ["ai", null, null, "ai"], ["social", null, null, "social"], ["email", null, null, "email"], ["paid", null, "cpc", "paid"],
      ["referral", null, null, "other_site"], ["direct", null, null, "direct"], [null, null, null, "unknown"],
    ];
    for (const [c, s, m, g] of cases) expect([c, s, m, await one(db, "SELECT public.analytics_referrer_group($1, $2, $3) AS x", [c, s, m])]).toEqual([c, s, m, g]);
    expect(await one(db, "SELECT public.analytics_referrer_host('https://WWW.Google.co.uk/search') AS x")).toBe("google.co.uk");
    expect(await one(db, "SELECT public.analytics_referrer_host(NULL) AS x")).toBeNull();
  });
});

describe("the reader on the fixture", () => {
  it("counts each visit once, and the totals equal the sum of every breakdown", async () => {
    const r = await G();
    // s1, s2, s3, s4, s5, s6: not s0 (began before the range), not s7 (a bot), not the visit after the range.
    expect(r.totals).toEqual({ visits: 6, people: 4, searched: 1, alert_signups: 2, alert_confirmed: 1, shared: 1, applied: 2, signed_up: 0 });
    for (const part of ["by_group", "by_family"]) {
      const rows = r[part] as Array<Record<string, number>>;
      for (const k of ["visits", "searched", "alert_signups", "alert_confirmed", "shared", "applied", "signed_up"]) {
        expect([part, k, rows.reduce((a, x) => a + x[k], 0)]).toEqual([part, k, r.totals[k]]);
      }
    }
    expect((r.by_host as Array<{ visits: number }>).reduce((a, x) => a + x.visits, 0)).toBe(6);
    expect((r.family_by_group as Array<{ visits: number }>).reduce((a, x) => a + x.visits, 0)).toBe(6);
    expect(r.by_group).toHaveLength(10);
    expect(r.by_family).toHaveLength(12);
  });

  it("names each visit's source and landing page from its first session_start", async () => {
    const r = await G();
    const g = byKey(r.by_group), f = byKey(r.by_family);
    expect([g.search.visits, g.ai.visits, g.shared_link.visits, g.partner.visits, g.email.visits, g.direct.visits, g.other_site.visits]).toEqual([2, 1, 1, 1, 1, 0, 0]);
    expect(g.search.label).toBe("Search engines");
    // s1 landed on field × city (its reload from /jobs is not its landing); s4 on /jobs.
    expect([f.field_city.visits, f.city.visits, f.posting.visits, f.board.visits, f.alert_pages.visits, f.hub.visits, f.home.visits]).toEqual([1, 1, 2, 1, 1, 0, 0]);
    expect([f.field_city.searched, f.field_city.alert_signups, f.field_city.alert_confirmed, f.field_city.applied]).toEqual([1, 1, 0, 1]);
    expect([f.city.alert_signups, f.city.alert_confirmed]).toEqual([1, 1]);
    expect([f.posting.shared, f.posting.applied]).toEqual([1, 1]);
    // s4's board load with nothing typed is not a search.
    expect(f.board.searched).toBe(0);
    const hosts = Object.fromEntries((r.by_host as Array<Record<string, unknown>>).map((h) => [`${h.group}:${h.host}`, h.visits]));
    expect(hosts).toEqual({ "search:google.com": 2, "ai:chatgpt.com": 1, "shared_link:(none)": 1, "partner:partner.org": 1, "email:(none)": 1 });
    expect(r.hosts).toBe(5);
    // A share is recorded on postings; no page_share in the window, so every other family says it is not recorded.
    expect([f.posting.shared_recorded, f.field_city.shared_recorded, f.home.shared_recorded]).toEqual([true, false, false]);
    expect(r.shares_recorded).toEqual({ posting_share: true, page_share: false });
  });

  it("gives a confirmation to the latest sign-up before it, once, and counts what it cannot join", async () => {
    const r = await G();
    expect(r.unattributed).toEqual({ searched: 0, alert_signups: 0, shared: 0, applied: 2, signed_up: 0, confirmations: 1, confirmations_joined: 1, unit: "events" });
    expect(r.alert_surfaces).toEqual([{ surface: "board", visits: 1 }, { surface: "lander", visits: 1 }]);
  });

  it("includes the bot only when asked, and filters like the rest of the dashboard", async () => {
    const all = await G(FROM, TO, { humans_only: false });
    expect(all.totals.visits).toBe(7);
    expect(byKey(all.by_family).home.applied).toBe(1);
    expect(all.basis.humans).toBe("bots included");
    const organic = await G(FROM, TO, { source: "organic" });
    // The filter is read on each visit's first session_start: s1 and s6 (s0 began before the range).
    // Their later events carry no class of their own here, and s6's confirmation was made in an
    // email visit (s5): each still counts with its visit.
    expect(organic.totals).toEqual({ visits: 2, people: 1, searched: 1, alert_signups: 2, alert_confirmed: 1, shared: 0, applied: 1, signed_up: 0 });
    expect(organic.segmented).toBe(true);
    // Lone events have no visit to read the filter on: their own row is read, and these carry no class.
    expect(organic.unattributed.applied).toBe(0);
    const email = await G(FROM, TO, { source: "email" });
    expect([email.totals.visits, email.totals.alert_confirmed]).toEqual([1, 0]);
  });

  it("answers a range with no visit as zeros, never as missing", async () => {
    const r = await G("2026-11-01T00:00:00Z", "2026-11-02T00:00:00Z");
    expect(r.totals).toEqual({ visits: 0, people: 0, searched: 0, alert_signups: 0, alert_confirmed: 0, shared: 0, applied: 0, signed_up: 0 });
    expect(r.by_family.every((x: { visits: number }) => x.visits === 0)).toBe(true);
    expect(r.by_host).toEqual([]);
  });

  it("caps the host list but not the count of hosts", async () => {
    const r = await G(FROM, TO, {}, 2);
    expect(r.by_host).toHaveLength(2);
    expect(r.by_host[0]).toMatchObject({ group: "search", host: "google.com", visits: 2 });
    expect(r.hosts).toBe(5);
  });

  it("refuses a range that ends before it starts", async () => {
    await expect(G(TO, FROM)).rejects.toThrow(/p_from must be before p_to/);
  });
});

describe("the weekly report's SQL-editor query", () => {
  it("runs read-only and answers the totals, every source and every landing page for three windows", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const sql = readFileSync(resolve(__dirname, "../../../scripts/get-found-weekly-report.sql"), "utf8");
    await db.exec("BEGIN READ ONLY");
    try {
      const r = plain((await db.query<{ window: string; row: string; visits: number }>(sql)).rows);
      expect(r).toHaveLength(3 * (1 + 10 + 12));
      expect(r.map((x) => x.window).filter((w, i, a) => a.indexOf(w) === i)).toEqual(["last 7 days", "the 7 before", "last 28 days"]);
      expect(r[0].row).toBe("Totals");
      expect(r[1].row).toBe("Source: Search engines");
    } finally {
      await db.exec("ROLLBACK");
    }
  });
});

describe("the alerts table beside the visits", () => {
  it("says the table cannot be read when it lacks the columns, then counts its rows by the page they were made on", async () => {
    expect((await G()).alerts_table).toEqual({ available: false, reason: "public.job_alerts lacks created_at, confirmed_at, page or ip_hash" });
    await db.exec(`ALTER TABLE public.job_alerts ADD COLUMN page text, ADD COLUMN confirmed_at timestamptz, ADD COLUMN ip_hash text;
      INSERT INTO public.job_alerts (email, status, created_at, page, confirmed_at, ip_hash) VALUES
        ('e@example.com', 'confirmed', '${at(2)}', '/jobs', '${at(3)}', 'agent:claude'),
        ('f@example.com', 'pending', '2026-10-01T00:00:00Z', '/jobs', NULL, NULL);
      INSERT INTO public.job_alerts (email, status, created_at, page, confirmed_at) VALUES
        ('a@example.com', 'confirmed', '${at(1.3)}', '/jobs/field/healthcare/chicago-il?x=1', '${at(4.1)}'),
        ('b@example.com', 'pending', '${at(3.1)}', '/jobs/in/chicago-il', NULL),
        ('c@example.com', 'confirmed', '2026-11-20T00:00:00Z', '/jobs', '${at(2)}'),
        ('d@example.com', 'pending', '${at(5)}', NULL, NULL);`);
    const t = (await G()).alerts_table;
    expect([t.available, t.filters_apply, t.created, t.created_then_confirmed, t.confirmed_in_range, t.agent_created]).toEqual([true, false, 3, 1, 2, 1]);
    expect(byKey(t.by_page_family, "family")).toEqual({
      field_city: { family: "field_city", created: 1, created_then_confirmed: 1 },
      city: { family: "city", created: 1, created_then_confirmed: 0 },
      unknown: { family: "unknown", created: 1, created_then_confirmed: 0 },
    });
  });
});
