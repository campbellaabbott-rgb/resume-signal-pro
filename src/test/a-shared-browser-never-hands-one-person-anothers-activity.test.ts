// @vitest-environment node
/**
 * A SHARED BROWSER NEVER HANDS ONE PERSON ANOTHER'S ACTIVITY (accounts-tools
 * round 3, R4-04 from the analytics dashboard round 4, 2026-12-30).
 *
 * WHAT WAS WRONG. account_my_activity (20261229110000), the "Download all my
 * data" export (get-account-data) and account_erase_personal_data
 * (20261229100000) each read, or erased, every signed-out row (user_id IS
 * NULL) of every browser whose analytics_visitors row named the account. A
 * browser is often a shared computer: a library, a job centre, a family
 * laptop. Person X searches there signed out; later member Y signs in on the
 * same computer, so the browser row names Y. Y's "My activity" and Y's file
 * then showed X's searches, and Y's account delete erased X's history.
 *
 * WHAT HOLDS NOW. All three read and erase by user_id only. The analytics
 * stitch (20261228100000, analytics round 4) puts a member's own same-visit
 * signed-out start on their user_id, so nothing of Y's is lost; the rows here
 * are written as that stitch leaves them. A browser row naming the account is
 * unlinked (user_id NULL) on delete, never deleted. Run in pglite on the real
 * analytics migration, every eraser in order and the reader; the export
 * against the shipped get-account-data with its database faked.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { STAND_INS, migrationSql } from "./analytics-1227/db";
import { ERASERS, ERASER_STAND_INS, MIGRATIONS_DIR } from "./accounts-r3/eraser-stand-ins";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const READER = readFileSync(resolve(MIGRATIONS_DIR, "20261229110000_a_member_reads_their_own_activity_record.sql"), "utf8");
const AUTH_UID = `CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;`;

const Y = "00000000-0000-4000-8000-0000000c3001";
const LIBRARY_PC = "00000000-0000-4000-8000-0000000c3b01";
const X_VISIT = "00000000-0000-4000-8000-0000000c3501";
const Y_VISIT = "00000000-0000-4000-8000-0000000c3502";
const LATER_VISIT = "00000000-0000-4000-8000-0000000c3503";

type Ev = { event_id: string; at: string; name: string; route: string; visitor_id: string; session_id: string; user_id: string | null; props: Record<string, unknown> };
let n = 0;
const ev = (session: string, user: string | null, name: string, minutesAgo: number, props: Record<string, unknown> = {}): Ev => ({
  event_id: `00000000-0000-4000-8000-0000000c${(++n).toString(16).padStart(4, "0")}`,
  at: new Date(Date.UTC(2026, 11, 29, 15) - minutesAgo * 60_000).toISOString(),
  name, route: "/jobs", visitor_id: LIBRARY_PC, session_id: session, user_id: user, props,
});

/**
 * The library computer, as the round-4 stitch leaves it:
 *   - X, who has no account, searches signed out in the morning;
 *   - Y sits down in the afternoon, searches signed out, then signs in: that
 *     same visit's signed-out search is stitched onto Y;
 *   - Y signs out; the next person browses signed out.
 * The browser row names Y (the last member to sign in on it).
 */
const X_ROWS = [
  ev(X_VISIT, null, "board_search", 300, { q: "warehouse night shift", location: "Leeds", kind: "search", results: 12 }),
  ev(X_VISIT, null, "page_view", 295),
];
const Y_ROWS = [
  ev(Y_VISIT, Y, "board_search", 60, { q: "care assistant", location: "York", kind: "search", results: 40 }),
  ev(Y_VISIT, Y, "sign_in", 58),
  ev(Y_VISIT, Y, "job_saved", 50),
];
const LATER_ROWS = [ev(LATER_VISIT, null, "board_search", 20, { q: "forklift licence", kind: "search", results: 3 })];
const BROWSER_ROW = {
  visitor_id: LIBRARY_PC, user_id: Y, device: "desktop", browser: "Chrome", os: "Windows", country: "GB",
  first_touch: { referrer: "council-jobs-page" }, last_touch: { referrer: "search" }, events: 6,
};
const NOT_YS = ["warehouse", "forklift", "council-jobs-page"];

describe("in the database: My activity and the account delete", () => {
  let pg: PGlite;
  const insertAll = async () => {
    await pg.exec("DELETE FROM public.analytics_events WHERE true; DELETE FROM public.analytics_visitors WHERE true; DELETE FROM public.analytics_daily_actors WHERE true;");
    for (const e of [...X_ROWS, ...Y_ROWS, ...LATER_ROWS]) {
      await pg.query(
        "INSERT INTO public.analytics_events (event_id, at, name, route, visitor_id, session_id, user_id, props) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)",
        [e.event_id, e.at, e.name, e.route, e.visitor_id, e.session_id, e.user_id, JSON.stringify(e.props)],
      );
    }
    await pg.query(
      "INSERT INTO public.analytics_visitors (visitor_id, user_id, device, browser, os, country, first_touch, last_touch, events) VALUES ($1, $2, 'desktop', 'Chrome', 'Windows', 'GB', $3::jsonb, $4::jsonb, 6)",
      [LIBRARY_PC, Y, JSON.stringify(BROWSER_ROW.first_touch), JSON.stringify(BROWSER_ROW.last_touch)],
    );
    // The per-actor rollup of that day: X's and the next person's rows are the browser's, Y's is Y's.
    await pg.query("INSERT INTO public.analytics_daily_actors (day, visitor_id, user_id) VALUES ('2026-12-29', $1, NULL), ('2026-12-29', $1, $2)", [LIBRARY_PC, Y]);
  };
  const as = (user: string | null) => pg.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [user ?? ""]);
  const count = async (where: string, params: unknown[] = []) =>
    (await pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${where}`, params)).rows[0].n;

  beforeAll(async () => {
    pg = new PGlite();
    await pg.exec(STAND_INS);
    await pg.exec(AUTH_UID);
    await pg.exec(ERASER_STAND_INS);
    await pg.exec(migrationSql());
    for (const f of ERASERS) await pg.exec(readFileSync(resolve(MIGRATIONS_DIR, f), "utf8"));
    await pg.exec(READER);
  }, 180_000);
  afterAll(async () => { try { await pg.close(); } catch { /* best effort */ } });
  beforeEach(insertAll);

  it("Y's My activity holds Y's three rows and none of X's or the next person's", async () => {
    await as(Y);
    const r = (await pg.query<{ r: Record<string, any> }>("SELECT public.account_my_activity(200) AS r")).rows[0].r;
    expect(r.total).toBe(3);
    expect(r.searches.map((s: { q: string }) => s.q)).toEqual(["care assistant"]);
    expect(r.recent.map((e: { name: string }) => e.name).sort()).toEqual(["board_search", "job_saved", "sign_in"]);
    for (const word of NOT_YS) expect(JSON.stringify(r)).not.toContain(word);
    // The browser itself is listed (it is the one Y signed in on), with no visit history in it.
    expect(r.browsers).toEqual([expect.objectContaining({ device: "desktop", browser: "Chrome" })]);
  });

  it("deleting Y's account erases Y's rows only: X's and the next person's stay, and the browser row stays naming nobody", async () => {
    const out = (await pg.query<{ r: Record<string, unknown> }>(
      "SELECT public.account_erase_personal_data($1, 'y@example.com', false) AS r", [Y])).rows[0].r;
    expect(out).toMatchObject({ analytics_events_deleted: 3, analytics_visitors_unlinked: 1, analytics_actor_days_deleted: 1 });
    expect(await count("public.analytics_events WHERE user_id = $1", [Y])).toBe(0);
    const left = (await pg.query<{ id: string }>("SELECT event_id::text AS id FROM public.analytics_events ORDER BY at")).rows.map((r) => r.id);
    expect(left).toEqual([...X_ROWS, ...LATER_ROWS].map((e) => e.event_id));
    expect(await count("public.analytics_visitors WHERE visitor_id = $1 AND user_id IS NULL", [LIBRARY_PC])).toBe(1);
    expect(await count("public.analytics_daily_actors WHERE user_id IS NULL AND visitor_id = $1", [LIBRARY_PC])).toBe(1);
  });

  it("after Y's delete, Y's id reads an empty record, and the next member on that computer inherits nothing of Y's", async () => {
    await pg.query("SELECT public.account_erase_personal_data($1, 'y@example.com', false)", [Y]);
    await as(Y);
    const r = (await pg.query<{ r: Record<string, any> }>("SELECT public.account_my_activity() AS r")).rows[0].r;
    expect(r).toMatchObject({ total: 0, browsers: [] });
  });

  it("a member who never signed in on the computer reads nothing of it", async () => {
    await as("00000000-0000-4000-8000-0000000c30ff");
    const r = (await pg.query<{ r: Record<string, any> }>("SELECT public.account_my_activity() AS r")).rows[0].r;
    expect(r).toMatchObject({ total: 0, searches: [], recent: [], browsers: [] });
  });
});

describe("in Download all my data", () => {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const SESSION = `${b64({ alg: "none" })}.${b64({ sub: Y, role: "authenticated", aud: "authenticated", amr: [{ method: "password", timestamp: 1 }] })}.sig`;
  let handler: EdgeHandler;
  let db: FakeDb;
  const selected: Array<{ table: string; cols: string }> = [];
  const filters: Array<{ table: string; op: string; col: string; val: unknown }> = [];

  beforeAll(async () => {
    const env: Record<string, string> = { SUPABASE_URL: "https://harness.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service" };
    const g = globalThis as Record<string, unknown>;
    g.Deno = { env: { get: (k: string) => env[k] }, serve: (h: unknown) => { g.__edgeHandler = h; } };
    g.__sharedBrowserExport = () => ({
      // Like PostgREST: a column list answers only those columns; a range answers that slice.
      from: (t: string) => {
        const q = db.from(t) as unknown as Record<string, any> & PromiseLike<{ data: unknown; error: unknown }>;
        let cols = "*";
        const select = q.select.bind(q);
        q.select = (c?: string) => { cols = c ?? "*"; selected.push({ table: t, cols }); select(c); return q; };
        for (const op of ["eq", "is", "in"] as const) {
          const f = q[op].bind(q);
          q[op] = (col: string, val: unknown) => { filters.push({ table: t, op, col, val }); f(col, val); return q; };
        }
        const project = (r: { data: unknown; error: unknown }) => {
          if (!Array.isArray(r.data) || cols.trim() === "*") return r;
          const keep = cols.split(",").map((c) => c.trim());
          return { ...r, data: r.data.map((row: Record<string, unknown>) => Object.fromEntries(keep.filter((k) => k in row).map((k) => [k, row[k]]))) };
        };
        q.range = (a: number, b: number) => ({
          then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve(q).then(project).then(
            (r) => ({ ...r, data: Array.isArray(r.data) ? r.data.slice(a, b + 1) : r.data }),
          ).then(ok, no),
        });
        return q;
      },
      rpc: (name: string, a: Record<string, unknown>) => db.rpc(name, a),
      auth: {
        getUser: async (token: string) => (token === SESSION
          ? { data: { user: { id: Y, email: "y@example.com", identities: [] } }, error: null }
          : { data: { user: null }, error: { message: "no" } }),
        admin: { signOut: async () => ({ error: null }), updateUserById: async () => ({ error: null }) },
      },
    });
    handler = await loadEdgeHandler("get-account-data", {
      "https://esm.sh/@supabase/supabase-js@2": "export function createClient(...a) { return globalThis.__sharedBrowserExport(...a); }",
    });
  }, 120_000);

  beforeEach(() => {
    db = new FakeDb();
    selected.length = 0;
    filters.length = 0;
    db.rpcs.scan_credit_balance = () => ({ data: 0, error: null });
    db.rows("analytics_visitors").push({ ...BROWSER_ROW });
    db.rows("analytics_events").push(...[...X_ROWS, ...Y_ROWS, ...LATER_ROWS].map((e) => ({ ...e })));
  });

  const exportAs = async () => {
    const res = await handler(new Request("https://harness.supabase.co/functions/v1/get-account-data", {
      method: "POST", headers: { authorization: `Bearer ${SESSION}`, "content-type": "application/json" }, body: JSON.stringify({ action: "export" }),
    }));
    const text = await res.text();
    return { status: res.status, text, s: (JSON.parse(text) as { serverRecords: Record<string, any> }).serverRecords };
  };

  it("Y's file holds Y's three events, newest first, and not one of X's or the next person's", async () => {
    const { status, text, s } = await exportAs();
    expect(status).toBe(200);
    expect((s.activityEvents as Array<{ event_id: string }>).map((e) => e.event_id)).toEqual([...Y_ROWS].reverse().map((e) => e.event_id));
    for (const word of NOT_YS) expect(text).not.toContain(word);
  });

  it("never asks for a browser's events at all: every events read is by Y's user id", async () => {
    await exportAs();
    const eventFilters = filters.filter((x) => x.table === "analytics_events");
    expect(eventFilters.length).toBeGreaterThan(0);
    expect(eventFilters.every((x) => x.op === "eq" && x.col === "user_id" && x.val === Y)).toBe(true);
  });

  it("lists the browser by what it is, without the visit history every person on it made", async () => {
    const { s } = await exportAs();
    expect(s.activityBrowsers).toHaveLength(1);
    const row = s.activityBrowsers[0] as Record<string, unknown>;
    expect(row).toMatchObject({ visitor_id: LIBRARY_PC, device: "desktop", browser: "Chrome", os: "Windows", country: "GB" });
    expect(row).not.toHaveProperty("first_touch");
    expect(row).not.toHaveProperty("last_touch");
    expect(row).not.toHaveProperty("events");
    expect(selected.find((x) => x.table === "analytics_visitors")?.cols).not.toMatch(/\*|touch|events/);
  });
});
