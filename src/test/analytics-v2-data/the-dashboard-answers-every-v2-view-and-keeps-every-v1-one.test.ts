/**
 * ANALYTICS-DASHBOARD v2: EVERY V1 VIEW, FIELD AND ARGUMENT STAYS; THE NEW
 * VIEWS ARE WHITELISTED, BOUNDED, AND CALL ONLY THEIR OWN READER; THE TREND
 * ASKS FOR THE FILTER ZONE'S DAYS; EVERY READER THE FUNCTION CALLS EXISTS IN
 * THE MIGRATIONS WITH THE ARGUMENT NAMES IT SENDS.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { FN_BUILD, VIEWS, daysOf, makeHandler, type RpcResult } from "../../../supabase/functions/analytics-dashboard/handler";
import { R6, V1, V2, sqlOf } from "./db";

const NOW = Date.parse("2026-12-27T12:00:00Z");
function harness() {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const rpc = async (fn: string, args: Record<string, unknown>): Promise<RpcResult> => { calls.push({ fn, args }); return { data: { fn }, error: null }; };
  const handle = makeHandler({ accepted: (k) => k === "right", rpc, now: () => NOW });
  const post = (b: unknown) => handle(new Request("https://x.test/functions/v1/analytics-dashboard", { method: "POST", body: JSON.stringify(b), headers: { "x-admin-key": "right" } }));
  return { calls, post };
}
const V1_VIEWS = ["all", "overview", "top", "funnel", "retention", "searches", "paths", "frustration", "health", "agents", "actors", "timeline", "existing", "insights", "live", "lookup", "raw", "quality", "rollup_check"];
const NEW: Record<string, string> = {
  series: "analytics_series", cohorts: "analytics_cohorts", zero_searches: "analytics_zero_searches", pages: "analytics_pages",
  session_lengths: "analytics_session_lengths", sessions: "analytics_sessions", conversion: "analytics_conversion", journeys: "analytics_journeys",
  freshness: "analytics_freshness", raw_page: "analytics_raw_page", capture: "analytics_capture",
  outcomes: "analytics_outcomes_reconcile",
};
const R = { from: "2026-03-01T05:00:00.000Z", to: "2026-03-08T05:00:00.000Z" };

describe("the views", () => {
  it("keeps every v1 view and adds the v2 ones; the build is 2026-12-31.2 (get-found round 43: get_found_week) in both files", () => {
    for (const v of V1_VIEWS) expect(VIEWS as readonly string[]).toContain(v);
    for (const v of Object.keys(NEW)) expect(VIEWS as readonly string[]).toContain(v);
    expect(FN_BUILD).toBe("analytics-dashboard.2026-12-31.2");
    const index = readFileSync(resolve(__dirname, "../../../supabase/functions/analytics-dashboard/index.ts"), "utf8");
    expect(index).toContain(`if (FN_BUILD !== "${FN_BUILD}")`);
  });

  for (const [view, fn] of Object.entries(NEW)) {
    it(`${view} calls ${fn} only, with arguments the reader declares`, async () => {
      const h = harness();
      const r = await h.post({ view, ...R });
      expect(r.status).toBe(200);
      expect(h.calls.map((c) => c.fn)).toEqual([fn]);
      const sql = sqlOf(V2) + sqlOf(R6);
      const decl = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fn}\\(([^)]*)\\)`).exec(sql);
      expect(decl, fn).toBeTruthy();
      for (const k of Object.keys(h.calls[0].args)) expect(decl![1], `${fn} ${k}`).toMatch(new RegExp(`\\b${k}\\b`));
    });
  }

  it("bounds each new view's arguments", async () => {
    const h = harness();
    expect((await h.post({ view: "conversion", ...R, args: { dim: "password" } })).status).toBe(400);
    expect((await h.post({ view: "journeys", ...R, args: { kind: "everything" } })).status).toBe(400);
    expect((await h.post({ view: "raw_page", ...R, args: { before_id: "00000000-0000-4000-8000-000000000001" } })).status).toBe(400);
    await h.post({ view: "cohorts", ...R, args: { weeks: 999 } });
    await h.post({ view: "sessions", ...R, args: { limit: 5000 } });
    await h.post({ view: "conversion", ...R, args: { dim: "country" } });
    await h.post({ view: "raw_page", ...R, args: { before_at: "2026-03-02T00:00:00Z", before_id: "00000000-0000-4000-8000-00000000000A" } });
    expect(h.calls.map((c) => [c.fn, c.args.p_weeks ?? c.args.p_limit ?? c.args.p_dim])).toEqual([
      ["analytics_cohorts", 8], ["analytics_sessions", 100], ["analytics_conversion", 50], ["analytics_raw_page", 200],
    ]);
    expect(h.calls[2].args.p_dim).toBe("country");
    expect(h.calls[3].args.p_before_id).toBe("00000000-0000-4000-8000-00000000000a");
  });

  it("'all' carries the new parts beside every v1 part", async () => {
    const h = harness();
    const body = (await (await h.post({ view: "all", ...R })).json()) as { data: Record<string, unknown> };
    for (const k of ["overview", "routes", "previous", "previous_existing", "series", "sessions", "pages", "zero_searches", "cohorts", "conversion", "freshness", "capture"]) expect(body.data, k).toHaveProperty(k);
    // Round 6: the outcomes check reads the overview and existing readers again, so the Data quality panel asks for it on its own.
    expect(body.data).not.toHaveProperty("outcomes");
  });
});

describe("the overview's rollup trend (A-13)", () => {
  it("asks for the zone's days the range touches: an end at midnight is not a day, an evening end is that day", async () => {
    expect(daysOf(R, {})).toEqual({ from: "2026-03-01", to: "2026-03-07" });
    // 23:30 in New York on 7 March is 04:30 UTC on 8 March: v1 asked for 8 March.
    expect(daysOf({ from: R.from, to: "2026-03-08T04:30:00.000Z" }, {})).toEqual({ from: "2026-03-01", to: "2026-03-07" });
    expect(daysOf({ from: R.from, to: "2026-03-08T04:30:00.000Z" }, { tz: "UTC" })).toEqual({ from: "2026-03-01", to: "2026-03-08" });
    const h = harness();
    await h.post({ view: "overview", from: R.from, to: "2026-03-08T04:30:00.000Z" });
    const ds = h.calls.find((c) => c.fn === "analytics_daily_series")!;
    expect([ds.args.p_from, ds.args.p_to]).toEqual(["2026-03-01", "2026-03-07"]);
  });
});

describe("every reader the function calls exists", () => {
  it("each analytics_* name in handler.ts is created by v1, v2, round 6 or get-found round 41 or 43", () => {
    const handler = readFileSync(resolve(__dirname, "../../../supabase/functions/analytics-dashboard/handler.ts"), "utf8");
    const sql = sqlOf(V1) + sqlOf(V2) + sqlOf(R6) + sqlOf("20261231040000_where_visitors_come_from_and_what_they_do.sql")
      + sqlOf("20261231060000_the_weekly_report_compares_each_week_with_the_one_before.sql");
    for (const [, fn] of handler.matchAll(/call\("(analytics_[a-z_]+)"/g)) expect(sql, fn).toContain(`FUNCTION public.${fn}(`);
  });
});
