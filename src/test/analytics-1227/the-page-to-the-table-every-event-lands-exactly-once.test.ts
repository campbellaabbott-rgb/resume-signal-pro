/**
 * END TO END: THE PAGE'S CLIENT → THE TRACK-EVENT HANDLER → THE MIGRATION'S
 * TABLE (PGlite). Every event the page records lands exactly once:
 *  - across many batches;
 *  - when the connection drops (the queue waits, bounded, in storage) and
 *    comes back, even when an answer was lost after the server kept the batch
 *    (the resend is a duplicate the table refuses);
 *  - across a reload (the stored queue is sent by the next page);
 *  - and the page never waits: track() returns at once, whatever the network does.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { freshDb, one } from "./db";
import { makeHandler, MinuteLimiter } from "../../../supabase/functions/track-event/handler";
import { QUEUE_KEY, QUEUE_MAX, __queueForTests, __resetForTests, __setTransportForTests, drain, flush, track, type Transport } from "@/lib/analytics/core";
import { resetConsentMemory, setConsentRegion } from "@/lib/consent";

let db: PGlite;
let handle: (r: Request) => Promise<Response>;
let tracked: string[] = [];

beforeAll(async () => {
  db = await freshDb();
}, 60_000);
afterAll(async () => { await db?.close(); });

/** The network: the handler, reached by a Request, as the edge would. */
const toServer: Transport = async (url, body) => {
  const r = await handle(new Request(url, { method: "POST", body, headers: { "cf-connecting-ip": "64.1.2.3", "user-agent": "Mozilla/5.0 Chrome/131.0" } }));
  return r.status;
};

const ids = () => tracked;
function rec(name: string, n: number) {
  for (let i = 0; i < n; i++) track(name, { props: { i } });
  tracked.push(...__queueForTests().slice(-n).map((e) => e.id));
}
const landed = async () => one<number>(db, "SELECT count(*)::int AS x FROM analytics_events WHERE event_id = ANY($1::uuid[])", [ids()]);
const distinctLanded = async () => one<number>(db, "SELECT count(DISTINCT event_id)::int AS x FROM analytics_events WHERE event_id = ANY($1::uuid[])", [ids()]);

const newHandler = () => makeHandler({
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
  }, new MinuteLimiter());

beforeEach(async () => {
  handle = newHandler();
  localStorage.clear();
  sessionStorage.clear();
  resetConsentMemory();
  setConsentRegion("automatic");
  __resetForTests();
  tracked = [];
  await db.exec("DELETE FROM analytics_events; DELETE FROM analytics_rate;");
});
afterEach(() => { vi.useRealTimers(); __setTransportForTests(null, false); });

describe("from the page to the table", () => {
  it("130 events over several batches: every one lands once", { timeout: 60_000 }, async () => {
    __setTransportForTests(toServer, true);
    rec("click", 130);
    await drain();
    expect(__queueForTests()).toHaveLength(0);
    expect(await landed()).toBe(130);
  });

  it("offline, then online: the queue waits in storage and lands once, even when an answer was lost", { timeout: 60_000 }, async () => {
    let online = false;
    let loseNextAnswer = false;
    __setTransportForTests(async (url, body, o) => {
      if (!online) throw new TypeError("Failed to fetch");
      const status = await toServer(url, body, o);
      if (loseNextAnswer) { loseNextAnswer = false; throw new TypeError("connection reset"); }
      return status;
    }, true);
    rec("page_view", 30);
    await drain();
    expect(await landed()).toBe(0);
    expect(JSON.parse(localStorage.getItem(QUEUE_KEY) ?? "[]")).toHaveLength(30);
    online = true;
    loseNextAnswer = true; // the server keeps the batch, the page never hears
    const t0 = Date.now();
    const spy = vi.spyOn(Date, "now").mockImplementation(() => t0 + 10 * 60_000);
    await drain();
    expect(await landed()).toBe(30);
    expect(__queueForTests().length).toBeGreaterThan(0); // the page still holds what it never heard about
    spy.mockImplementation(() => t0 + 30 * 60_000);
    await drain();
    spy.mockRestore();
    expect(__queueForTests()).toHaveLength(0);
    expect(await landed()).toBe(30);
    expect(await distinctLanded()).toBe(30);
  });

  it("a reload sends the stored queue once", { timeout: 60_000 }, async () => {
    __setTransportForTests(async () => { throw new TypeError("offline"); }, true);
    rec("page_view", 12);
    await drain();
    const stored = localStorage.getItem(QUEUE_KEY);
    __resetForTests(); // the next page: memory gone, storage kept
    localStorage.setItem(QUEUE_KEY, stored ?? "[]");
    __setTransportForTests(toServer, true);
    track("page_view");
    tracked.push(__queueForTests().slice(-1)[0].id);
    await drain();
    expect(await landed()).toBe(13);
  });

  it("the stored queue is bounded", { timeout: 20_000 }, () => {
    __setTransportForTests(async () => { throw new TypeError("offline"); }, true);
    for (let i = 0; i < QUEUE_MAX + 50; i++) track("click");
    void flush({ beacon: true }); // a page-hide writes the stored queue at once
    expect(__queueForTests().length).toBeLessThanOrEqual(QUEUE_MAX);
    expect(JSON.parse(localStorage.getItem(QUEUE_KEY) ?? "[]").length).toBeLessThanOrEqual(QUEUE_MAX);
  });

  it("a page-hide send starts every batch at once and still lands each event once", { timeout: 60_000 }, async () => {
    __setTransportForTests(toServer, true);
    rec("page_leave", 90);
    await flush({ beacon: true });
    await drain();
    expect(await landed()).toBe(90);
    await flush({ beacon: true });
    await drain();
    expect(await distinctLanded()).toBe(90);
  });
});

describe("the page never waits", () => {
  it("a thousand events with a network that never answers take no time and throw nothing", () => {
    __setTransportForTests(() => new Promise<number>(() => undefined), true);
    const t = performance.now();
    expect(() => { for (let i = 0; i < 1000; i++) track("click", { el: "button:x" }); }).not.toThrow();
    // Generous for a loaded test machine; a page records a handful a second.
    expect(performance.now() - t).toBeLessThan(1500);
  });

  it("a transport that throws synchronously is swallowed", async () => {
    __setTransportForTests((() => { throw new Error("boom"); }) as unknown as Transport, true);
    track("click");
    await expect(flush()).resolves.toBeUndefined();
    await expect(flush({ beacon: true })).resolves.toBeUndefined();
  });
});
