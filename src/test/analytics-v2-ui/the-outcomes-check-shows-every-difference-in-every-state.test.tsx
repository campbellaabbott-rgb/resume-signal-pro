/**
 * ROUND 6'S PANEL IN EVERY STATE: "Outcomes checked against their own
 * tables" in Data quality. Drawn from answers that are empty, one row, a full
 * set with differences, huge, failed, not on the server, not applied and
 * slow; every number is the number handed, every difference is shown (0
 * included) and recomputed, and a card that differs from its table is said as
 * a reader fault, in words as well as colour. And R6-02: the Sign-ups card's
 * sparkline sits on the days the server counted.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { RO, renderAt, server } from "./fixture";
import { DashboardError, type Row } from "@/pages/admin/analytics/api";
import { diffShare, outcomeLines, OutcomesCheck, signed, type ViewState } from "@/pages/admin/analytics/outcomes";
import { kpisOf } from "@/pages/admin/analytics/insights";

beforeEach(() => { (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= RO; });
afterEach(() => cleanup());
const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";

const row = (key: string, kind: "card" | "events", d: number | null, s: number | null, status: string, extra: Row = {}, err: string | null = null): Row => ({
  key, label: key.replace(/_/g, " "), kind, dashboard_n: d, source_n: s, diff: d === null || s === null ? null : d - s, status, error: err,
  basis: { dashboard: `dashboard basis of ${key}`, source: status === "no_source" ? "none: no table" : `table basis of ${key}` }, extra,
});
const answer = (outcomes: Row[]): Row => ({ from: "2026-12-20T05:00:00Z", to: "2026-12-27T05:00:00Z", as_of: "2026-12-27T15:00:00Z", outcomes,
  summary: { checked: outcomes.length } });
const FULL = answer([
  row("sign_ups_card", "card", 9, 9, "match"),
  row("sign_up_events", "events", 7, 9, "differ", { events: 8, accounts_without_an_event: 2 }),
  row("tracker_card", "card", 4, 5, "differ"),
  row("fits", "events", 40, null, "no_source"),
  row("purchases", "events", null, null, "failed", {}, "webhook_events: permission denied"),
  row("applies", "events", 18, 18, "match"),
]);
const quality = (outcomes: unknown) => renderAt("?s=quality", server({ outcomes }));
const panel = (c: HTMLElement) => c.querySelector("#outcomes-check") as HTMLElement;
const cell = (c: HTMLElement, key: string, n: string) => text(c.querySelector(`[data-outcome="${key}"] [data-outcome-n="${n}"]`));

describe("outcomeLines", () => {
  it("keeps the server's numbers, recomputes the difference and lets the numbers decide the status", () => {
    const l = outcomeLines(FULL);
    expect(l.map((x) => [x.key, x.status, x.dashboard, x.source, x.diff])).toEqual([
      ["sign_ups_card", "match", 9, 9, 0], ["sign_up_events", "differ", 7, 9, -2], ["tracker_card", "differ", 4, 5, -1],
      ["fits", "no_source", 40, null, null], ["purchases", "failed", null, null, null], ["applies", "match", 18, 18, 0],
    ]);
    expect(l[1].notes).toEqual(["events: 8", "accounts with no sign_up event: 2"]);
    expect(l[4].error).toBe("webhook_events: permission denied");
    // A server that says "match" for numbers that differ is overruled, and one whose difference is not d − s is said so.
    const wrong = outcomeLines(answer([{ ...row("x", "card", 3, 5, "match"), diff: 0 }]))[0];
    expect([wrong.status, wrong.diff]).toEqual(["differ", -2]);
    expect(wrong.error).toMatch(/not dashboard − table/);
    expect(outcomeLines(answer([row("y", "card", null, 5, "match")]))[0].status).toBe("failed");
    expect(outcomeLines({})).toEqual([]);
  });

  it("writes a difference with its sign and its share of the table", () => {
    expect([signed(3), signed(-1234), signed(0), signed(null)]).toEqual(["+3", "−1,234", "0", "—"]);
    expect(diffShare(outcomeLines(FULL)[1])).toBe("−22.2%");
    expect(diffShare(outcomeLines(FULL)[0])).toBeNull();
  });
});

describe("the Outcomes panel in Data quality", () => {
  it("a full answer: each row's numbers, its difference shown plainly (0 too), its status in words and both bases", async () => {
    const { container } = quality(FULL);
    await waitFor(() => expect(panel(container).querySelector("[data-outcomes-table]")).toBeTruthy());
    const p = panel(container);
    expect(text(p.querySelector("[data-outcomes-summary]"))).toMatch(/^6 checked · 2 equal · 2 differ \(1 on a card\) · 1 with no table to recount · 1 failed/);
    expect([cell(p, "sign_ups_card", "dashboard"), cell(p, "sign_ups_card", "source"), cell(p, "sign_ups_card", "diff")]).toEqual(["9", "9", "0"]);
    expect(cell(p, "sign_up_events", "diff")).toBe("−2−22.2% of the table");
    expect(text(p.querySelector('[data-outcome="sign_up_events"] [data-outcome-status]'))).toBe("differ");
    expect(text(p.querySelector('[data-outcome="sign_up_events"] [data-outcome-notes]'))).toBe("events: 8 · accounts with no sign_up event: 2");
    expect(text(p.querySelector('[data-outcome="tracker_card"] [data-outcome-status]'))).toBe("differ (a reader fault)");
    expect(text(p.querySelector("[data-outcomes-fault]"))).toContain("tracker card (−1)");
    expect(p.querySelector("[data-outcomes-fault]")?.getAttribute("role")).toBe("alert");
    expect([cell(p, "fits", "dashboard"), cell(p, "fits", "source"), cell(p, "fits", "diff")]).toEqual(["40", "no table", "—"]);
    expect(text(p.querySelector('[data-outcome="fits"] [data-outcome-status]'))).toBe("no table");
    expect(text(p.querySelector('[data-outcome="purchases"] [data-outcome-status]'))).toBe("failedwebhook_events: permission denied");
    expect(text(p.querySelector('[data-outcome="applies"]'))).toContain("Dashboard: dashboard basis of applies");
    expect(text(p.querySelector('[data-outcome="applies"]'))).toContain("Table: table basis of applies");
    // Each row is a header cell, so a screen reader names the row with its numbers.
    expect(p.querySelectorAll("tbody th[scope=row]").length).toBe(6);
    expect(p.querySelector("caption")?.textContent).toMatch(/difference/);
  });

  it("a capped card list short of its table is said as a cap, not a reader fault; the panel's time is its own answer's", async () => {
    const { container } = quality(answer([row("checkouts_card", "card", 200, 205, "differ", { list_cap: 200 })]));
    await waitFor(() => expect(panel(container).querySelector("[data-outcomes-table]")).toBeTruthy());
    const p = panel(container);
    expect(text(p.querySelector('[data-outcome="checkouts_card"] [data-outcome-status]'))).toBe("differ (the card's list is capped)");
    expect(p.querySelector("[data-outcomes-fault]")).toBeNull();
    expect(text(p.querySelector("[data-outcomes-summary]"))).toMatch(/1 differ \(1 a capped list\)/);
    expect(text(p.querySelector("[data-as-of]"))).toMatch(/Data as of/);
  });

  it("one row that matches: no fault banner, the difference is 0", async () => {
    const { container } = quality(answer([row("sign_ups_card", "card", 0, 0, "match")]));
    await waitFor(() => expect(panel(container).querySelector("[data-outcomes-table]")).toBeTruthy());
    expect(text(panel(container).querySelector("[data-outcomes-summary]"))).toMatch(/^1 checked · 1 equal · 0 differ/);
    expect(panel(container).querySelector("[data-outcomes-fault]")).toBeNull();
    expect(cell(panel(container), "sign_ups_card", "diff")).toBe("0");
  });

  it("an answer with no row says so, never a table of nothing", async () => {
    const { container } = quality(answer([]));
    await waitFor(() => expect(panel(container).querySelector('[data-state="empty"]')).toBeTruthy());
    expect(text(panel(container))).toContain("The server checked no outcome for this range.");
  });

  it("huge numbers keep every digit and their difference", async () => {
    const { container } = quality(answer([row("applies", "events", 9_876_543_210, 9_876_543_000, "differ")]));
    await waitFor(() => expect(panel(container).querySelector("[data-outcomes-table]")).toBeTruthy());
    expect([cell(panel(container), "applies", "dashboard"), cell(panel(container), "applies", "source")]).toEqual(["9,876,543,210", "9,876,543,000"]);
    expect(cell(panel(container), "applies", "diff")).toMatch(/^\+210/);
  });

  it("failed: the message and Try again, which asks again", async () => {
    let calls = 0;
    const invoke = server({ outcomes: () => { calls++; if (calls === 1) throw new DashboardError("analytics_outcomes_reconcile: canceling statement due to statement timeout", 502); return FULL; } });
    const { container } = renderAt("?s=quality", invoke);
    await waitFor(() => expect(panel(container).querySelector('[data-state="error"]')).toBeTruthy());
    expect(text(panel(container))).toContain("statement timeout");
    fireEvent.click(panel(container).querySelector('[data-state="error"] button') as HTMLElement);
    await waitFor(() => expect(panel(container).querySelector("[data-outcomes-table]")).toBeTruthy());
  });

  it("a server without the view, and a database without the function, each say not available yet", async () => {
    const a = renderAt("?s=quality", server({ outcomes: new DashboardError("view must be one of all, overview, …", 400) }));
    await waitFor(() => expect(panel(a.container).querySelector('[data-state="unavailable"]')).toBeTruthy());
    expect(text(panel(a.container))).toContain("2026-12-30.1");
    cleanup();
    const b = renderAt("?s=quality", server({ outcomes: new DashboardError("analytics_outcomes_reconcile: Could not find the function public.analytics_outcomes_reconcile(p_from, p_to) in the schema cache", 502) }));
    await waitFor(() => expect(panel(b.container).querySelector('[data-state="unavailable"]')).toBeTruthy());
    expect(text(panel(b.container))).toContain("20261230150000");
  });

  it("slow: loading until it answers, and the rest of Data quality does not wait for it", async () => {
    const v: ViewState = { state: "loading", data: null, error: null, reload: () => undefined };
    const { container } = render(<OutcomesCheck v={v} tz="America/New_York" />);
    expect(container.querySelector('#outcomes-check [data-state="loading"]')).toBeTruthy();
    cleanup();
    const never = server({ outcomes: () => new Promise(() => undefined) });
    const r = renderAt("?s=quality", never);
    await waitFor(() => expect(r.container.querySelector("#capture-health")).toBeTruthy());
    expect(panel(r.container).querySelector('[data-state="loading"]')).toBeTruthy();
    // It is asked for on its own, for the page's range.
    expect((never as unknown as { mock: { calls: unknown[][] } }).mock.calls.some((c) => c[0] === "outcomes")).toBe(true);
  });
});

describe("R6-02: the Sign-ups card's sparkline is laid on the days the server counted", () => {
  const all = (signUps: Row): Row => ({ overview: { actors: 1, daily: [] }, existing: { sign_ups: signUps }, errors: {} });
  const days = { zone: ["2026-12-25", "2026-12-26"], utc: ["2026-12-26", "2026-12-27"] };
  it("v2 names its zone (the owner's days): the zone's days, said as that zone's", () => {
    const k = kpisOf(all({ in_range: 2, tz: "America/New_York", daily: [{ day: "2026-12-26", n: 2 }] }), { off: true }, days).find((x) => x.key === "sign_ups")!;
    expect([k.seriesBasis, k.seriesZone, k.series]).toEqual(["zone", "America/New_York", [0, 2]]);
    expect(k.definition).toMatch(/owner's \(America\/New_York\)/);
  });
  it("a page in another zone: the owner's days of the range, so no sign-up falls off the line", () => {
    // Tokyo midnight 1 Dec is 10:00 on 30 Nov in New York: the server's 30 Nov row is inside the range.
    const range = { from: "2026-11-30T15:00:00.000Z", to: "2026-12-02T15:00:00.000Z" };
    const k = kpisOf(all({ in_range: 3, tz: "America/New_York", daily: [{ day: "2026-11-30", n: 1 }, { day: "2026-12-02", n: 2 }] }), { off: true },
      { zone: ["2026-12-01", "2026-12-02"], utc: ["2026-11-30", "2026-12-01", "2026-12-02"], tz: "Asia/Tokyo", range }).find((x) => x.key === "sign_ups")!;
    expect(k.series).toEqual([1, 0, 2]);
    expect(k.series.reduce((a, b) => a + b, 0)).toBe(k.value);
  });
  it("an older server names none (UTC days): the UTC days, as before", () => {
    const k = kpisOf(all({ in_range: 2, daily: [{ day: "2026-12-26", n: 2 }] }), { off: true }, days).find((x) => x.key === "sign_ups")!;
    expect([k.seriesBasis, k.seriesZone, k.series]).toEqual(["utc", undefined, [2, 0]]);
  });
});
