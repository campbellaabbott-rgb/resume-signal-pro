/**
 * ZERO, NO DATA, FAILED AND NOT-YET-AVAILABLE NEVER LOOK ALIKE. The server
 * answers each part of "all" on its own (errors.<part>); a failed part shows
 * "failed" with its message on its own cards and in one banner, never a 0. A
 * part the server did not send reads "no data". A real 0 reads "0". A view the
 * server does not offer yet (400 "view must be one of") reads "not available
 * yet". A failed comparison says "compare failed" and keeps the number.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, waitFor } from "@testing-library/react";
import { ALL, OVERVIEW, RO, kpi, renderAt, server } from "./fixture";
import { DashboardError, isUnknownView, partOf } from "@/pages/admin/analytics/api";

beforeEach(() => { (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= RO; });
afterEach(() => cleanup());
const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";

describe("the three states of a part", () => {
  it("partOf tells ok, failed and absent apart, and a 0 is ok", () => {
    expect(partOf({ a: 0, errors: {} }, "a")).toEqual({ state: "ok", data: 0 });
    expect(partOf({ errors: { a: "timeout" } }, "a")).toEqual({ state: "failed", error: "timeout" });
    expect(partOf({ errors: {} }, "a")).toEqual({ state: "absent" });
    expect(partOf(null, "a")).toEqual({ state: "absent" });
  });

  it("an unknown view is told from every other refusal", () => {
    expect(isUnknownView(new DashboardError("view must be one of all, overview", 400))).toBe(true);
    expect(isUnknownView(new DashboardError("dim must be one of route", 400))).toBe(false);
    expect(isUnknownView(new DashboardError("view must be one of", 502))).toBe(false);
    expect(isUnknownView(new Error("boom"))).toBe(false);
  });
});

describe("on the page", () => {
  it("a failed overview part: its tiles say failed with the message, the others keep their numbers, the banner counts it", async () => {
    const { overview: _o, ...rest } = ALL;
    const all = { ...rest, errors: { overview: "analytics_overview: canceling statement due to statement timeout" } };
    const { container } = renderAt("?s=overview", server({ all }));
    await waitFor(() => expect(kpi(container, "visitors")?.getAttribute("data-kpi-state")).toBe("failed"));
    const v = kpi(container, "visitors")!;
    expect(v.querySelector("[data-kpi-value]")).toBeNull();
    expect(v.querySelector('[data-stat="failed"]')?.getAttribute("title")).toContain("statement timeout");
    expect(text(v)).not.toMatch(/\b0\b/);
    expect(text(kpi(container, "sign_ups")?.querySelector("[data-kpi-value]"))).toBe("9");
    const banner = container.querySelector("[data-parts-failed]")!;
    expect(banner.getAttribute("data-parts-failed")).toBe("1");
    expect(text(banner)).toContain("overview");
    expect(container.querySelector('section[aria-label="Every day"] [data-state="error"]')).not.toBeNull();
  });

  it("a part the server did not send reads no data; a real zero reads 0", async () => {
    const { agents: _a, ...rest } = ALL;
    const all = { ...rest, overview: { ...OVERVIEW, fits: 0 } };
    const { container } = renderAt("?s=overview", server({ all }));
    await waitFor(() => expect(kpi(container, "mcp")?.getAttribute("data-kpi-state")).toBe("absent"));
    expect(text(kpi(container, "mcp")!.querySelector('[data-stat="absent"]'))).toBe("no data");
    expect(text(kpi(container, "fits")!.querySelector("[data-kpi-value]"))).toBe("0");
  });

  it("a comparison that failed says so and keeps the number", async () => {
    const { container } = renderAt("?s=overview", server({ overview: new DashboardError("analytics_overview: boom", 502) }));
    await waitFor(() => expect(kpi(container, "visitors")?.querySelector('[data-compare="failed"]')).not.toBeNull());
    expect(text(kpi(container, "visitors")!.querySelector("[data-kpi-value]"))).toBe("61");
    expect(kpi(container, "visitors")!.querySelector('[data-compare="failed"]')!.getAttribute("title")).toContain("boom");
  });

  it("compare off: no delta and no comparison read", async () => {
    const invoke = server();
    const { container } = renderAt("?s=overview&cmp=0", invoke);
    await waitFor(() => expect(text(kpi(container, "visitors")?.querySelector("[data-kpi-value]"))).toBe("61"));
    expect(container.querySelector("[data-delta]")).toBeNull();
    expect(invoke.mock.calls.some((c) => c[0] === "overview")).toBe(false);
    expect(container.querySelector("[data-compare-range]")).toBeNull();
  });

  it("visits the server did not send read 'no data', not an error and not a 0 (round 2: the sessions part of all)", async () => {
    const { container } = renderAt("?s=overview", server());
    await waitFor(() => expect(container.querySelector('#sessions [data-sessions="sessions"] [data-stat="absent"]')).not.toBeNull());
    expect(container.querySelector('#sessions [data-state="error"]')).toBeNull();
    expect(text(container.querySelector("#sessions"))).toContain("no data");
  });

  it("the same card fills in once the server sends its visits", async () => {
    const all = { ...ALL, sessions: { sessions: 83, with_page_view: 80, bounces: 32, bounce_rate: 0.4, by_source: [], by_device: [], distribution: { median_s: 12.5, p90_s: 300, events_per_session_median: 6, buckets: [{ bucket: "1-10s", sessions: 30 }] }, list: [] } };
    const { container } = renderAt("?s=overview", server({ all }));
    await waitFor(() => expect(text(container.querySelector('#sessions [data-sessions="sessions"] [data-kpi-value]'))).toBe("83"));
    expect(text(container.querySelector('#sessions [data-sessions="bounce_rate"] [data-kpi-value]'))).toBe("40");
  });

  it("the rollup check that fails shows its error, not a skeleton forever", async () => {
    const { container } = renderAt("?s=quality", server({ rollup_check: new DashboardError("analytics_rollup_check: gone", 502) }));
    await waitFor(() => expect(container.querySelector('section[aria-label="Daily totals against raw rows"] [data-state="error"]')).not.toBeNull());
    expect(text(container.querySelector('section[aria-label="Daily totals against raw rows"]'))).toContain("gone");
  });

  it("Data quality lists every failed part with its message", async () => {
    const all = { ...ALL, errors: { searches: "analytics_searches: x", paths: "analytics_paths: y" } };
    const { container } = renderAt("?s=quality", server({ all }));
    await waitFor(() => expect(container.querySelector("[data-part-errors]")).not.toBeNull());
    expect(container.querySelectorAll("[data-part-errors] li")).toHaveLength(2);
    expect(text(container.querySelector("[data-part-errors]"))).toContain("analytics_paths: y");
  });

  it("a failed searches part: the search tiles say failed, not 0", async () => {
    const { searches: _s, ...rest } = ALL;
    const { container } = renderAt("?s=searches", server({ all: { ...rest, errors: { searches: "analytics_searches: boom" } } }));
    await waitFor(() => expect(container.querySelector('[data-search-tile="searches"] [data-stat="failed"]')).not.toBeNull());
    expect(container.querySelector('[data-search-tile="searches"] [data-kpi-value]')).toBeNull();
  });

  it("live that fails shows failed on its tiles, not a dash", async () => {
    const { container } = renderAt("?s=live", server({ live: new DashboardError("analytics_live: down", 502) }));
    await waitFor(() => expect(container.querySelector('[data-live="actors"] [data-stat="failed"]')).not.toBeNull());
  });
});
