/**
 * EVERY ROW OPENS ITS OWN VIEW, AND THE ADDRESS KEEPS IT. A source, country or
 * device becomes a global filter (in the address, sent to the server); a page
 * or a search term opens the drill-down with the rows the dashboard holds
 * about it, unchanged; a person opens their timeline (who= in the address),
 * grouped into visits. Keyboard shortcuts pick ranges and toggles; Esc closes.
 * Live pauses while the tab is hidden and reloads when it is shown again.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { DataTable } from "@/pages/admin/analytics/ui";
import { ALL, RO, TIMELINE, renderAt, server, where } from "./fixture";
import { routeRows, termRows } from "@/pages/admin/analytics/drill";
import { visitsOf, whoArgs } from "@/pages/admin/analytics/sections";
import { rows, toCsv, type Row } from "@/pages/admin/analytics/api";

beforeEach(() => { (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= RO; });
afterEach(() => cleanup());
const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";
const key = (k: string) => act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: k })); });
const lastAll = (invoke: { mock: { calls: unknown[][] } }) => [...invoke.mock.calls].reverse().find((c) => c[0] === "all")![1] as { filter: Row; from: string; to: string };

describe("drill-down", () => {
  it("a source in the Source list becomes a filter in the address and in the next read", async () => {
    const invoke = server();
    const { container } = renderAt("?s=sources", invoke);
    await waitFor(() => expect(container.querySelector('[data-barlist="Source"] [data-drill]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-barlist="Source"] [data-drill]')!);
    await waitFor(() => expect(where(container).get("source")).toBe("organic"));
    await waitFor(() => expect(lastAll(invoke).filter.source).toBe("organic"));
    expect(text(container.querySelector('[data-filter-chip="source"]'))).toContain("source: organic");
    fireEvent.click(container.querySelector('[data-filter-chip="source"]')!);
    await waitFor(() => expect(where(container).get("source")).toBeNull());
  });

  it("a page opens everything held about it, each number the row it came from", async () => {
    const { container } = renderAt("?s=pages", server());
    await waitFor(() => expect(container.querySelector('[data-table="pages"] [data-drill]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-table="pages"] [data-drill]')!);
    await waitFor(() => expect(container.querySelector('[data-drill-panel="route"]')).not.toBeNull());
    expect(where(container).get("drill")).toBe("route:/jobs");
    const r = routeRows(ALL, "/jobs");
    expect(r.elements.map((e) => e.key)).toEqual(["/jobs · button:Save"]);
    expect(r.into.map((m) => m.n)).toEqual([41]);
    expect(r.outOf.map((m) => m.n)).toEqual([6]);
    expect(text(container.querySelector("[data-drill-headline]"))).toBe("222 page views by 44 people · first page of a visit for 33 people · 29 visits ended here.");
    key("Escape");
    await waitFor(() => expect(container.querySelector('[data-drill-panel]')).toBeNull());
    expect(where(container).get("drill")).toBeNull();
  });

  it("a search term opens its site, board, agent and demand rows", async () => {
    const { container } = renderAt("?s=searches&drill=term:Nurse", server());
    await waitFor(() => expect(container.querySelector('[data-drill-panel="term"]')).not.toBeNull());
    const t = termRows(ALL, "Nurse");
    expect(t.site).toHaveLength(1);
    expect(t.board).toHaveLength(1);
    expect(t.agents).toHaveLength(1);
    expect(text(container.querySelector("[data-drill-headline]"))).toBe("40 searches on the site · 20 opens · 6 Check fits · 4 saves · 5 apply clicks · 1 found nothing.");
  });

  it("a person opens their timeline, in the address, grouped into visits", async () => {
    const invoke = server();
    const { container } = renderAt("?s=live", invoke);
    await waitFor(() => expect(container.querySelector('[data-table="live"] [data-drill]')).not.toBeNull());
    const who = [...container.querySelectorAll('[data-table="live"] [data-drill]')].find((b) => text(b).startsWith("v:"))!;
    fireEvent.click(who);
    await waitFor(() => expect(where(container).get("who")).toBe("v:11111111-2222-4333-8444-555555555555"));
    expect(where(container).get("s")).toBe("members");
    await waitFor(() => expect(container.querySelector("[data-timeline]")).not.toBeNull());
    const call = invoke.mock.calls.find((c) => c[0] === "timeline")!;
    expect(call[2]).toEqual({ visitor: "11111111-2222-4333-8444-555555555555" });
    expect(container.querySelectorAll("[data-visit]")).toHaveLength(2);
    expect(text(container.querySelector('[data-tl="events"] [data-kpi-value]'))).toBe("4");
    expect(text(container.querySelector('[data-tl="visits"] [data-kpi-value]'))).toBe("2");
    expect(text(container.querySelector('[data-tl="applies"] [data-kpi-value]'))).toBe("1");
    // Times are the owner's zone (New York), named.
    expect(text(container.querySelector("[data-visit] header"))).toContain("5:00 AM EST");
  });

  it("visitsOf groups by visit, newest first, with each visit's length", () => {
    const v = visitsOf(rows(TIMELINE.events));
    expect(v.map((x) => [x.session, x.events.length, x.minutes, x.landing])).toEqual([["s2", 2, 5, "/jobs"], ["s1", 2, 2, "/"]]);
    expect(whoArgs("u:8b2f1c2e-4d5a-4b6c-8d7e-9f0a1b2c3d4e")).toEqual({ user: "8b2f1c2e-4d5a-4b6c-8d7e-9f0a1b2c3d4e" });
    expect(whoArgs("x:nope")).toBeNull();
  });
});

describe("keyboard", () => {
  it("1-4 pick ranges, c compare, h humans only, ? help, Esc closes help", async () => {
    const invoke = server();
    const { container } = renderAt("?s=overview", invoke);
    await waitFor(() => expect(invoke.mock.calls.length).toBeGreaterThan(0));
    key("3");
    await waitFor(() => expect(where(container).get("r")).toBe("30d"));
    await waitFor(() => expect(Date.parse(lastAll(invoke).to) - Date.parse(lastAll(invoke).from)).toBeGreaterThan(29 * 86_400_000));
    expect(text(container.querySelector("[data-range-days]"))).toBe("Nov 28 – Dec 27, 2026");
    expect(container.querySelector("[data-range-days]")!.getAttribute("data-range-days")).toBe("30");
    key("c");
    await waitFor(() => expect(where(container).get("cmp")).toBe("0"));
    key("h");
    await waitFor(() => expect(lastAll(invoke).filter.humans_only).toBe(false));
    expect(text(container.querySelector("[data-basis-line]"))).toContain("robots included");
    key("?");
    await waitFor(() => expect(container.ownerDocument.querySelector('[role="dialog"][aria-label="Keyboard shortcuts"]')).not.toBeNull());
    key("Escape");
    await waitFor(() => expect(container.ownerDocument.querySelector('[role="dialog"][aria-label="Keyboard shortcuts"]')).toBeNull());
  });

  it("the basis line names the days, the zone and the comparison", async () => {
    const { container } = renderAt("?s=overview&tz=Asia/Kolkata", server());
    await waitFor(() => expect(container.querySelector("[data-compare-range]")).not.toBeNull());
    const line = text(container.querySelector("[data-basis-line]"));
    expect(line).toContain("midnight to midnight Asia/Kolkata (GMT+5:30)");
    expect(line).toContain("humans only");
    expect(text(container.querySelector("[data-compare-range]"))).toBe("· compared with Dec 14 – Dec 20, 2026 up to the same time of day");
  });
});

describe("live", () => {
  it("pauses while the tab is hidden, and reads again when it is shown", async () => {
    const invoke = server();
    const { container } = renderAt("?s=live", invoke);
    await waitFor(() => expect(container.querySelector("[data-live-sum]")).not.toBeNull());
    const before = invoke.mock.calls.filter((c) => c[0] === "live").length;
    const vis = Object.getOwnPropertyDescriptor(Document.prototype, "visibilityState");
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    await waitFor(() => expect(container.querySelector("[data-live-status]")!.getAttribute("data-live-status")).toBe("hidden"));
    expect(text(container.querySelector("[data-live-status]"))).toContain("Paused while this tab is hidden");
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    await waitFor(() => expect(invoke.mock.calls.filter((c) => c[0] === "live").length).toBeGreaterThan(before));
    expect(container.querySelector("[data-live-status]")!.getAttribute("data-live-status")).toBe("running");
    if (vis) delete (document as unknown as Record<string, unknown>).visibilityState;
  });
});

describe("tables", () => {
  it("search narrows the rows and says how many of how many; sorting is numeric; CSV holds the raw values", () => {
    const data = Array.from({ length: 7 }, (_, i) => ({ key: `/page-${i}`, actors: (i * 37) % 11, events: 1000 + i }));
    const { container } = render(<DataTable name="t" data={data} columns={[{ key: "key", label: "Page" }, { key: "actors", label: "People", numeric: true }, { key: "events", label: "Events", numeric: true }]} />);
    expect(text(container.querySelector("[data-row-count]"))).toBe("7 rows");
    fireEvent.change(container.querySelector('input[type="search"]')!, { target: { value: "page-3" } });
    expect(text(container.querySelector("[data-row-count]"))).toBe("1 of 7 rows");
    fireEvent.change(container.querySelector('input[type="search"]')!, { target: { value: "" } });
    fireEvent.click(within(container).getByRole("button", { name: "People" }));
    const people = [...container.querySelectorAll("tbody tr")].map((tr) => Number(tr.querySelectorAll("td")[1].textContent));
    expect(people).toEqual([...data.map((r) => r.actors)].sort((a, b) => b - a));
    expect(toCsv(data, ["key", "events"]).split("\n").slice(0, 2)).toEqual(["key,events", "/page-0,1000"]);
  });
});
