/**
 * A SHARED BROWSER NEVER HANDS ONE PERSON'S SEARCHES TO THE NEXT (analytics
 * round 4, from the accounts round-2 review).
 *
 * The stitch used to give every earlier signed-out row of a browser to
 * whoever signed in next on it, with no time or visit limit: on a library or
 * job-centre computer, X's searches showed up in Y's "My activity" and went
 * with Y's account delete. Now, within one visit (session_id) on one
 * browser, the signed-out rows go to the visit's first member, and only those
 * from before the visit's first sign_out or first row of a different member.
 * A row that names a member is never touched. Also: track-event trusts a token's member
 * for one minute, not five, so a deleted account stops being recorded sooner.
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { freshDb, ingest, rows } from "./db";
import { makeHandler, MEMBER_CACHE_MS, MinuteLimiter, type RpcResult } from "../../../supabase/functions/track-event/handler";

const VID = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER_VID = "aaaaaaaa-0000-4000-8000-000000000002";
const S1 = "bbbbbbbb-0000-4000-8000-000000000001"; // X's visit
const S2 = "bbbbbbbb-0000-4000-8000-000000000002"; // Y's visit, later
const X = "cccccccc-0000-4000-8000-00000000000a";
const Y = "cccccccc-0000-4000-8000-00000000000b";
const Z = "cccccccc-0000-4000-8000-00000000000c";
const T0 = Date.parse("2026-12-29T15:00:00Z");
let n = 0;
const at = (min: number) => new Date(T0 + min * 60_000).toISOString();
const ev = (name: string, min: number, session: string, user: string | null, visitor = VID) => ({
  event_id: `dddddddd-0000-4000-8000-${String(++n).padStart(12, "0")}`, at: at(min), name, visitor_id: visitor,
  session_id: session, user_id: user, consent: "automatic", props: {},
});

let db: PGlite;
const owners = async () => Object.fromEntries((await rows<{ event_id: string; user_id: string | null }>(db,
  "SELECT event_id::text, user_id::text FROM public.analytics_events")).map((r) => [r.event_id, r.user_id]));

beforeEach(async () => { db = await freshDb(); });

describe("the stitch on a shared browser", () => {
  it("X searches signed out; Y signs in on the same browser in a new visit: Y gets none of X's rows", async () => {
    const xs = [ev("board_search", 0, S1, null), ev("result_click", 1, S1, null), ev("page_view", 2, S1, null)];
    for (const e of xs) await ingest(db, [e]);
    const y = [ev("identify", 40, S2, Y), ev("sign_in", 40, S2, Y)];
    await ingest(db, y);
    const o = await owners();
    for (const e of xs) expect(o[e.event_id], e.name).toBeNull();
    for (const e of y) expect(o[e.event_id]).toBe(Y);
    // A second, later batch of Y's does not reach back into X's visit either.
    await ingest(db, [ev("board_search", 45, S2, Y)]);
    for (const e of xs) expect((await owners())[e.event_id]).toBeNull();
  });

  it("the same-visit sign-up funnel still stitches: signed-out search → sign_up in one visit joins the member", async () => {
    const before = [ev("session_start", 0, S2, null), ev("board_search", 1, S2, null), ev("job_detail_view", 2, S2, null)];
    for (const e of before) await ingest(db, [e]);
    await ingest(db, [ev("identify", 5, S2, Y), ev("sign_up", 5, S2, Y)]);
    const o = await owners();
    for (const e of before) expect(o[e.event_id], e.name).toBe(Y);
    // A signed-out row of this visit that arrives late (an earlier batch, sent after) joins on Y's next batch.
    const late = ev("page_leave", 3, S2, null);
    await ingest(db, [late]);
    expect((await owners())[late.event_id]).toBeNull();
    await ingest(db, [ev("page_view", 7, S2, Y)]);
    expect((await owners())[late.event_id]).toBe(Y);
  });

  it("within one visit, only the first member takes the signed-out start; nothing after a member's row moves", async () => {
    // Signed out, then Z signs in, searches, signs out; X searches signed out; then Y signs in, all one visit.
    const beforeZ = ev("board_search", -1, S2, null);
    const z = [ev("board_search", 0, S2, Z), ev("sign_out", 2, S2, Z)];
    const xAfterZ = ev("board_search", 4, S2, null);
    await ingest(db, [beforeZ]);
    await ingest(db, z);
    await ingest(db, [xAfterZ]);
    const y = ev("identify", 10, S2, Y);
    await ingest(db, [y]);
    const o = await owners();
    expect(o[beforeZ.event_id]).toBe(Z); // the visit's signed-out start, before its first member
    expect(o[z[0].event_id]).toBe(Z);
    expect(o[z[1].event_id]).toBe(Z);
    expect(o[xAfterZ.event_id]).toBeNull(); // after Z signed out: neither Z's nor Y's
    expect(o[y.event_id]).toBe(Y);
    // Y signs out; W searches; Y signs in again: W's row stays signed out.
    await ingest(db, [ev("sign_out", 12, S2, Y)]);
    const w = ev("board_search", 14, S2, null);
    await ingest(db, [w]);
    await ingest(db, [ev("identify", 16, S2, Y)]);
    expect((await owners())[w.event_id]).toBeNull();
  });

  it("a sign-out before the visit's first stored member row: the next member takes nothing from before it", async () => {
    // X's last rows were queued and sent after X signed out, so they carry no member (a batch takes the token at send time).
    const xRows = [ev("page_view", 0, S2, null), ev("click", 1, S2, null), ev("sign_out", 2, S2, null)];
    await ingest(db, xRows);
    const yBefore = ev("board_search", 4, S2, null);
    await ingest(db, [yBefore]);
    await ingest(db, [ev("identify", 6, S2, Y)]);
    const o = await owners();
    for (const e of xRows) expect(o[e.event_id], e.name).toBeNull();
    expect(o[yBefore.event_id]).toBeNull();
  });

  it("rows that already name another member are never re-assigned, and another browser is never touched", async () => {
    const xs = [ev("board_search", 0, S2, X), ev("page_view", 1, S2, X)];
    const elsewhere = ev("board_search", 2, S2, null, OTHER_VID);
    await ingest(db, xs);
    await ingest(db, [elsewhere]);
    await ingest(db, [ev("identify", 5, S2, Y)]);
    const o = await owners();
    for (const e of xs) expect(o[e.event_id]).toBe(X);
    expect(o[elsewhere.event_id]).toBeNull();
  });

  it("a batch with no visit id stitches nothing", async () => {
    const x = ev("board_search", 0, S2, null);
    await ingest(db, [x]);
    await ingest(db, [{ ...ev("identify", 5, S2, Y), session_id: null }]);
    expect((await owners())[x.event_id]).toBeNull();
  });

  it("the indexes the account eraser relies on exist, by the accounts branch's names and definitions", async () => {
    const ix = Object.fromEntries((await rows<{ indexname: string; indexdef: string }>(db,
      "SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'analytics_daily_actors'")).map((r) => [r.indexname, r.indexdef]));
    expect(ix.analytics_daily_actors_user).toMatch(/\(user_id\) WHERE \(user_id IS NOT NULL\)/);
    expect(ix.analytics_daily_actors_visitor).toMatch(/\(visitor_id\) WHERE \(\(user_id IS NULL\) AND \(visitor_id IS NOT NULL\)\)/);
  });
});

describe("track-event's member cache", () => {
  it("asks again about a token after MEMBER_CACHE_MS (one minute), so a deleted account stops being recorded", async () => {
    expect(MEMBER_CACHE_MS).toBe(60_000);
    let clock = T0;
    let alive = true;
    let lookups = 0;
    const seen: Array<unknown> = [];
    const rpc = async (fn: string, args: Record<string, unknown>): Promise<RpcResult> => {
      if (fn === "analytics_ingest") for (const r of args.p_events as Array<{ user_id: unknown }>) seen.push(r.user_id);
      return { data: { recorded: 1, duplicate: 0, limited: 0 }, error: null };
    };
    const handle = makeHandler({ rpc, userOf: async () => { lookups++; return alive ? Y : null; }, bucketOf: async () => "h", now: () => clock }, new MinuteLimiter());
    const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
    const token = `${b64({ alg: "HS256" })}.${b64({ sub: Y, role: "authenticated", aud: "authenticated", exp: Math.floor(T0 / 1000) + 3600 })}.sig`;
    let k = 0;
    const post = () => handle(new Request("https://x.test/functions/v1/track-event", {
      method: "POST", headers: { authorization: `Bearer ${token}`, "cf-connecting-ip": "64.1.2.3", "user-agent": "Mozilla/5.0 (Macintosh) Chrome/131.0" },
      body: JSON.stringify({ v: 1, ctx: { visitorId: VID, sessionId: S2, consent: "automatic", sentAt: clock },
        events: [{ id: `eeeeeeee-0000-4000-8000-${String(++k).padStart(12, "0")}`, name: "page_view", at: clock - 1000, route: "/jobs" }] }),
    }));
    expect((await post()).status).toBe(200);
    alive = false; // the account is deleted
    clock += MEMBER_CACHE_MS - 1;
    await post();
    clock += 2;
    await post();
    expect(lookups).toBe(2);
    expect(seen).toEqual([Y, Y, null]);
  });
});
