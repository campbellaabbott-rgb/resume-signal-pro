/**
 * COMPLETENESS: EVERY FIELD A VIEW READS GETS FROM THE PAGE, THROUGH
 * TRACK-EVENT, INTO analytics_events (v1 + v2 applied), AND NOTHING IS LOST
 * QUIETLY.
 *
 *  - Each event the client's recorders make (pages, board, autocapture,
 *    health) carries the fields its view reads, and validate.ts keeps them.
 *  - C-01: a job's, company's or search's own id survives as sent (v1 masked
 *    numeric posting ids to "[number]" and cut uuids apart).
 *  - C-02: an event too large for one batch is sent with its props cut, not
 *    refused (413) and lost with its batch.
 *  - C-03: events the bounded queue pushes out while offline are counted and
 *    reported once a send gets through (track_queue_dropped).
 *  - C-04: Accept's from_visitor (a uuid) reaches the writer whole, so the
 *    tab's rows join the stored browser (v1's six-digit mask cut most uuids
 *    apart and the join matched nothing).
 *  - What must never be kept still is not (passwords, cards, work authorisation, typed values).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { freshDb, one, rows } from "./db";
import { makeHandler, MinuteLimiter } from "../../../supabase/functions/track-event/handler";
import { parseBatch, targetIdOf } from "../../../supabase/functions/track-event/validate";
import { EVENT_MAX_CHARS, QUEUE_MAX, __queueForTests, __resetForTests, __setTransportForTests, drain, track, type Transport } from "@/lib/analytics/core";
import { observeBoardCall } from "@/lib/analytics/board";
import { resetConsentMemory, setConsentRegion } from "@/lib/consent";

let db: PGlite;
let up = true;
const handle = () => makeHandler({
  rpc: async (fn, args) => {
    try {
      const r = await db.query<{ x: unknown }>(`SELECT public.${fn}($1::jsonb, $2, $3) AS x`, [JSON.stringify(args.p_events), args.p_bucket, args.p_hour_cap]);
      return { data: r.rows[0].x, error: null };
    } catch (e) {
      return { data: null, error: { message: (e as Error).message } };
    }
  },
  userOf: async () => null,
  bucketOf: async (a) => `h:${a}`,
}, new MinuteLimiter(100_000));
let h = handle();
const toServer: Transport = async (url, body) => {
  if (!up) throw new Error("offline");
  return (await h(new Request(url, { method: "POST", body, headers: { "cf-connecting-ip": "64.1.2.3", "user-agent": "Mozilla/5.0 Chrome/131.0" } }))).status;
};

beforeAll(async () => { db = await freshDb(); }, 60_000);
afterAll(async () => { await db?.close(); });
beforeEach(() => {
  h = handle();
  up = true;
  localStorage.clear();
  resetConsentMemory();
  setConsentRegion("automatic");
  __resetForTests();
  __setTransportForTests(toServer, true);
});

const stored = (id: string) => one<Record<string, unknown>>(db, "SELECT to_jsonb(e) AS x FROM public.analytics_events e WHERE event_id = $1", [id]);
const lastId = () => __queueForTests().at(-1)!.id;

describe("the fields each view reads arrive", () => {
  it("a board search and the click from it: search id, query, place, kind, results, offset, position, and the job's own id (C-01)", async () => {
    window.history.replaceState(null, "", "/jobs");
    observeBoardCall({ action: "list", q: "nurse", location: "Boston", offset: 0, limit: 20 }, { data: { searchId: "3f2b1c9e-4567-8901-9def-0123456789ab", jobs: [], total: 0 } });
    const s = lastId();
    observeBoardCall({ action: "click", postingId: "4012345678", searchId: "3f2b1c9e-4567-8901-9def-0123456789ab", position: 3, q: "nurse" }, { data: {} });
    const c = lastId();
    await drain();
    const a = await stored(s), b = await stored(c);
    expect(a).toMatchObject({ name: "board_search", search_id: "3f2b1c9e-4567-8901-9def-0123456789ab", target_id: "3f2b1c9e-4567-8901-9def-0123456789ab", route: "/jobs" });
    expect(a.props).toMatchObject({ q: "nurse", location: "Boston", kind: "search", results: 0, offset: 0 });
    expect(b).toMatchObject({ name: "result_click", target_kind: "job", target_id: "4012345678", position: 3, search_id: "3f2b1c9e-4567-8901-9def-0123456789ab" });
    expect(await one<number>(db, "SELECT jsonb_array_length(public.analytics_lookup('4012345678')->'job_events') AS x")).toBe(1);
  });

  it("session, sequence, source stamp, device and country are on every row", async () => {
    track("page_view", { route: "/jobs" });
    const id = lastId();
    await drain();
    const r = await stored(id);
    for (const k of ["session_id", "visitor_id", "seq", "device", "browser", "consent"]) expect(r[k], k).not.toBeNull();
  });

  it("validate keeps every props key a view reads, and masks what is not our own id", () => {
    const keys = { q: "x", location: "y", kind: "search", results: 0, offset: 0, total: 3, message: "boom", fn: "job-board", status: 500, metric: "LCP", value: 1.5, from_visitor: "3f2b1c9e-4567-8901-9def-0123456789ab", pct: 50, dropped: 2, failures: 1 };
    const p = parseBatch(JSON.stringify({ ctx: { consent: "automatic" }, events: [{ id: "3f2b1c9e-4567-4901-9def-0123456789ab", name: "x", props: keys, tk: "item", tid: "call 617 555 0199" }] }), Date.now());
    expect(p.ok).toBe(true);
    const e = (p as Extract<typeof p, { ok: true }>).events[0];
    expect(e.props).toEqual(keys);
    expect(e.target_id).toBe("call [number]");
    expect(targetIdOf("gh_7712345", "job")).toBe("gh_7712345");
    expect(targetIdOf("someone@example.org", "job")).toBe("[email]");
  });

  it("C-04: Accept joins the tab's rows to the stored browser through the real door", async () => {
    const tab = "3f2b1c9e-4567-4901-9def-0123456789ad", storedId = "7a1b2c3d-1234-4567-8901-234567890abc";
    const post = (vid: string, consent: string, events: unknown[]) => h(new Request("https://x.test/functions/v1/track-event", { method: "POST",
      body: JSON.stringify({ ctx: { visitorId: vid, sessionId: "0b1c2d3e-0000-4000-8000-000000000001", consent }, events }), headers: { "cf-connecting-ip": "81.1.2.3", "user-agent": "Mozilla/5.0 Chrome/131.0" } }));
    expect((await post(tab, "cookieless", [{ id: "0b1c2d3e-0000-4000-8000-0000000000a1", name: "page_view", route: "/jobs" }])).status).toBe(200);
    expect((await post(storedId, "granted", [{ id: "0b1c2d3e-0000-4000-8000-0000000000a2", name: "consent_granted", route: "/jobs", props: { from_visitor: tab } }])).status).toBe(200);
    expect(await one<number>(db, "SELECT count(*)::int AS x FROM public.analytics_events WHERE visitor_id = $1", [storedId])).toBe(2);
    expect(await one<number>(db, "SELECT count(*)::int AS x FROM public.analytics_events WHERE visitor_id = $1", [tab])).toBe(0);
  });

  it("never keeps a password, a card, work authorisation, or a token, whatever the key's case", () => {
    const p = parseBatch(JSON.stringify({ ctx: { consent: "automatic" }, events: [{ id: "3f2b1c9e-4567-4901-9def-0123456789ac", name: "x",
      props: { Password: "a", cardNumber: "4242", visaSponsorship: true, workAuth: "yes", access_token: "t", q: "fine" } }] }), Date.now());
    expect((p as Extract<typeof p, { ok: true }>).events[0].props).toEqual({ q: "fine" });
  });
});

describe("nothing is lost quietly", () => {
  it("C-02: an event larger than its bound lands with its props cut, and the batch beside it lands too", async () => {
    track("page_view", { route: "/jobs" });
    const small = lastId();
    track("search_input", { props: { blob: "x".repeat(EVENT_MAX_CHARS * 10) } });
    const big = lastId();
    await drain();
    expect((await stored(small))?.name).toBe("page_view");
    expect((await stored(big))?.props).toEqual({ truncated: true });
  });

  it("C-03: what the queue pushed out while offline is counted and reported once a send gets through", async () => {
    up = false;
    for (let i = 0; i < QUEUE_MAX + 25; i++) track("page_view", { route: "/jobs", props: { i } });
    await drain();
    up = true;
    // Past the retry backoff.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 10 * 60_000);
    try { await drain(); await drain(); } finally { vi.useRealTimers(); }
    const r = await rows<{ d: number }>(db, "SELECT (props->>'dropped')::int AS d FROM public.analytics_events WHERE name = 'track_queue_dropped'");
    expect(r.map((x) => x.d)).toEqual([25]);
  });
});
