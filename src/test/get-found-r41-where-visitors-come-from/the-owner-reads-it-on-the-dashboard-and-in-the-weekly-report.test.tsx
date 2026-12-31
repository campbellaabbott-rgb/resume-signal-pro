/**
 * GET FOUND ROUND 41, THE READERS: the analytics-dashboard function's
 * get_found view (owner only, bounded, its own reader, not in "all"), the
 * Sources section's "Where visitors come from and what they do" panel in
 * every state, and the weekly report's text, which prints the numbers it was
 * handed and runs the reader read-only.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { FN_BUILD, VIEWS, makeHandler, type RpcResult } from "../../../supabase/functions/analytics-dashboard/handler";
import { DashboardError, type Row } from "@/pages/admin/analytics/api";
import { GET_FOUND_WINDOWS, getFoundQuery, notApplied } from "@/pages/admin/analytics/getfound";
import { NOW_MS, RO, renderAt, server } from "../analytics-v2-ui/fixture";
import { answerOf, formatReport, pgEnvOf, table, windowsAt } from "../../../scripts/get-found-weekly-report.mjs";

const ROOT = resolve(__dirname, "../../..");
const MIGRATION = readFileSync(resolve(ROOT, "supabase/migrations/20261231040000_where_visitors_come_from_and_what_they_do.sql"), "utf8");
beforeEach(() => { (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= RO; });
afterEach(() => cleanup());
const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";

const stage = (visits: number, rest: Partial<Record<string, number>> = {}) => ({
  visits, people: rest.people ?? visits, searched: 0, alert_signups: 0, alert_confirmed: 0, shared: 0, applied: 0, signed_up: 0, ...rest,
});
const ANSWER: Row = {
  totals: stage(1234567, { people: 900000, searched: 5000, alert_signups: 80, alert_confirmed: 40, shared: 7, applied: 300, signed_up: 2 }),
  by_group: [
    { key: "search", label: "Search engines", ...stage(1000000, { alert_signups: 60, alert_confirmed: 30, applied: 200 }) },
    { key: "ai", label: "AI assistants", ...stage(234567, { alert_signups: 20, alert_confirmed: 11, applied: 100, shared: 7, searched: 5000, signed_up: 2, people: 1 }) },
    { key: "social", label: "Social", ...stage(0) },
  ],
  by_family: [
    { key: "field_city", label: "Field × city pages", ...stage(1234000, { alert_signups: 79, alert_confirmed: 40 }) },
    { key: "posting", label: "Postings", ...stage(567, { alert_signups: 1, alert_confirmed: 1 }) },
    { key: "city", label: "City pages", ...stage(0) },
  ],
  by_host: [{ group: "search", group_label: "Search engines", host: "google.com", visits: 999, people: 990, alert_signups: 3, alert_confirmed: 2, shared: 0, applied: 9 }],
  hosts: 12,
  shares_recorded: { posting_share: true, page_share: false },
  unattributed: { searched: 4, alert_signups: 1, shared: 0, applied: 6, signed_up: 0, confirmations: 3, confirmations_joined: 41 },
  alerts_table: { available: true, created: 95, created_then_confirmed: 50, confirmed_in_range: 48, by_page_family: [{ family: "field_city", created: 90, created_then_confirmed: 47 }] },
  alert_surfaces: [{ surface: "lander", visits: 70 }, { surface: "board", visits: 11 }],
  range: { from: "2026-12-20T15:00:00Z", to: "2026-12-27T15:00:00Z" },
  as_of: "2026-12-27T15:00:01Z",
  basis: { humans: "bots left out" },
};

describe("the get_found view", () => {
  const harness = () => {
    const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
    const rpc = async (fn: string, args: Record<string, unknown>): Promise<RpcResult> => { calls.push({ fn, args }); return { data: { fn }, error: null }; };
    const handle = makeHandler({ accepted: (k) => k === "right", rpc, now: () => NOW_MS });
    const post = (b: unknown, key = "right") => handle(new Request("https://x.test/functions/v1/analytics-dashboard", { method: "POST", body: JSON.stringify(b), headers: { "x-admin-key": key } }));
    return { calls, post };
  };

  it("is offered by build 2026-12-31.1, answers only the owner, and calls its reader with arguments the reader declares", async () => {
    expect(VIEWS as readonly string[]).toContain("get_found");
    // Round 43 moved the build to 2026-12-31.2 (get_found_week); get_found is unchanged.
    expect(FN_BUILD).toBe("analytics-dashboard.2026-12-31.2");
    const h = harness();
    expect((await h.post({ view: "get_found" }, "wrong")).status).toBe(401);
    expect(h.calls).toEqual([]);
    const r = await h.post({ view: "get_found", from: "2026-12-20T15:00:00Z", to: "2026-12-27T15:00:00Z", filter: { humans_only: false, source: "organic" }, args: { limit: 9999 } });
    expect(r.status).toBe(200);
    expect(h.calls).toEqual([{ fn: "analytics_get_found", args: { p_from: "2026-12-20T15:00:00.000Z", p_to: "2026-12-27T15:00:00.000Z", p_filter: { humans_only: false, source: "organic" }, p_limit: 50 } }]);
    const decl = /CREATE OR REPLACE FUNCTION public\.analytics_get_found\(([^)]*)\)/.exec(MIGRATION);
    for (const k of Object.keys(h.calls[0].args)) expect(decl![1]).toMatch(new RegExp(`\\b${k}\\b`));
  });

  it("reads at most 92 days", async () => {
    const h = harness();
    expect((await h.post({ view: "get_found", from: "2026-09-01T00:00:00Z", to: "2026-12-27T00:00:00Z" })).status).toBe(400);
    expect(h.calls).toEqual([]);
  });

  it("is not part of view all, so a slow reader never holds the page", async () => {
    const h = harness();
    await h.post({ view: "all" });
    expect(h.calls.map((c) => c.fn)).not.toContain("analytics_get_found");
  });
});

describe("the panel's window", () => {
  it("is the last 7 or 28 days to the moment it was asked, with the page's filters", () => {
    expect(GET_FOUND_WINDOWS).toEqual([7, 28]);
    const q = getFoundQuery({ from: "x", to: "y", filter: { humans_only: false } }, 28, NOW_MS);
    expect(q).toEqual({ from: "2026-11-29T15:00:00.000Z", to: "2026-12-27T15:00:00.000Z", filter: { humans_only: false } });
    expect(notApplied("analytics_get_found: Could not find the function public.analytics_get_found(p_from) in the schema cache")).toBe(true);
    expect(notApplied("analytics_get_found: canceling statement due to statement timeout")).toBe(false);
  });
});

describe("the panel in Sources", () => {
  const panel = (c: HTMLElement) => c.querySelector("#get-found") as HTMLElement;

  it("shows every number it was handed, zeros as 0, and both bases beside it", async () => {
    const asked: Array<Record<string, unknown>> = [];
    const invoke = server({ get_found: () => ANSWER });
    const { container } = renderAt("?s=sources", invoke);
    await waitFor(() => expect(panel(container).querySelector('[data-table="get_found_by_group"]')).toBeTruthy());
    for (const c of (invoke as unknown as { mock: { calls: unknown[][] } }).mock.calls) if (c[0] === "get_found") asked.push(c[1] as Record<string, unknown>);
    expect(asked[0]).toMatchObject({ from: "2026-12-20T15:00:00.000Z", to: "2026-12-27T15:00:00.000Z" });
    const p = panel(container);
    expect(text(p.querySelector('[data-gf-total="visits"]'))).toBe("Visits1,234,567");
    expect(text(p.querySelector('[data-gf-total="alert_confirmed"]'))).toBe("Confirmed40");
    const group = text(p.querySelector('[data-table="get_found_by_group"]'));
    expect(group).toContain("Search engines");
    expect(group).toContain("1,000,000");
    expect(group).toContain("Social");
    const fam = text(p.querySelector('[data-table="get_found_by_family"]'));
    expect(fam).toContain("Field × city pages");
    expect(fam).toContain("1,234,000");
    expect(fam).toContain("50.6%"); // 40 confirmed of 79 sign-ups
    expect(fam).not.toContain("not recorded");
    expect(text(p.querySelector("[data-gf-shares-note]"))).toContain("Shared counts shares made on postings only");
    expect(text(p.querySelector("[data-gf-hosts]"))).toContain("the 1 with the most visits of 12");
    expect(text(p.querySelector('[data-table="get_found_by_host"]'))).toContain("google.com");
    expect(text(p.querySelector('[data-gf-un="confirmations"]'))).toBe("Confirmations not joined: 3");
    expect(text(p.querySelector("[data-gf-alerts-totals]"))).toBe("Created 95, of them confirmed since 50 (52.6%); confirmed in the window 48");
    expect(text(p.querySelector("[data-gf-alerts-pages]"))).toBe("Field × city pages: 90 created, 47 confirmed");
    expect(text(p.querySelector("[data-gf-surfaces]"))).toContain("lander 70 · board 11");
    expect(text(p)).toContain("Humans only");
  });

  it("asks again for 28 days when the window is switched", async () => {
    const seen: string[] = [];
    const invoke = server({ get_found: () => ANSWER });
    const { container } = renderAt("?s=sources", invoke);
    await waitFor(() => expect(panel(container).querySelector('[data-table="get_found_by_group"]')).toBeTruthy());
    fireEvent.click(Array.from(panel(container).querySelectorAll("[data-gf-window] button")).find((b) => b.textContent === "28 days") as HTMLElement);
    await waitFor(() => {
      for (const c of (invoke as unknown as { mock: { calls: unknown[][] } }).mock.calls) if (c[0] === "get_found") seen.push(String((c[1] as Row).from));
      expect(seen).toContain("2026-11-29T15:00:00.000Z");
    });
    expect(panel(container).querySelector('[aria-pressed="true"]')?.textContent).toBe("28 days");
  });

  it("an empty window says so and still shows the zeros", async () => {
    const empty = { ...ANSWER, totals: stage(0, { people: 0 }), by_host: [], hosts: 0, alerts_table: { available: false, reason: "public.job_alerts does not exist" } };
    const { container } = renderAt("?s=sources", server({ get_found: empty }));
    await waitFor(() => expect(panel(container).querySelector('[data-state="empty"]')).toBeTruthy());
    expect(text(panel(container).querySelector('[data-gf-total="visits"]'))).toBe("Visits0");
    expect(text(panel(container))).toContain("No visit began in this window");
    expect(text(panel(container).querySelector("[data-gf-alerts-off]"))).toBe("Not read: public.job_alerts does not exist.");
  });

  it("failed, not on the server, and not applied each look like themselves", async () => {
    let calls = 0;
    const a = renderAt("?s=sources", server({ get_found: () => { calls++; if (calls === 1) throw new DashboardError("analytics_get_found: canceling statement due to statement timeout", 502); return ANSWER; } }));
    await waitFor(() => expect(panel(a.container).querySelector('[data-state="error"]')).toBeTruthy());
    expect(text(panel(a.container))).toContain("statement timeout");
    fireEvent.click(panel(a.container).querySelector('[data-state="error"] button') as HTMLElement);
    await waitFor(() => expect(panel(a.container).querySelector('[data-table="get_found_by_group"]')).toBeTruthy());
    cleanup();
    const b = renderAt("?s=sources", server());
    await waitFor(() => expect(panel(b.container).querySelector('[data-state="unavailable"]')).toBeTruthy());
    expect(text(panel(b.container))).toContain("2026-12-31.1");
    cleanup();
    const c = renderAt("?s=sources", server({ get_found: new DashboardError("analytics_get_found: Could not find the function public.analytics_get_found(p_filter, p_from, p_limit, p_to) in the schema cache", 502) }));
    await waitFor(() => expect(panel(c.container).querySelector('[data-state="unavailable"]')).toBeTruthy());
    expect(text(panel(c.container))).toContain("20261231040000");
  });
});

describe("the weekly report", () => {
  it("prints the numbers it was handed, for three windows, and the change week on week", () => {
    const prev = { ...ANSWER, totals: stage(1000, { alert_signups: 40 }), range: { from: "2026-12-13T15:00:00Z", to: "2026-12-20T15:00:00Z" } };
    const out = formatReport({ week: { data: ANSWER }, prev: JSON.stringify(prev), month: [ANSWER] });
    expect(out).toMatch(/^RESUME BOOSTER: WHERE VISITORS COME FROM AND WHAT THEY DO\n/);
    expect(out).toMatch(/Visits\s+1,234,567\s+1,000\s+\+123357%\s+1,234,567/);
    expect(out).toMatch(/Alert sign-ups\s+80\s+40\s+\+100%\s+80/);
    expect(out).toContain("Sign-ups ÷ visits: 0.0% · confirmed ÷ sign-ups: 50.0%");
    expect(out).toContain("BY WHERE THEY CAME FROM (last 7 days)");
    expect(out).toContain("BY THE PAGE THEY LANDED ON (last 28 days)");
    expect(out).toMatch(/Social\s+0\s+0\s+0/);
    expect(out).toMatch(/Search engines\s+google\.com\s+999\s+990\s+3\s+2\s+0\s+9/);
    expect(out).toContain("the 1 with the most visits of 12");
    expect(out).toContain("confirmations not joined to a sign-up 3 (joined: 41)");
    expect(out).toContain("created 95, of them confirmed since 50 (52.6%); confirmed in the window 48");
    expect(out).toContain("Field × city pages: 90 created, 47 confirmed");
    expect(out).toContain("sign-ups by the box they came from (visits): lander 70 · board 11");
    expect(out).toContain("Dec 27, 2026");
    expect(out).toMatch(/City pages\s+0\s+0\s+0\s+0\s+0\s+0\s+0\s+0/);
    expect(out).toContain("Shared counts shares made on postings only");
    expect(pgEnvOf("postgresql://postgres.abc:p%40ss@db.example.test:6543/postgres?sslmode=require")).toEqual({
      PGHOST: "db.example.test", PGPORT: "6543", PGUSER: "postgres.abc", PGPASSWORD: "p@ss", PGDATABASE: "postgres", PGSSLMODE: "require" });
  });

  it("says what is missing instead of printing a zero for it", () => {
    const out = formatReport({ week: { ...ANSWER, by_group: undefined, alerts_table: { available: false, reason: "public.job_alerts does not exist" } } });
    expect(out).toContain("the server sent no rows for this part");
    expect(out).toContain("not read: public.job_alerts does not exist");
    expect(() => answerOf({ error: "Unauthorized" })).toThrow(/not an analytics_get_found answer/);
  });

  it("asks for three windows ending now, lays columns out evenly, and reads only", () => {
    const w = windowsAt(NOW_MS);
    expect(w.map((x: { from: string; to: string }) => [x.from, x.to])).toEqual([
      ["2026-12-20T15:00:00.000Z", "2026-12-27T15:00:00.000Z"], ["2026-12-13T15:00:00.000Z", "2026-12-20T15:00:00.000Z"], ["2026-11-29T15:00:00.000Z", "2026-12-27T15:00:00.000Z"],
    ]);
    expect(table(["a", "bb"], [["ccc", "1"]])).toBe("a    bb\nccc   1");
    const src = readFileSync(resolve(ROOT, "scripts/get-found-weekly-report.mjs"), "utf8");
    expect(src).toContain("BEGIN READ ONLY");
    // Round 43: the view is a parameter whose default is get_found (get_found_week is asked for by name).
    expect(src).toMatch(/view = "get_found"[,)]/);
    // The admin key comes from the shell only; nothing writes it.
    expect(src).not.toMatch(/writeFileSync|appendFileSync/);
    expect(src).not.toMatch(/ADMIN_DASHBOARD_PASSWORD/);
    const sql = readFileSync(resolve(ROOT, "scripts/get-found-weekly-report.sql"), "utf8");
    expect(sql.replace(/--.*$/gm, "")).not.toMatch(/\b(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|GRANT|TRUNCATE)\b/i);
  });
});
