/**
 * "MY ACTIVITY" SHOWS WHAT WE RECORDED ABOUT YOU (accounts-tools round 2, F23).
 *
 * The card reads nothing until it is opened (load), then shows one of: the
 * record, an empty record, "not available yet", or a failure with Try again.
 * Rendered with empty, one, huge and failed data, as the round's bug gate asks.
 * The reader itself: src/test/my-activity-reads-only-the-members-own-record.test.ts.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MyActivityCard } from "@/components/account/MyActivityCard";
import { loadMyActivity, parseMyActivity, type ActivityAnswer, type MyActivity } from "@/lib/my-activity";
import en from "../i18n/shards/account-activity/en.json";

afterEach(cleanup);
const s = en.accountActivity;

const record = (over: Partial<MyActivity> = {}): ActivityAnswer => ({
  state: "ready",
  activity: { total: 0, firstAt: null, lastAt: null, byName: [], searches: [], recent: [], browsers: [], ...over },
});
const open = async (load: () => Promise<ActivityAnswer>) => {
  render(<MyActivityCard load={load} />);
  fireEvent.click(screen.getByRole("button", { name: s.show }));
};
const card = () => document.querySelector("[data-activity-card]")!;

describe("the card", () => {
  it("reads nothing until it is opened", () => {
    const load = vi.fn(async () => record());
    render(<MyActivityCard load={load} />);
    expect(load).not.toHaveBeenCalled();
    expect(card().getAttribute("data-activity-card")).toBe("closed");
    expect(card().textContent).toContain(s.intro);
    expect(card().textContent).toContain(s.eraseHow);
  });

  it("empty: says nothing is recorded yet", async () => {
    await open(async () => record());
    await waitFor(() => expect(document.querySelector("[data-activity-empty]")).not.toBeNull());
    expect(document.querySelector("[data-activity-empty]")!.textContent).toBe(s.empty);
  });

  it("one event: its total, its kind in words, and no 'showing the latest' line", async () => {
    await open(async () => record({
      total: 1, firstAt: "2026-12-28T10:00:00Z", lastAt: "2026-12-28T10:00:00Z",
      byName: [{ name: "board_search", n: 1 }],
      searches: [{ at: "2026-12-28T10:00:00Z", q: "registered nurse", location: "Austin", results: 83 }],
      recent: [{ at: "2026-12-28T10:00:00Z", name: "board_search", route: "/jobs", element: null, targetKind: "search" }],
    }));
    await waitFor(() => expect(document.querySelector("[data-activity-ready]")).not.toBeNull());
    expect(document.querySelector("[data-activity-total]")!.textContent).toMatch(/^Events recorded: 1, from /);
    expect(document.querySelector("[data-activity-kinds]")!.textContent).toContain(`${s.kind.board_search} · 1`);
    expect(document.querySelector("[data-activity-searches]")!.textContent).toMatch(/registered nurse · Austin · results: 83/);
    expect(document.querySelector("[data-activity-shown]")).toBeNull();
    expect(document.querySelector("[data-activity-browsers]")).toBeNull();
  });

  it("a search with no words says so, and an unknown kind is shown as stored", async () => {
    await open(async () => record({
      total: 2, firstAt: "2026-12-28T10:00:00Z", lastAt: "2026-12-28T11:00:00Z",
      byName: [{ name: "rage_click", n: 1 }, { name: "board_search", n: 1 }],
      searches: [{ at: "2026-12-28T10:00:00Z", q: "  ", location: "", results: null }],
      recent: [{ at: "2026-12-28T11:00:00Z", name: "rage_click", route: null, element: null, targetKind: null }],
    }));
    await waitFor(() => expect(document.querySelector("[data-activity-ready]")).not.toBeNull());
    expect(document.querySelector("[data-activity-searches]")!.textContent).toContain(s.searchNoWords);
    expect(document.querySelector("[data-activity-recent]")!.textContent).toContain("rage_click");
  });

  it("huge: totals and the newest rows, says the rest is in the download, and stays in one scrolling list", async () => {
    const recent = Array.from({ length: 200 }, (_, i) => ({ at: new Date(Date.UTC(2026, 11, 28) - i * 60_000).toISOString(), name: "page_view", route: `/jobs/${"x".repeat(150)}${i}`, element: "e".repeat(120), targetKind: null }));
    await open(async () => record({
      total: 1_234_567, firstAt: "2025-01-01T00:00:00Z", lastAt: "2026-12-28T00:00:00Z",
      byName: Array.from({ length: 20 }, (_, i) => ({ name: i ? `kind_${i}` : "page_view", n: 1_000_000 - i })),
      searches: Array.from({ length: 20 }, (_, i) => ({ at: "2026-12-28T00:00:00Z", q: "q".repeat(200), location: "l".repeat(120), results: i })),
      recent,
      browsers: Array.from({ length: 30 }, () => ({ firstSeen: "2025-01-01T00:00:00Z", lastSeen: "2026-12-28T00:00:00Z", device: "mobile", browser: "Safari", os: "iOS", country: "US" })),
    }));
    await waitFor(() => expect(document.querySelector("[data-activity-ready]")).not.toBeNull());
    expect(document.querySelector("[data-activity-total]")!.textContent).toMatch(/^Events recorded: 1,234,567,/);
    expect(document.querySelectorAll("[data-activity-recent] li")).toHaveLength(200);
    expect(document.querySelector("[data-activity-recent]")!.className).toMatch(/max-h-64 overflow-y-auto/);
    expect(document.querySelector("[data-activity-shown]")!.textContent).toBe(s.shownOf.replace("{{shown}}", "200").replace("{{total}}", "1,234,567"));
    expect(document.querySelectorAll("[data-activity-browsers] li")).toHaveLength(30);
  });

  it("failed: says so in an alert, and Try again reads again", async () => {
    const load = vi.fn(async (): Promise<ActivityAnswer> => ({ state: "failed", error: { code: "57014", message: "statement timeout" } }));
    await open(load);
    await waitFor(() => expect(document.querySelector("[data-activity-failed]")).not.toBeNull());
    expect(screen.getByRole("alert").textContent).toContain(s.failed);
    load.mockResolvedValueOnce(record({ total: 0 }));
    fireEvent.click(screen.getByRole("button", { name: s.retry }));
    await waitFor(() => expect(document.querySelector("[data-activity-empty]")).not.toBeNull());
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("a network failure says to check the connection; a throw from the loader is a failure, not a blank card", async () => {
    await open(async () => { throw new TypeError("Failed to fetch"); });
    await waitFor(() => expect(document.querySelector("[data-activity-failed]")).not.toBeNull());
    expect(screen.getByRole("alert").textContent).toMatch(/couldn't reach our server/);
  });

  it("not available yet: says where the record is instead", async () => {
    await open(async () => ({ state: "unavailable" }));
    await waitFor(() => expect(document.querySelector("[data-activity-unavailable]")).not.toBeNull());
    expect(document.querySelector("[data-activity-unavailable]")!.textContent).toBe(s.unavailable);
  });
});

describe("the read", () => {
  it("asks account_my_activity for the newest 50, and reads its answer", async () => {
    const rpc = vi.fn(async () => ({ data: { available: true, total: 3, by_name: [{ name: "click", n: 3 }], searches: [], recent: [], browsers: [] }, error: null }));
    const out = await loadMyActivity(rpc);
    expect(rpc).toHaveBeenCalledWith("account_my_activity", { p_limit: 50 });
    expect(out).toMatchObject({ state: "ready", activity: { total: 3, byName: [{ name: "click", n: 3 }] } });
  });

  it("a function PostgREST does not know yet is 'unavailable'; any other error is a failure", async () => {
    expect(await loadMyActivity(async () => ({ data: null, error: { code: "PGRST202", message: "Could not find the function" } }))).toEqual({ state: "unavailable" });
    expect((await loadMyActivity(async () => ({ data: null, error: { code: "42501", message: "sign in" } }))).state).toBe("failed");
    expect((await loadMyActivity(async () => { throw new Error("offline"); })).state).toBe("failed");
  });

  it("an odd answer renders as less, never as a crash", () => {
    expect(parseMyActivity(null)).toBeNull();
    expect(parseMyActivity({ available: false })).toBeNull();
    expect(parseMyActivity({ total: "x", by_name: [null, { name: 3 }, { name: "click", n: -1 }], searches: [{ at: "nope" }], recent: "x", browsers: [{}] }))
      .toEqual({ total: 0, firstAt: null, lastAt: null, byName: [], searches: [], recent: [], browsers: [{ firstSeen: null, lastSeen: null, device: null, browser: null, os: null, country: null }] });
  });
});
