// @vitest-environment node
/**
 * CHECK FIT ROUND 6: A READER'S OWN CHECK FIT HAS ITS OWN ALLOWANCE.
 *
 * Walked 2026-12-23: one search on the board spent three fit-batch calls
 * (sixty cards, twenty a batch) from the reader's hourly sixty, again on every
 * search and Load more, and a Check fit click spent from the same row, so
 * after some browsing the reader's own click was refused. job-fit now counts
 * a one-posting call that is not the board's ranking (the board marks its
 * batches `rank: true`) on its own row, "own:<address>", with its own hourly
 * cap: ranking can never use it up, and a script that sends one id at a time
 * is still capped.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { loadEdgeHandler, type EdgeHandler } from "../helpers/edge-harness";
import { buildIsAtLeast } from "../helpers/fn-build";
import { FIT_PER_ADDRESS_HOUR } from "../../../supabase/functions/job-board/abuse-guards";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const SVC = "svc-key-for-tests";
const state: { calls: Array<Record<string, unknown>>; allowed: (args: Record<string, unknown>) => boolean } = { calls: [], allowed: () => true };
const fakeClient = {
  rpc: async (_name: string, args: Record<string, unknown>) => { state.calls.push(args); return { data: state.allowed(args), error: null }; },
  from: () => { const q = { select: () => q, in: async () => ({ data: [{ id: "j1", description: "We need a maintenance technician with HVAC and plumbing. ".repeat(6), min_years: null }, { id: "j2", description: "x".repeat(400), min_years: null }], error: null }) }; return q; },
};
let jobFit: EdgeHandler;
beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = { SUPABASE_URL: "https://h.supabase.co", SUPABASE_SERVICE_ROLE_KEY: SVC };
  g.Deno = { env: { get: (k: string) => env[k] }, serve: (h: unknown) => { g.__edgeHandler = h; } };
  g.__fitDb = fakeClient;
  jobFit = await loadEdgeHandler("job-fit", { "https://esm.sh/@supabase/supabase-js@2.45.0": "export function createClient() { return globalThis.__fitDb; }" });
});

const RESUME = "Maintenance technician with HVAC, plumbing, electrical and preventive maintenance. ".repeat(3);
const call = (body: Record<string, unknown>, headers: Record<string, string> = { "cf-connecting-ip": "203.0.113.9" }) =>
  jobFit(new Request("https://h.supabase.co/functions/v1/job-fit", {
    method: "POST", headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ action: "fit-batch", resumeText: RESUME, ...body }),
  }));

describe("job-fit counts a reader's own click apart from the board's ranking", () => {
  it("one posting, not the ranking: its own row, capped, an hour long", async () => {
    state.calls = []; state.allowed = () => true;
    const res = await call({ ids: ["j1"] });
    expect(res.status).toBe(200);
    expect(state.calls).toEqual([{ p_function: "job-board-fit", p_ip: "own:203.0.113.9", p_max_requests: 60, p_window_minutes: 60 }]);
    expect(buildIsAtLeast(res.headers.get("x-fn-build"), "job-fit", "2026-12-23")).toBe(true);
  });

  it("the board's ranking (rank: true) and any batch of more than one stay on the address's own row", async () => {
    state.calls = [];
    await call({ ids: ["j1"], rank: true });
    await call({ ids: ["j1", "j2"] });
    expect(state.calls.map((c) => c.p_ip)).toEqual(["203.0.113.9", "203.0.113.9"]);
    expect(state.calls[0]).toMatchObject({ p_max_requests: FIT_PER_ADDRESS_HOUR, p_window_minutes: 60 });
  });

  it("a spent ranking row does not refuse the click; a spent click row is refused with the hour", async () => {
    state.calls = []; state.allowed = (a) => String(a.p_ip).startsWith("own:");
    expect((await call({ ids: ["j1", "j2"], rank: true })).status, "the ranking is spent").toBe(429);
    const click = await call({ ids: ["j1"] });
    expect(click.status, "the reader's own click was refused by the ranking's spend").toBe(200);
    expect(Object.keys((await click.json()).fits)).toContain("j1");
    state.allowed = () => false;
    const refused = await call({ ids: ["j1"] });
    expect(refused.status).toBe(429);
    expect(await refused.json()).toMatchObject({ error: "rate_limited", window: "1h", limit: 60 });
  });

  it("a keyed caller with one id keeps its key's row, never the click's", async () => {
    state.calls = []; state.allowed = () => true;
    await call({ ids: ["j1"] }, { authorization: `Bearer ${SVC}`, "x-rb-bucket": "key:abc-123" });
    expect(state.calls[0]).toMatchObject({ p_ip: "key:abc-123", p_max_requests: 1000, p_window_minutes: 1440 });
  });

  it("an address at the limiter's 45-character bound still fits it", async () => {
    state.calls = [];
    await call({ ids: ["j1"] }, { "cf-connecting-ip": "not-an-address-" + "x".repeat(60) });
    expect(String(state.calls[0].p_ip).length).toBeLessThanOrEqual(45);
  });

  it("the board marks its ranking batches, and Check fit sends one id unmarked", () => {
    const jobs = readFileSync(resolve(__dirname, "../../pages/Jobs.tsx"), "utf8");
    expect(jobs).toMatch(/action: "fit-batch", resumeText: resume, ids: unscored\.slice\(i, i \+ FIT_BATCH\), rank: true/);
    const fit = readFileSync(resolve(__dirname, "../../components/jobs/fit/fit-check.ts"), "utf8");
    expect(fit).toMatch(/invoke\("job-fit", \{ body: \{ action: "fit-batch", resumeText, ids: \[jobId\] \} \}\)/);
  });
});
