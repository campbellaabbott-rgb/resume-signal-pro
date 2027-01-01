// @vitest-environment node
/**
 * MY ACTIVITY READS ONLY THE MEMBER'S OWN RECORD (accounts-tools round 2,
 * F23; migration 20261229110000).
 *
 * account_my_activity is a definer, so it can read the service-role-only
 * analytics tables; what keeps it safe is that every row it reads is filtered
 * by auth.uid() and no argument names an account. Run in pglite from
 * Supabase's default grants, on the real analytics migration with rows
 * written by its own analytics_ingest (stitching included), and an auth.uid()
 * stand-in that reads the request's claim as PostgREST sets it.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { STAND_INS, migrationSql } from "./analytics-1227/db";
import { SUPABASE_DEFAULTS } from "./helpers/supabase-defaults";
import { parseMyActivity } from "@/lib/my-activity";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const READER = readFileSync(resolve(__dirname, "../../supabase/migrations/20261229110000_a_member_reads_their_own_activity_record.sql"), "utf8");
const AUTH_UID = `CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;`;

const A = "00000000-0000-4000-8000-0000000ad001";
const B = "00000000-0000-4000-8000-0000000ad002";
const A_BROWSER = "00000000-0000-4000-8000-0000000bd001";
const B_BROWSER = "00000000-0000-4000-8000-0000000bd002";
let pg: PGlite;
let n = 0;
const ev = (visitor: string, user: string | null, name: string, props: Record<string, unknown> = {}, minutesAgo = 100 - n) => ({
  event_id: `00000000-0000-4000-8000-${(++n).toString(16).padStart(12, "0")}`,
  at: new Date(Date.now() - minutesAgo * 60_000).toISOString(), name, route: "/jobs", element: name === "click" ? "save-button" : null,
  visitor_id: visitor, user_id: user, props,
});
const ingest = (rows: unknown[]) => pg.query("SELECT public.analytics_ingest($1::jsonb, 'b', 100000)", [JSON.stringify(rows)]);
const as = async (user: string | null) => pg.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [user ?? ""]);
const read = async (limit?: number) =>
  (await pg.query<{ r: Record<string, any> }>(limit === undefined ? "SELECT public.account_my_activity() AS r" : "SELECT public.account_my_activity($1) AS r", limit === undefined ? [] : [limit])).rows[0].r;

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(STAND_INS);
  await pg.exec(AUTH_UID);
  await pg.exec(migrationSql());
  await pg.exec(READER);
  await pg.exec(READER);
  // A searches signed out, then signs in (the search is stitched to A), clicks, and leaves a signed-out view.
  await ingest([ev(A_BROWSER, null, "board_search", { q: "nurse", location: "Austin", kind: "search", results: 37 })]);
  await ingest([ev(A_BROWSER, A, "page_view"), ev(A_BROWSER, A, "click")]);
  await ingest([ev(A_BROWSER, null, "page_view")]);
  // A board load with nothing typed is not a search the member ran.
  await ingest([ev(A_BROWSER, A, "board_search", { q: "", kind: "browse", results: 20 })]);
  // B's record, on B's own browser.
  await ingest([ev(B_BROWSER, B, "board_search", { q: "desinger", kind: "search", results: 0 }), ev(B_BROWSER, B, "page_view")]);
}, 180_000);
afterAll(async () => { try { await pg.close(); } catch { /* best effort */ } });

describe("account_my_activity", () => {
  it("answers A's events, by user id only, and none of B's (round 3, R4-04)", async () => {
    await as(A);
    const r = await read();
    expect(r.available).toBe(true);
    // This file's ingest (20261227100000's stitch) hands every earlier
    // signed-out row of the browser to A at A's next signed-in batch, so all
    // five carry A's id; what decides is the id alone. A row still signed out
    // is never read: a-shared-browser-never-hands-one-person-anothers-activity.
    expect(r.total).toBe(5);
    expect(r.searches.map((s: { q: string }) => s.q)).toEqual(["nurse"]);
    expect(r.searches[0]).toMatchObject({ location: "Austin", results: 37 });
    expect(JSON.stringify(r)).not.toContain("desinger");
    expect(r.by_name).toEqual(expect.arrayContaining([{ name: "page_view", n: 2 }, { name: "board_search", n: 2 }, { name: "click", n: 1 }]));
    expect(r.recent).toHaveLength(5);
    expect(r.recent[0].at >= r.recent[4].at).toBe(true);
    expect(r.browsers).toHaveLength(1);
    // What the card reads of it.
    const parsed = parseMyActivity(r)!;
    expect(parsed.total).toBe(5);
    expect(parsed.recent.find((e) => e.name === "click")?.element).toBe("save-button");
  });

  it("B reads B's own record, and the limit bounds the newest list (1 to 200)", async () => {
    await as(B);
    const r = await read(1);
    expect(r.total).toBe(2);
    expect(r.recent).toHaveLength(1);
    expect(r.searches.map((s: { q: string }) => s.q)).toEqual(["desinger"]);
    expect((await read(100000)).recent).toHaveLength(2);
  });

  it("a member with no record reads an empty one", async () => {
    await as("00000000-0000-4000-8000-0000000ad0ff");
    expect(await read()).toMatchObject({ available: true, total: 0, by_name: [], searches: [], recent: [], browsers: [] });
  });

  it("a caller with no session is refused", async () => {
    await as(null);
    await expect(read()).rejects.toThrow(/sign in to read your activity/);
  });

  it("is a definer with a fixed search_path, closed to anon, open to signed-in members", async () => {
    const { rows } = await pg.query<{ d: boolean; a: boolean; u: boolean; cfg: string[] }>(
      `SELECT p.prosecdef AS d, has_function_privilege('anon', p.oid, 'EXECUTE') AS a,
              has_function_privilege('authenticated', p.oid, 'EXECUTE') AS u, p.proconfig AS cfg
         FROM pg_proc p WHERE p.oid = 'public.account_my_activity(integer)'::regprocedure`);
    expect(rows[0]).toMatchObject({ d: true, a: false, u: true });
    expect(rows[0].cfg.some((c) => c.startsWith("search_path="))).toBe(true);
  });

  it("before the analytics tables exist it answers 'not available', never an empty record", async () => {
    const bare = new PGlite();
    try {
      await bare.exec(`${SUPABASE_DEFAULTS} CREATE SCHEMA auth; ${AUTH_UID}`);
      await bare.exec(READER);
      await bare.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [A]);
      const r = (await bare.query<{ r: unknown }>("SELECT public.account_my_activity() AS r")).rows[0].r;
      expect(r).toEqual({ available: false });
      expect(parseMyActivity(r)).toBeNull();
    } finally {
      await bare.close();
    }
  });
});
