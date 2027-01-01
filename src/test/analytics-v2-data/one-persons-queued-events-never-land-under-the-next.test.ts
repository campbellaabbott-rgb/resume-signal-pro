/**
 * ONE PERSON'S QUEUED EVENTS NEVER LAND UNDER THE NEXT (analytics round 5,
 * round-4 review HIGH-1).
 *
 * The page's queue waits in localStorage when a send fails (offline, a
 * beacon nobody answered, the retry backoff, a 429 at a shared library
 * address). It used to send every batch with the token signed in AT SEND
 * TIME, and a batch could mix members: X's unsent events (signed in or
 * signed out) were stored under Y when Y signed in later on the same browser.
 *
 * Now each event carries the member signed in when it was recorded (`mem`);
 * a batch holds one member's events; it carries a token only when its member
 * is still the one signed in; otherwise it goes with no token and every event
 * marked `unclaimed`, which the server stores with no member and the stitch
 * never moves. sign_out is recorded under the member who signed out and sent
 * unclaimed (their session has ended when the page hears of it).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { freshDb, rows } from "./db";
import { makeHandler, MinuteLimiter } from "../../../supabase/functions/track-event/handler";
import {
  AUTH_WAIT_MS, QUEUE_KEY, __queueForTests, __resetForTests, __setTransportForTests, drain, flush, setMember, track, type Transport,
} from "@/lib/analytics/core";
import { noteAuth } from "@/lib/analytics/identity";
import { resetConsentMemory, setConsentRegion } from "@/lib/consent";

const X = "cccccccc-0000-4000-8000-00000000000a";
const Y = "cccccccc-0000-4000-8000-00000000000b";
const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
/** A token shaped like a website session's: the handler reads role, exp and sub before asking who it is. */
const jwt = (sub: string) => `${b64({ alg: "HS256" })}.${b64({ role: "authenticated", sub, exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
const TX = jwt(X);
const TY = jwt(Y);
const WHO: Record<string, string> = { [TX]: X, [TY]: Y };

interface Sent { token: string | null; beacon: boolean; ctxToken: unknown; events: Array<{ id: string; name: string; props: Record<string, unknown> }> }
let sent: Sent[] = [];
let online = true;
let status = 200;
const capture: Transport = async (_url, body, o) => {
  if (!online) throw new TypeError("Failed to fetch");
  const b = JSON.parse(body) as { ctx: { token?: unknown }; events: Sent["events"] };
  sent.push({ token: o.token, beacon: o.beacon, ctxToken: b.ctx.token, events: b.events });
  return status;
};

const idsOf = (names: string[]) => __queueForTests().filter((e) => names.includes(e.name)).map((e) => e.id);
const batchOf = (id: string) => sent.filter((s) => s.events.some((e) => e.id === id));
const tokenOf = (id: string) => { const b = batchOf(id); return b.length ? b[b.length - 1].token : "never sent"; };
const unclaimedOf = (id: string) => batchOf(id).at(-1)?.events.find((e) => e.id === id)?.props.unclaimed === true;
function signIn(id: string, token: string) {
  noteAuth("SIGNED_IN", { id, created_at: "2020-01-01T00:00:00Z", app_metadata: { provider: "email" } }, token);
}
function signOut() { noteAuth("SIGNED_OUT", null, null); }
/** Back online, past the retry backoff (RETRY_MAX_MS): the clock jumps ten minutes, inside one visit. */
function backOnline() {
  online = true;
  const t0 = Date.now();
  vi.spyOn(Date, "now").mockImplementation(() => t0 + 10 * 60_000);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetConsentMemory();
  setConsentRegion("automatic");
  __resetForTests();
  sent = [];
  online = true;
  status = 200;
  __setTransportForTests(capture, true);
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); __setTransportForTests(null, false); });

describe("the page's queue: one member per batch, never the next person's token", () => {
  it("offline: X's signed-in events and X's sign_out are sent with no token after Y signs in, and marked unclaimed", async () => {
    online = false;
    signIn(X, TX);
    track("board_search", { props: { q: "x's search" } });
    track("click");
    signOut();
    const xIds = __queueForTests().map((e) => e.id); // identify, sign_in, board_search, click, sign_out
    expect(__queueForTests().map((e) => e.name)).toEqual(["identify", "sign_in", "board_search", "click", "sign_out"]);
    await drain();
    signIn(Y, TY);
    track("board_search", { props: { q: "y's search" } });
    const yIds = __queueForTests().filter((e) => !xIds.includes(e.id)).map((e) => e.id);
    backOnline();
    await drain();
    expect(__queueForTests()).toHaveLength(0);
    for (const id of xIds) {
      expect(tokenOf(id), id).toBeNull();
      expect(unclaimedOf(id), id).toBe(true);
    }
    for (const id of yIds) {
      expect(tokenOf(id)).toBe(TY);
      expect(unclaimedOf(id)).toBe(false);
    }
    // No request carrying Y's token holds anything X recorded.
    for (const s of sent.filter((s) => s.token === TY)) for (const e of s.events) expect(xIds).not.toContain(e.id);
  });

  it("X's signed-out events left in storage by an earlier page go with no token when Y signs in, never with Y's", async () => {
    online = false;
    track("board_search", { props: { q: "nurse" } });
    track("page_view");
    const xIds = __queueForTests().map((e) => e.id);
    await drain();
    expect(JSON.parse(localStorage.getItem(QUEUE_KEY) ?? "[]")).toHaveLength(2);
    // A reload: the next page reads the stored queue; Y signs in on it.
    __resetForTests();
    __setTransportForTests(capture, true);
    online = true;
    signIn(Y, TY);
    await drain();
    for (const id of xIds) {
      expect(tokenOf(id)).toBeNull();
      expect(unclaimedOf(id), "signed out when recorded: not a member's, no mark needed").toBe(false);
    }
  });

  it("a batch never mixes members, however the switches interleave", async () => {
    online = false;
    track("page_view");
    signIn(X, TX);
    track("click");
    signOut();
    track("page_view");
    signIn(Y, TY);
    track("click");
    noteAuth("SIGNED_IN", { id: X, created_at: "2020-01-01T00:00:00Z" }, TX); // X again, with no sign-out between
    track("click");
    const memOf = new Map(__queueForTests().map((e) => [e.id, e.mem]));
    await drain();
    backOnline();
    await drain();
    expect(sent.length).toBeGreaterThan(1);
    for (const s of sent) {
      // (The page's own track_send_retry, recorded during the sends, is not in memOf: left out.)
      const mems = new Set(s.events.filter((e) => memOf.has(e.id)).map((e) => memOf.get(e.id)));
      if (!mems.size) continue;
      expect(mems.size, JSON.stringify([...mems])).toBe(1);
      const m = [...mems][0];
      // The token is the batch's own member's, and only while they are the one signed in (X now).
      expect(s.token).toBe(m === X ? TX : null);
    }
    // Y's click went while X was signed in: no token, unclaimed.
    const yClick = [...memOf].find(([, m]) => m === Y)![0];
    expect(tokenOf(yClick)).toBeNull();
    expect(unclaimedOf(yClick)).toBe(true);
  });

  it("a 429 and the retry backoff: X's events wait, and still never go with Y's token", async () => {
    vi.useFakeTimers();
    signIn(X, TX);
    track("board_search");
    const xIds = __queueForTests().map((e) => e.id);
    status = 429;
    await flush();
    expect(sent).toHaveLength(1); // refused for now, kept for the retry
    signOut();
    signIn(Y, TY);
    status = 200;
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await drain();
    for (const id of xIds) expect(tokenOf(id), id).toBeNull();
    for (const s of sent.slice(1)) for (const e of s.events) if (xIds.includes(e.id)) expect(s.token).toBeNull();
    expect(sent.slice(1).filter((s) => s.token === TY).flatMap((s) => s.events.map((e) => e.id)).filter((id) => xIds.includes(id))).toEqual([]);
  });

  it("a page-hide beacon puts only the batch's own member's token in ctx, never the current one for someone else's events", async () => {
    online = false;
    signIn(X, TX);
    track("click");
    const xClick = idsOf(["click"])[0];
    signOut();
    signIn(Y, TY);
    track("page_view");
    online = true;
    await flush({ beacon: true });
    await drain();
    const xb = batchOf(xClick).find((s) => s.beacon)!;
    expect(xb.token).toBeNull();
    expect(xb.ctxToken).toBeUndefined();
    const yb = sent.find((s) => s.beacon && s.events.some((e) => e.name === "page_view"))!;
    expect(yb.token).toBe(TY);
    expect(yb.ctxToken).toBe(TY);
  });

  it("after a reload, a member's own stored events wait for the auth client to say who is signed in, then go with their token", async () => {
    online = false;
    signIn(Y, TY);
    for (let i = 0; i < 30; i++) track("board_search", { props: { i } }); // more than FLUSH_AT: waiting must not loop
    const yIds = __queueForTests().map((e) => e.id);
    await drain();
    __resetForTests(); // the next page: nobody known yet
    __setTransportForTests(capture, true);
    online = true;
    track("page_view"); // loads the stored queue
    await drain();
    for (const id of yIds) expect(tokenOf(id), "held until the session is restored").toBe("never sent");
    setMember(Y, TY); // INITIAL_SESSION
    await drain();
    for (const id of yIds) expect(tokenOf(id)).toBe(TY);
  });

  it("if the auth client never answers, a stored member's events go unclaimed after AUTH_WAIT_MS, never under anyone", async () => {
    vi.useFakeTimers();
    online = false;
    signIn(Y, TY);
    track("board_search");
    const yIds = __queueForTests().map((e) => e.id);
    await drain();
    __resetForTests();
    __setTransportForTests(capture, true);
    online = true;
    track("page_view");
    await vi.advanceTimersByTimeAsync(AUTH_WAIT_MS - 1000);
    for (const id of yIds) expect(tokenOf(id)).toBe("never sent");
    await vi.advanceTimersByTimeAsync(5_000);
    await drain();
    for (const id of yIds) {
      expect(tokenOf(id)).toBeNull();
      expect(unclaimedOf(id)).toBe(true);
    }
  });
});

describe("page → track-event → table (PGlite): on one tab, in one visit, X's queued rows are never Y's", () => {
  let db: PGlite;
  beforeAll(async () => { db = await freshDb(); }, 60_000);
  afterAll(async () => { await db?.close(); });

  const handler = () => makeHandler({
    rpc: async (fn, args) => {
      try {
        const r = await db.query<{ x: unknown }>(`SELECT public.${fn}($1::jsonb, $2, $3) AS x`, [JSON.stringify(args.p_events), args.p_bucket, args.p_hour_cap]);
        return { data: r.rows[0].x, error: null };
      } catch (e) {
        return { data: null, error: { message: (e as Error).message } };
      }
    },
    userOf: async (t) => WHO[t] ?? null,
    bucketOf: async () => "library",
  }, new MinuteLimiter());

  it("X searches signed out, signs in, signs out, all while offline; Y signs in on the same tab: none of X's rows is Y's", { timeout: 60_000 }, async () => {
    await db.exec("DELETE FROM analytics_events; DELETE FROM analytics_rate;");
    const handle = handler();
    const toServer: Transport = async (url, body, o) => {
      if (!online) throw new TypeError("Failed to fetch");
      const headers: Record<string, string> = { "cf-connecting-ip": "64.1.2.3", "user-agent": "Mozilla/5.0 Chrome/131.0" };
      if (o.token) headers.authorization = `Bearer ${o.token}`;
      return (await handle(new Request(url, { method: "POST", body, headers }))).status;
    };
    __setTransportForTests(toServer, true);
    online = false;
    track("board_search", { props: { q: "x before sign-in" } });
    signIn(X, TX);
    track("board_search", { props: { q: "x signed in" } });
    signOut();
    const xIds = __queueForTests().map((e) => e.id);
    await drain();
    backOnline();
    signIn(Y, TY);
    track("board_search", { props: { q: "y" } });
    const yIds = __queueForTests().filter((e) => !xIds.includes(e.id)).map((e) => e.id);
    await drain();
    expect(__queueForTests()).toHaveLength(0);
    const got = Object.fromEntries((await rows<{ event_id: string; user_id: string | null; s: string }>(db,
      "SELECT event_id::text, user_id::text, session_id::text AS s FROM analytics_events")).map((r) => [r.event_id, r.user_id]));
    for (const id of [...xIds, ...yIds]) expect(Object.keys(got), "every event lands").toContain(id);
    for (const id of xIds) expect(got[id], id).not.toBe(Y);
    for (const id of yIds) expect(got[id]).toBe(Y);
    // One visit: every row carries the same session id, so this is exactly the stitch's case.
    expect(new Set((await rows<{ s: string }>(db, "SELECT DISTINCT session_id::text AS s FROM analytics_events")).map((r) => r.s)).size).toBe(1);
  });

  it("the stitch never moves an unclaimed row, and stops at one", { timeout: 60_000 }, async () => {
    await db.exec("DELETE FROM analytics_events; DELETE FROM analytics_rate;");
    const V = "aaaaaaaa-0000-4000-8000-0000000000f1", S = "bbbbbbbb-0000-4000-8000-0000000000f1";
    let k = 0;
    const T0 = Date.parse("2026-12-29T15:00:00Z");
    const ev = (name: string, min: number, user: string | null, props: Record<string, unknown> = {}) => ({
      event_id: `dddddddd-0000-4000-8000-${String(++k).padStart(12, "0")}`, at: new Date(T0 + min * 60_000).toISOString(), name,
      visitor_id: V, session_id: S, user_id: user, consent: "automatic", props,
    });
    const ingestNow = (b: unknown[]) => db.query("SELECT public.analytics_ingest($1::jsonb, 'b', 1000000)", [JSON.stringify(b)]);
    // X: a signed-out search, then X's signed-in rows that arrived only after Y signed in (unclaimed). No sign_out.
    const xAnon = ev("board_search", 0, null);
    const xLate = [ev("identify", 1, null, { unclaimed: true }), ev("board_search", 2, null, { unclaimed: true })];
    await ingestNow([xAnon]);
    await ingestNow(xLate);
    // Y signs in on the same tab within the visit (a switch with no sign-out).
    const yAnonAfter = ev("page_view", 3, null);
    await ingestNow([yAnonAfter]);
    await ingestNow([ev("identify", 4, Y)]);
    const o = Object.fromEntries((await rows<{ event_id: string; user_id: string | null }>(db,
      "SELECT event_id::text, user_id::text FROM analytics_events")).map((r) => [r.event_id, r.user_id]));
    expect(o[xAnon.event_id], "X's signed-out search before an unclaimed row: not Y's").toBeNull();
    for (const e of xLate) expect(o[e.event_id], "an unclaimed row is never moved").toBeNull();
    expect(o[yAnonAfter.event_id], "after the cut: not moved either").toBeNull();
  });

  it("the server stores an unclaimed event with no member even when the request carries a token", async () => {
    await db.exec("DELETE FROM analytics_events; DELETE FROM analytics_rate;");
    const handle = handler();
    const id = "eeeeeeee-0000-4000-8000-000000000001";
    const body = JSON.stringify({ v: 1, ctx: { sent: 1, visitorId: "aaaaaaaa-0000-4000-8000-000000000009", sessionId: "bbbbbbbb-0000-4000-8000-000000000009", consent: "automatic", sentAt: Date.now() },
      events: [{ id, name: "click", at: Date.now(), route: "/jobs", props: { unclaimed: true, ...Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`k${i}`, "x".repeat(250)])) } }] });
    const r = await handle(new Request("https://x/functions/v1/track-event", { method: "POST", body, headers: { authorization: `Bearer ${TY}`, "user-agent": "Mozilla/5.0 Chrome/131.0" } }));
    expect(r.status).toBe(200);
    const row = (await rows<{ user_id: string | null; props: Record<string, unknown> }>(db, "SELECT user_id::text, props FROM analytics_events WHERE event_id = $1", [id]))[0];
    expect(row.user_id).toBeNull();
    // Past the props bound the mark survives the cut.
    expect(row.props).toEqual({ truncated: true, unclaimed: true });
  });
});
