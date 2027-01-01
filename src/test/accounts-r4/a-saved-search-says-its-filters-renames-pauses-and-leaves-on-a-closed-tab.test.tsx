/**
 * ACCOUNTS ROUND 4: A SAVED SEARCH SAYS WHAT IT CARRIES, CAN BE RENAMED AND
 * PAUSED, AND A DELETE WAITING FOR ITS UNDO GOES OUT WHEN THE TAB CLOSES.
 *
 * Each case failed before round 4:
 *  - a row showed its name only, so the filters its mail asks for were nowhere;
 *  - nothing renamed a search; nothing paused its email for a while;
 *  - a delete inside its Undo window went out only on unmount, so a closed tab
 *    kept the search mailing (audit M5);
 * and the round's own edges: a database without the pause column (42703) shows
 * the list with no pause, a name already used is refused before and after the
 * write, an empty name is refused, a refused write puts the old name back, and
 * an account at the 100-search cap lists every row with its filters.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const h = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  selects: [] as string[],
  noPauseColumn: false,
  readFails: false,
  updates: [] as Array<{ id: unknown; patch: Record<string, unknown> }>,
  updateAnswer: "ok" as "ok" | "taken" | "refused",
  deletes: [] as unknown[],
  toasts: [] as Array<{ msg: string; action?: { label: string; onClick: () => void } }>,
  errors: [] as string[],
  fetches: [] as Array<{ url: string; init: RequestInit }>,
}));

vi.mock("sonner", () => ({
  toast: Object.assign((msg: string, o?: { action?: { label: string; onClick: () => void } }) => { h.toasts.push({ msg, action: o?.action }); return h.toasts.length; }, {
    error: (m: string) => { h.errors.push(m); }, success: () => undefined, dismiss: () => undefined,
  }),
}));
vi.mock("@/integrations/supabase/client", () => {
  const chain = () => {
    const q: Record<string, unknown> = {};
    let mode: "select" | "update" | "delete" = "select";
    let cols = "";
    let patch: Record<string, unknown> = {};
    q.select = (c?: string) => { if (mode === "select") { cols = c ?? ""; h.selects.push(cols); } return q; };
    q.order = () => q;
    q.limit = () => {
      if (h.readFails) return Promise.resolve({ data: null, error: { code: "500", message: "boom" } });
      if (h.noPauseColumn && cols.includes("digest_paused_until")) return Promise.resolve({ data: null, error: { code: "42703", message: "column user_job_searches.digest_paused_until does not exist" } });
      return Promise.resolve({ data: h.rows.map((r) => ({ ...r })), error: null });
    };
    q.update = (p: Record<string, unknown>) => { mode = "update"; patch = p; return q; };
    q.delete = () => { mode = "delete"; return q; };
    q.eq = (_c: string, id: unknown) => {
      const answer = () => {
        if (mode === "delete") { h.deletes.push(id); h.rows = h.rows.filter((r) => r.id !== id); return { data: [{ id }], error: null }; }
        h.updates.push({ id, patch });
        if (h.updateAnswer === "taken") return { data: null, error: { code: "23505", message: "duplicate key" } };
        if (h.updateAnswer === "refused") return { data: null, error: { code: "42501", message: "denied" } };
        return { data: [{ id }], error: null };
      };
      // One answer per write, whether it is awaited directly or through .select().
      let done: { data: unknown; error: unknown } | undefined;
      const run = () => (done ??= answer());
      return { then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no), select: () => Promise.resolve().then(run) };
    };
    return q;
  };
  return { supabase: { from: () => chain() } };
});
vi.mock("@/lib/invoke-job-board", () => ({ invokeJobBoard: vi.fn(async () => ({ data: { total: 0 } })) }));

import { SavedSearchesCard, SS_UNDO_MS, pausedUntil } from "@/components/account/SavedSearchesCard";
import { resetSavedSearchesRead } from "@/lib/saved-searches-read";
import { setLeaveToken } from "@/lib/leave-write";

const search = (n: number, extra: Record<string, unknown> = {}) => ({
  id: `s${n}`, name: `Search ${n}`, params: { q: `role ${n}` }, last_seen_at: "2026-12-01T00:00:00Z",
  digest_opt_in: true, fit_threshold: 0, digest_cadence: "daily", digest_paused_until: null, ...extra,
});
const flush = async () => { await act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); }); };
const mount = () => render(<MemoryRouter><SavedSearchesCard /></MemoryRouter>);
const rowOf = (id: string) => document.querySelector(`[data-notif-search="${id}"]`) as HTMLElement;

beforeEach(() => {
  h.rows = [search(1), search(2)]; h.selects = []; h.noPauseColumn = false; h.readFails = false;
  h.updates = []; h.updateAnswer = "ok"; h.deletes = []; h.toasts = []; h.errors = []; h.fetches = [];
  resetSavedSearchesRead();
  vi.stubEnv("VITE_SUPABASE_URL", "https://proj.supabase.co");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "pk");
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => { h.fetches.push({ url, init }); return new Response("[{\"id\":\"s2\"}]", { status: 200 }); }));
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); setLeaveToken(null); });

describe("what each search carries", () => {
  it("lists every filter the row holds, in words, and the whole board when it holds none", async () => {
    h.rows = [
      search(1, { params: { q: "nurse", location: "Leeds", country: "GB", workMode: "hybrid,onsite", experience: "senior", salaryFloor: 40000, payBasis: "salaried", employmentType: "full_time,part_time", excludeAgencies: true, maxAgeDays: 7, companies: ["a", "b", "c"] } }),
      search(2, { params: {} }),
    ];
    mount();
    await screen.findByText("Search 1");
    const chips = within(screen.getByRole("list", { name: "Filters of Search 1" })).getAllByRole("listitem").map((li) => li.textContent);
    expect(chips).toEqual([
      "Words: nurse", "Place: Leeds", "Country: GB", "Work: hybrid, on-site", "3 employers", "Level: Senior (6–9 yrs)",
      "Pay from 40,000", "Salaried", "Type: full-time, part-time", "No staffing agencies", "Posted in the last 7 days",
    ]);
    expect(within(screen.getByRole("list", { name: "Filters of Search 2" })).getByRole("listitem").textContent).toBe("Every job on the board");
  });

  it("an account at the cap lists all hundred rows, each with its filters", async () => {
    h.rows = Array.from({ length: 100 }, (_, i) => search(i + 1));
    mount();
    await screen.findByText("Search 100");
    expect(document.querySelectorAll("[data-ss-filters]").length).toBe(100);
    expect(document.querySelector("[data-ss-cap]")).not.toBeNull();
  });
});

describe("rename", () => {
  it("writes the new name and keeps the filters listed under it", async () => {
    mount();
    await screen.findByText("Search 1");
    fireEvent.click(screen.getByLabelText("Rename Search 1"));
    const box = screen.getByLabelText("New name for Search 1");
    fireEvent.change(box, { target: { value: "  Weekend   shifts " } });
    fireEvent.submit(box.closest("form")!);
    await flush();
    expect(h.updates).toEqual([{ id: "s1", patch: { name: "Weekend shifts" } }]);
    expect(screen.getByText("Weekend shifts")).toBeTruthy();
    expect(screen.getByRole("list", { name: "Filters of Weekend shifts" })).toBeTruthy();
  });

  it("refuses an empty name and a name already used, without writing", async () => {
    mount();
    await screen.findByText("Search 1");
    fireEvent.click(screen.getByLabelText("Rename Search 1"));
    const box = screen.getByLabelText("New name for Search 1");
    fireEvent.change(box, { target: { value: "   " } });
    fireEvent.submit(box.closest("form")!);
    expect(screen.getByRole("alert").textContent).toBe("Give the search a name.");
    fireEvent.change(box, { target: { value: "Search 2" } });
    fireEvent.submit(box.closest("form")!);
    expect(screen.getByRole("alert").textContent).toBe("You already have a saved search called Search 2.");
    expect(box.getAttribute("aria-invalid")).toBe("true");
    expect(h.updates).toEqual([]);
    fireEvent.keyDown(box, { key: "Escape" });
    expect(screen.queryByLabelText("New name for Search 1")).toBeNull();
  });

  it("a name the database already holds (23505), or a refused write, puts the old name back and says so", async () => {
    mount();
    await screen.findByText("Search 1");
    h.updateAnswer = "taken";
    fireEvent.click(screen.getByLabelText("Rename Search 1"));
    fireEvent.change(screen.getByLabelText("New name for Search 1"), { target: { value: "Elsewhere" } });
    fireEvent.submit(screen.getByLabelText("New name for Search 1").closest("form")!);
    await flush();
    expect(screen.getByText("Search 1")).toBeTruthy();
    expect(h.errors.at(-1)).toBe("You already have a saved search called Elsewhere.");
    h.updateAnswer = "refused";
    fireEvent.click(screen.getByLabelText("Rename Search 1"));
    fireEvent.change(screen.getByLabelText("New name for Search 1"), { target: { value: "Other" } });
    fireEvent.submit(screen.getByLabelText("New name for Search 1").closest("form")!);
    await flush();
    expect(screen.getByText("Search 1")).toBeTruthy();
    expect(h.errors.at(-1)).toMatch(/Couldn't rename that search/);
  });
});

describe("pause", () => {
  it("pauses an email that is on, says until when, and Resume clears it", async () => {
    mount();
    await screen.findByText("Search 1");
    const before = Date.now();
    // Choosing the length (an arrow key on a closed select) pauses nothing (review M2).
    fireEvent.change(screen.getByLabelText("How long to pause email for Search 1"), { target: { value: "14" } });
    await flush();
    expect(h.updates).toEqual([]);
    fireEvent.click(screen.getByLabelText("Pause email for Search 1"));
    await flush();
    const until = h.updates.at(-1)!.patch.digest_paused_until as string;
    expect(Date.parse(until) - before).toBeGreaterThanOrEqual(14 * 86_400_000 - 1000);
    expect(Date.parse(until) - before).toBeLessThan(14 * 86_400_000 + 60_000);
    expect(within(rowOf("s1")).getByText(/^Email paused until /)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Resume email for Search 1"));
    await flush();
    expect(h.updates.at(-1)!.patch).toMatchObject({ digest_paused_until: null });
    expect(within(rowOf("s1")).queryByText(/^Email paused until /)).toBeNull();
  });

  it("a row paused into the future reads as paused; one whose pause has passed does not; an email that is off offers no pause", async () => {
    h.rows = [
      search(1, { digest_paused_until: new Date(Date.now() + 3 * 86_400_000).toISOString() }),
      search(2, { digest_paused_until: new Date(Date.now() - 86_400_000).toISOString() }),
      search(3, { digest_opt_in: false }),
    ];
    mount();
    await screen.findByText("Search 3");
    expect(within(rowOf("s1")).getByText(/^Email paused until /)).toBeTruthy();
    expect(within(rowOf("s2")).getByLabelText("Pause email for Search 2")).toBeTruthy();
    expect(rowOf("s3").querySelector("[data-ss-pause]")).toBeNull();
    expect(pausedUntil({ digest_paused_until: null })).toBeNull();
  });

  it("a database without the pause column (42703) lists every search, with no pause", async () => {
    h.noPauseColumn = true;
    mount();
    await screen.findByText("Search 2");
    expect(h.selects.some((c) => c.includes("digest_paused_until"))).toBe(true);
    expect(h.selects.at(-1)).not.toContain("digest_paused_until");
    expect(document.querySelector("[data-ss-pause]")).toBeNull();
    expect(document.querySelector("[data-notif-failed]")).toBeNull();
  });

  it("a failed read is said, never an empty list", async () => {
    h.readFails = true;
    mount();
    await flush();
    expect(document.querySelector("[data-notif-failed]")).not.toBeNull();
    expect(document.querySelector("[data-notif-empty]")).toBeNull();
  });
});

describe("a delete waiting for its Undo, as the tab closes (M5)", () => {
  it("goes out on pagehide as a keepalive DELETE of that row, with the member's token", async () => {
    setLeaveToken("member-token");
    mount();
    await screen.findByText("Search 2");
    fireEvent.click(screen.getByLabelText("Delete search Search 2"));
    expect(h.fetches).toEqual([]);
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    expect(h.fetches).toHaveLength(1);
    expect(h.fetches[0].url).toBe("https://proj.supabase.co/rest/v1/user_job_searches?id=eq.s2&select=id");
    expect(h.fetches[0].init).toMatchObject({ method: "DELETE", keepalive: true });
    expect((h.fetches[0].init.headers as Record<string, string>).Authorization).toBe("Bearer member-token");
    // Sent once: the Undo timer that follows sends nothing more.
    await act(async () => { vi.advanceTimersByTime(SS_UNDO_MS + 100); });
    await flush();
    expect(h.fetches).toHaveLength(1);
    expect(h.deletes).toEqual([]);
  });

  it("with no token held it is sent the ordinary way, still on pagehide", async () => {
    mount();
    await screen.findByText("Search 2");
    fireEvent.click(screen.getByLabelText("Delete search Search 1"));
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    await flush();
    expect(h.fetches).toEqual([]);
    expect(h.deletes).toEqual(["s1"]);
  });

  it("an empty account says so and links to the board", async () => {
    h.rows = [];
    mount();
    await flush();
    expect(document.querySelector("[data-notif-empty]")).not.toBeNull();
  });
});
