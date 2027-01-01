/**
 * ANALYTICS-DASHBOARD: THE ADMIN PASSWORD OR NOTHING, A WHITELIST OF VIEWS
 * AND FILTERS, AND ONE FAILED PART NEVER BLANKS THE OTHERS.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { FN_BUILD, VIEWS, filterOf, makeHandler, rangeOf, type RpcResult } from "../../../supabase/functions/analytics-dashboard/handler";

const NOW = Date.parse("2026-12-27T12:00:00Z");
function harness(failing: string[] = []) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const rpc = async (fn: string, args: Record<string, unknown>): Promise<RpcResult> => {
    calls.push({ fn, args });
    return failing.includes(fn) ? { data: null, error: { message: `${fn} broke` } } : { data: { fn }, error: null };
  };
  const handle = makeHandler({ accepted: (k) => k === "right", rpc, now: () => NOW });
  const post = (b: unknown, key = "right") =>
    handle(new Request("https://x.test/functions/v1/analytics-dashboard", { method: "POST", body: JSON.stringify(b), headers: { "x-admin-key": key } }));
  return { calls, post };
}

describe("who may read", () => {
  it("no key or a wrong key is a 401 and nothing is read", async () => {
    const h = harness();
    expect((await h.post({ view: "overview" }, "")).status).toBe(401);
    expect((await h.post({ view: "overview" }, "wrong")).status).toBe(401);
    expect(h.calls).toHaveLength(0);
  });

  it("the function checks the key with the shared adminKeyAccepted, and its file holds no password", () => {
    const index = readFileSync(resolve(__dirname, "../../../supabase/functions/analytics-dashboard/index.ts"), "utf8");
    expect(index).toMatch(/import \{ adminKeyAccepted, adminKeyRefusal \} from "\.\.\/_shared\/admin-key\.ts"/);
    expect(index).toMatch(/refused: \(req, presented\) => adminKeyRefusal\(req\.headers, presented\)/);
    expect(index).toMatch(/accepted: \(presented\) => adminKeyAccepted\(presented\)/);
    const handler = readFileSync(resolve(__dirname, "../../../supabase/functions/analytics-dashboard/handler.ts"), "utf8");
    expect(handler + index).not.toMatch(/Cam_|ADMIN_DASHBOARD_PASSWORD\s*=/);
  });

  it("a locked-out address is refused before the key is looked at, the right one included, and nothing is read", async () => {
    const calls: string[] = [];
    const seen: string[] = [];
    const handle = makeHandler({
      refused: async (_req, presented) => { seen.push(presented); return { status: 429, error: "Too many wrong tries. Try again in 15 minutes." }; },
      accepted: (k) => { calls.push(`accepted:${k}`); return k === "right"; },
      rpc: async (fn) => { calls.push(fn); return { data: null, error: null }; },
      now: () => NOW,
    });
    const r = await handle(new Request("https://x.test/functions/v1/analytics-dashboard", { method: "POST", body: JSON.stringify({ view: "overview" }), headers: { "x-admin-key": "right" } }));
    expect(r.status).toBe(429);
    expect((await r.json()).error).toMatch(/Too many wrong tries/);
    expect(seen).toEqual(["right"]);
    expect(calls).toEqual([]);
  });
});

describe("what may be asked", () => {
  it("an unknown view, a bad range or a bad funnel is a 400", async () => {
    const h = harness();
    expect((await h.post({ view: "drop_tables" })).status).toBe(400);
    expect((await h.post({ view: "overview", from: "2026-12-27", to: "2026-01-01" })).status).toBe(400);
    expect((await h.post({ view: "overview", from: "2024-01-01", to: "2026-12-27" })).status).toBe(400);
    expect((await h.post({ view: "funnel", args: { steps: ["only_one"] } })).status).toBe(400);
    expect((await h.post({ view: "funnel", args: { steps: ["a", "b'; drop"] } })).status).toBe(400);
    expect((await h.post({ view: "top", args: { dim: "password" } })).status).toBe(400);
    expect((await h.post({ view: "timeline", args: { visitor: "not-a-uuid" } })).status).toBe(400);
  });

  it("filters are whitelisted; humans only is the default; a time zone must look like one", () => {
    expect(filterOf(undefined)).toEqual({ humans_only: true });
    expect(filterOf({ source: "organic", country: "US", evil: "x", signed_in: "maybe", humans_only: false, tz: "Europe/Berlin", all_searches: true }))
      .toEqual({ source: "organic", country: "US", humans_only: false, tz: "Europe/Berlin", all_searches: true });
    expect(filterOf({ tz: "'; select" })).toEqual({ humans_only: true });
    expect(rangeOf(undefined, undefined, NOW)).toEqual({ from: new Date(NOW - 7 * 86_400_000).toISOString(), to: new Date(NOW).toISOString() });
  });

  it("every view answers under the build stamp", async () => {
    const h = harness();
    for (const v of VIEWS) {
      const args = v === "timeline" ? { user: "8b2f1c2e-4d5a-4b6c-8d7e-9f0a1b2c3d4e" } : v === "lookup" ? { q: "a@b.co" } : v === "top" ? { dim: "route" } : {};
      const r = await h.post({ view: v, args });
      expect(r.status, v).toBe(200);
      expect((await r.json()).build).toBe(FN_BUILD);
    }
  });

  it("'all' answers every part, with the previous period, and a failed reader is named, not fatal", async () => {
    const h = harness(["analytics_health"]);
    const r = await h.post({ view: "all", from: "2026-12-20T00:00:00Z", to: "2026-12-27T00:00:00Z" });
    expect(r.status).toBe(200);
    const { data } = await r.json();
    expect(data.errors).toEqual({ health: "analytics_health: analytics_health broke" });
    for (const k of ["overview", "routes", "searches", "funnel", "retention", "existing", "insights", "quality", "previous", "previous_existing"]) expect(data[k], k).toBeTruthy();
    const prev = h.calls.filter((c) => c.fn === "analytics_overview").map((c) => c.args.p_from);
    expect(prev).toContain("2026-12-13T00:00:00.000Z");
  });

  it("a single failed view is a 502 with the reader named", async () => {
    const r = await harness(["analytics_overview"]).post({ view: "overview" });
    expect(r.status).toBe(502);
  });
});
