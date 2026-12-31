/**
 * GET FOUND ROUND 43, THE READERS: the analytics-dashboard function's
 * get_found_week view (build 2026-12-31.2: owner only, its own reader, not in
 * "all", only the range's end read), the Sources section's "This week against
 * the week before" panel in every state, and the weekly report's WEEK ON WEEK
 * block and new referring hosts. A percent is never shown on a base under 20.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { FN_BUILD, VIEWS, makeHandler, type RpcResult } from "../../../supabase/functions/analytics-dashboard/handler";
import { DashboardError, type Row } from "@/pages/admin/analytics/api";
import { changeLabel, getFoundWeekQuery, weekNotApplied, weekRow } from "@/pages/admin/analytics/getfound";
import { NOW_MS, RO, renderAt, server } from "../analytics-v2-ui/fixture";
import { MIN_BASE, change, changeOf, formatReport, weekAnswerOf } from "../../../scripts/get-found-weekly-report.mjs";

const ROOT = resolve(__dirname, "../../..");
const MIGRATION = readFileSync(resolve(ROOT, "supabase/migrations/20261231060000_the_weekly_report_compares_each_week_with_the_one_before.sql"), "utf8");
beforeEach(() => { (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= RO; });
afterEach(() => cleanup());
const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";

const c = (t: number, p: number) => ({ this: t, prev: p, change: t - p, pct: p >= 20 ? Math.round(((t - p) * 1000) / p) / 10 : null, small_base: p < 20 });
const cmp = (v: [number, number], s: [number, number] = [0, 0], a: [number, number] = [0, 0]) => ({
  visits: c(...v), people: c(...v), searched: c(0, 0), alert_signups: c(...s), alert_confirmed: c(0, 0), shared: c(0, 0), applied: c(...a), signed_up: c(0, 0),
});
const BASE_STAGE = (o: Record<string, unknown>) => ({ visits: 0, people: 0, searched: 0, alert_signups: 0, alert_confirmed: 0, shared: 0, applied: 0, signed_up: 0, ...o });
const WEEK: Row = {
  totals: cmp([1240, 1000], [12, 3], [40, 50]),
  by_group: [
    { key: "search", label: "Search engines", ...cmp([1200, 990], [10, 3], [40, 50]) },
    { key: "ai", label: "AI assistants", ...cmp([6, 3]) },
    { key: "other_site", label: "Other sites", ...cmp([34, 7], [2, 0]) },
  ],
  by_family: [
    { key: "field", label: "Field pages", ...cmp([1000, 800], [12, 3], [40, 50]) },
    { key: "home", label: "Home", ...cmp([240, 200]) },
    { key: "city", label: "City pages", ...cmp([0, 0]) },
  ],
  new_hosts: [{ host: "newblog.example", group: "other_site", group_label: "Other sites", visits: 27 }, { host: "tiny.example", group: "social", group_label: "Social", visits: 1 }],
  new_host_rows: 3, new_hosts_count: 3, new_host_visits: 29, new_hosts_listed_max: 2,
  this_week: { from: "2026-12-20T15:00:00Z", to: "2026-12-27T15:00:00Z" },
  week_before: { from: "2026-12-13T15:00:00Z", to: "2026-12-20T15:00:00Z" },
  lookback: { from: "2026-11-22T15:00:00Z", to: "2026-12-20T15:00:00Z" },
  min_base: 20,
  as_of: "2026-12-27T15:00:01Z",
  basis: { humans: "bots left out" },
};
const GF = { totals: BASE_STAGE({ visits: 1 }), by_group: [], by_family: [], range: { from: "2026-12-20T15:00:00Z", to: "2026-12-27T15:00:00Z" }, as_of: "2026-12-27T15:00:01Z", basis: {} };

describe("the get_found_week view", () => {
  const harness = () => {
    const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
    const rpc = async (fn: string, args: Record<string, unknown>): Promise<RpcResult> => { calls.push({ fn, args }); return { data: { fn }, error: null }; };
    const handle = makeHandler({ accepted: (k) => k === "right", rpc, now: () => NOW_MS });
    const post = (b: unknown, key = "right") => handle(new Request("https://x.test/functions/v1/analytics-dashboard", { method: "POST", body: JSON.stringify(b), headers: { "x-admin-key": key } }));
    return { calls, post };
  };

  it("is offered by build 2026-12-31.2 in both files, answers only the owner, and calls its reader with the range's end only", async () => {
    expect(VIEWS as readonly string[]).toContain("get_found_week");
    expect(VIEWS as readonly string[]).toContain("get_found");
    expect(FN_BUILD).toBe("analytics-dashboard.2026-12-31.2");
    expect(readFileSync(resolve(ROOT, "supabase/functions/analytics-dashboard/index.ts"), "utf8")).toContain('if (FN_BUILD !== "analytics-dashboard.2026-12-31.2")');
    const h = harness();
    expect((await h.post({ view: "get_found_week" }, "wrong")).status).toBe(401);
    expect(h.calls).toEqual([]);
    const r = await h.post({ view: "get_found_week", from: "2026-12-20T15:00:00Z", to: "2026-12-27T15:00:00Z", filter: { humans_only: false, source: "organic" } });
    expect(r.status).toBe(200);
    expect(h.calls).toEqual([{ fn: "analytics_get_found_week", args: { p_to: "2026-12-27T15:00:00.000Z", p_filter: { humans_only: false, source: "organic" } } }]);
    const decl = /CREATE OR REPLACE FUNCTION public\.analytics_get_found_week\(([^)]*)\)/.exec(MIGRATION);
    for (const k of Object.keys(h.calls[0].args)) expect(decl![1]).toMatch(new RegExp(`\\b${k}\\b`));
  });

  it("is not part of view all", async () => {
    const h = harness();
    await h.post({ view: "all" });
    expect(h.calls.map((x) => x.fn)).not.toContain("analytics_get_found_week");
  });
});

describe("the change, as the owner reads it", () => {
  it("is a count under a base of 20, with the server's percent from it", () => {
    expect(changeLabel(c(6, 3))).toBe("+3");
    expect(changeLabel(c(0, 19))).toBe("−19");
    expect(changeLabel(c(5, 5))).toBe("0");
    expect(changeLabel(c(30, 20))).toBe("+10 (+50%)");
    expect(changeLabel(c(1240, 1000))).toBe("+240 (+24%)");
    expect(changeLabel({ change: -12, pct: -8.5 })).toBe("−12 (−8.5%)");
    expect(changeLabel(undefined)).toBe("—");
    expect(weekRow({ key: "ai", label: "AI assistants", ...cmp([6, 3]) })).toMatchObject({ label: "AI assistants", visits_this: 6, visits_prev: 3, visits_change: "+3" });
    expect(getFoundWeekQuery({ from: "x", to: "y", filter: { humans_only: false } }, NOW_MS)).toEqual({ from: "2026-12-20T15:00:00.000Z", to: "2026-12-27T15:00:00.000Z", filter: { humans_only: false } });
    expect(weekNotApplied("analytics_get_found_week: Could not find the function public.analytics_get_found_week(p_filter, p_to) in the schema cache")).toBe(true);
    expect(weekNotApplied("analytics_get_found: Could not find the function")).toBe(false);
  });
});

describe("the panel in Sources", () => {
  const panel = (el: HTMLElement) => el.querySelector("#get-found-week") as HTMLElement;

  it("shows both weeks per source and per landing page, a percent only on a base of 20+, and the new hosts", async () => {
    const invoke = server({ get_found: () => GF, get_found_week: () => WEEK });
    const { container } = renderAt("?s=sources", invoke);
    await waitFor(() => expect(panel(container).querySelector('[data-table="get_found_week_by_group"]')).toBeTruthy());
    const asked = (invoke as unknown as { mock: { calls: unknown[][] } }).mock.calls.filter((x) => x[0] === "get_found_week").map((x) => x[1] as Row);
    expect(asked[0]).toMatchObject({ to: "2026-12-27T15:00:00.000Z" });
    const p = panel(container);
    expect(text(p.querySelector('[data-gfw-total="visits"]'))).toBe("Visits1,240 vs 1,000 · +240 (+24%)");
    expect(text(p.querySelector('[data-gfw-total="alert_signups"]'))).toBe("Alert sign-ups12 vs 3 · +9");
    const group = text(p.querySelector('[data-table="get_found_week_by_group"]'));
    expect(group).toContain("Search engines");
    expect(group).toContain("+210 (+21.2%)");
    expect(group).toContain("AI assistants");
    expect(group).not.toMatch(/\+100%|\+385\.7%/); // 3 -> 6 and 7 -> 34: bases under 20, counts only
    expect(group).toContain("+27");
    const fam = text(p.querySelector('[data-table="get_found_week_by_family"]'));
    expect(fam).toContain("Field pages");
    expect(fam).toContain("+200 (+25%)");
    expect(fam).toContain("City pages");
    expect(text(p.querySelector("[data-gfw-hosts]"))).toContain("3 hosts; the 2 rows with the most visits of 3; host only");
    const hosts = text(p.querySelector('[data-table="get_found_week_new_hosts"]'));
    expect(hosts).toContain("newblog.example");
    expect(hosts).toContain("tiny.example");
    expect(text(p)).toContain("a percent only on a base of 20+");
  });

  it("says when no host is new", async () => {
    const { container } = renderAt("?s=sources", server({ get_found: () => GF, get_found_week: { ...WEEK, new_hosts: [], new_host_rows: 0, new_hosts_count: 0, new_host_visits: 0 } }));
    await waitFor(() => expect(panel(container).querySelector('[data-table="get_found_week_by_group"]')).toBeTruthy());
    expect(text(panel(container))).toContain("No referring site this week is new");
    expect(text(panel(container).querySelector("[data-gfw-hosts]"))).toContain("0 hosts");
  });

  it("failed, not on the server, and not applied each look like themselves, and the panel above keeps working", async () => {
    let calls = 0;
    const a = renderAt("?s=sources", server({ get_found: () => GF, get_found_week: () => { calls++; if (calls === 1) throw new DashboardError("analytics_get_found_week: canceling statement due to statement timeout", 502); return WEEK; } }));
    await waitFor(() => expect(panel(a.container).querySelector('[data-state="error"]')).toBeTruthy());
    expect(text(panel(a.container))).toContain("statement timeout");
    fireEvent.click(panel(a.container).querySelector('[data-state="error"] button') as HTMLElement);
    await waitFor(() => expect(panel(a.container).querySelector('[data-table="get_found_week_by_group"]')).toBeTruthy());
    cleanup();
    const b = renderAt("?s=sources", server({ get_found: () => GF }));
    await waitFor(() => expect(panel(b.container).querySelector('[data-state="unavailable"]')).toBeTruthy());
    expect(text(panel(b.container))).toContain("2026-12-31.2");
    expect(b.container.querySelector("#get-found [data-gf-totals]")).toBeTruthy();
    cleanup();
    const d = renderAt("?s=sources", server({ get_found: () => GF, get_found_week: new DashboardError("analytics_get_found_week: Could not find the function public.analytics_get_found_week(p_filter, p_to) in the schema cache", 502) }));
    await waitFor(() => expect(panel(d.container).querySelector('[data-state="unavailable"]')).toBeTruthy());
    expect(text(panel(d.container))).toContain("20261231060000");
  });
});

describe("the weekly report", () => {
  it("prints week on week per source and per landing page, counts under a base of 20, and the new hosts", () => {
    const out = formatReport({ week: { data: GF }, wow: { data: WEEK } });
    expect(out).toContain("WEEK ON WEEK (the last 7 days against the 7 before;");
    expect(out).toContain("a percent only when the week before had at least 20");
    expect(out).toMatch(/Totals\s+1,240\s+1,000\s+\+240 \(\+24\.0%\)\s+12\s+3\s+\+9\s+0\s+0\s+0\s+40\s+50\s+−10 \(−20\.0%\)\s*\n/);
    expect(out).toContain("WEEK ON WEEK BY WHERE THEY CAME FROM");
    expect(out).toMatch(/AI assistants\s+6\s+3\s+\+3\s/);
    expect(out).toMatch(/Other sites\s+34\s+7\s+\+27\s/);
    expect(out).toContain("WEEK ON WEEK BY THE PAGE THEY LANDED ON");
    expect(out).toMatch(/Field pages\s+1,000\s+800\s+\+200 \(\+25\.0%\)/);
    expect(out).toContain("NEW REFERRING HOSTS THIS WEEK (host only; no visit of the 28 days before this week came from it; 3 hosts, 29 visits; the 2 rows with the most visits of 3)");
    expect(out).toMatch(/newblog\.example\s+Other sites\s+27/);
    expect(out).not.toMatch(/\+100(\.0)?%|\+285\.7%|\+386%/);
  });

  it("says the week is not compared yet when the server or the database has no get_found_week", () => {
    expect(formatReport({ week: GF })).toContain("not compared yet: no get_found_week answer (analytics-dashboard 2026-12-31.2 and migration 20261231060000)");
    expect(formatReport({ week: GF, wowError: "analytics-dashboard answered 400: view must be one of …" })).toContain("not compared yet: analytics-dashboard answered 400");
    expect(weekAnswerOf({ error: "Unauthorized" })).toBeNull();
    expect(weekAnswerOf("not json")).toBeNull();
    expect(weekAnswerOf({ x: '{"this_week": broken' })).toBeNull();
    expect(weekAnswerOf([{ analytics_get_found_week: JSON.stringify(WEEK) }])).toMatchObject({ min_base: 20 });
  });

  it("keeps the totals' change column to the same rule", () => {
    expect(MIN_BASE).toBe(20);
    expect([change(6, 3), change(0, 0), change(3, 19), change(30, 20), change(10, 40), change(25, 25)]).toEqual(["+3", "0", "−16", "+50%", "−75%", "0%"]);
    expect([changeOf(c(6, 3)), changeOf(c(30, 20)), changeOf(null)]).toEqual(["+3", "+10 (+50.0%)", "—"]);
    const src = readFileSync(resolve(ROOT, "scripts/get-found-weekly-report.mjs"), "utf8");
    expect(src).toContain('"get_found_week"');
    expect(src).toContain("analytics_get_found_week(");
    expect(src).not.toMatch(/writeFileSync|appendFileSync/);
    expect(src).not.toMatch(/ADMIN_DASHBOARD_PASSWORD/);
    const sql = readFileSync(resolve(ROOT, "scripts/get-found-weekly-report.sql"), "utf8");
    expect(sql).toContain("analytics_get_found_week(now(), '{}'::jsonb)");
  });
});
