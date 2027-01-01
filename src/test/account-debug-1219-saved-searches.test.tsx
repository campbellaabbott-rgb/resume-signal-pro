/**
 * THE SAVED SEARCHES CARD LISTS EVERY SEARCH, HEARS A NEW ONE, AND NEVER SHOWS
 * A REFUSED DELETE AS GONE (debug 2026-12-19).
 *
 * WHAT WAS WRONG. The card read 20 rows while an account may hold 100
 * (owner_row_cap), so the 21st search on kept mailing with no bell on the page
 * to turn it off, and the header said "20 saved". It read once at mount, so
 * "Email me new matches like these" on Jobs for you (whose toast says "Change
 * it under Saved searches") left the card without the row, or, for a first
 * search, left no card at all. And a delete the database refused still took
 * the row off the screen.
 *
 * WHAT HOLDS NOW, mounted with the database faked: up to the cap is read and
 * listed, with the "new since" badges counted for the newest twenty; a
 * SEARCHES_CHANGED_EVENT reads the list again; a refused delete puts the row
 * back.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const h = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  limits: [] as number[],
  counts: 0,
  deleteRefused: false,
}));

vi.mock("sonner", () => ({ toast: Object.assign(() => undefined, { error: () => undefined, success: () => undefined }) }));
vi.mock("@/integrations/supabase/client", () => {
  const chain = () => {
    const q: Record<string, unknown> = {};
    let deleting = false;
    q.select = () => q;
    q.order = () => q;
    q.limit = (n: number) => { h.limits.push(n); return Promise.resolve({ data: h.rows.slice(0, n), error: null }); };
    q.update = () => q;
    q.delete = () => { deleting = true; return q; };
    q.eq = (_c: string, id: unknown) => {
      if (deleting) {
        // The delete asks for the deleted ids back (acct round 2, T9).
        const answer = h.deleteRefused
          ? { data: null, error: { code: "42501", message: "permission denied" } }
          : (() => { const had = h.rows.some((r) => r.id === id); h.rows = h.rows.filter((r) => r.id !== id); return { data: had ? [{ id }] : [], error: null }; })();
        return Object.assign(Promise.resolve(answer), { select: () => Promise.resolve(answer) });
      }
      return Promise.resolve({ data: null, error: null });
    };
    return q;
  };
  return { supabase: { from: () => chain() } };
});
vi.mock("@/lib/invoke-job-board", () => ({ invokeJobBoard: vi.fn(async () => { h.counts++; return { data: { total: 0 } }; }) }));

import { SavedSearchesCard, SAVED_SEARCH_CAP, SS_UNDO_MS } from "@/components/account/SavedSearchesCard";
import { BADGE_COUNTS } from "@/lib/saved-search-news";
import { SEARCHES_CHANGED_EVENT } from "@/lib/account-job-actions";

const search = (n: number) => ({ id: `s${n}`, name: `Search ${n}`, params: { q: `role ${n}` }, last_seen_at: "2026-12-01T00:00:00Z", digest_opt_in: true, fit_threshold: 0, digest_cadence: "daily" });

beforeEach(() => { h.rows = []; h.limits = []; h.counts = 0; h.deleteRefused = false; });
afterEach(cleanup);

const mount = () => render(<MemoryRouter><SavedSearchesCard /></MemoryRouter>);

describe("every saved search is on the page", () => {
  it("reads up to the account's cap and counts badges for the newest twenty", async () => {
    h.rows = Array.from({ length: 35 }, (_, i) => search(i + 1));
    mount();
    expect(await screen.findByText("Search 35")).toBeTruthy();
    expect(h.limits).toEqual([SAVED_SEARCH_CAP]);
    expect(SAVED_SEARCH_CAP).toBe(100);
    expect(document.querySelectorAll("[data-notif-search]")).toHaveLength(35);
    expect(screen.getByRole("button", { name: "Daily email for Search 35", pressed: true })).toBeTruthy();
    await waitFor(() => expect(h.counts).toBe(BADGE_COUNTS));
  });
});

describe("a search saved elsewhere on the page", () => {
  it("is listed when the page says one was saved, even as the first", async () => {
    const view = mount();
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(view.container.querySelector("[data-notif-empty]")).not.toBeNull();
    h.rows = [search(1)];
    await act(async () => { window.dispatchEvent(new CustomEvent(SEARCHES_CHANGED_EVENT)); });
    expect(await screen.findByText("Search 1")).toBeTruthy();
  });
});

describe("a refused delete", () => {
  it("puts the row back where it was", async () => {
    h.rows = [search(1), search(2), search(3)];
    h.deleteRefused = true;
    mount();
    await screen.findByText("Search 2");
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(screen.getByLabelText("Delete search Search 2"));
      // Sent once its Undo has passed (acct round 2, T9).
      await act(async () => { vi.advanceTimersByTime(SS_UNDO_MS + 10); });
    } finally { vi.useRealTimers(); }
    await waitFor(() => expect(screen.getByText("Search 2")).toBeTruthy());
    const names = screen.getAllByText(/^Search \d$/).map((e) => e.textContent);
    expect(names).toEqual(["Search 1", "Search 2", "Search 3"]);
  });

  it("an accepted delete takes it off", async () => {
    h.rows = [search(1), search(2)];
    mount();
    await screen.findByText("Search 2");
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(screen.getByLabelText("Delete search Search 2"));
      await act(async () => { vi.advanceTimersByTime(SS_UNDO_MS + 10); });
    } finally { vi.useRealTimers(); }
    await waitFor(() => expect(screen.queryByText("Search 2")).toBeNull());
    expect(h.rows.map((r) => r.id)).toEqual(["s1"]);
  });
});
