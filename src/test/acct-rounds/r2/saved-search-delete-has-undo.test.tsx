/**
 * A SAVED SEARCH'S DELETE HAS AN UNDO, AND A DELETE THAT REMOVED NOTHING IS
 * NOT "GONE" (acct round 2, T9). Each case failed before the fix:
 *  - one tap deleted a search that may mail daily (and a followed company,
 *    which is a row here too), with no Undo;
 *  - `.delete().eq()` without `.select()` read a 0-row answer as success, so
 *    the row left the page while it still mailed;
 *  - the fit bar said it scored "against your latest scan" while the digest
 *    scores against the matching résumé.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const h = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  deletes: [] as unknown[],
  deleteAnswer: "ok" as "ok" | "none",
  toasts: [] as Array<{ msg: string; action?: { label: string; onClick: () => void } }>,
  errors: [] as string[],
}));

vi.mock("sonner", () => ({
  toast: Object.assign((msg: string, o?: { action?: { label: string; onClick: () => void } }) => { h.toasts.push({ msg, action: o?.action }); }, {
    error: (m: string) => { h.errors.push(m); }, success: () => undefined,
  }),
}));
vi.mock("@/integrations/supabase/client", () => {
  const chain = () => {
    const q: Record<string, unknown> = {};
    let deleting = false;
    q.select = () => q;
    q.order = () => q;
    q.limit = () => Promise.resolve({ data: h.rows.map((r) => ({ ...r })), error: null });
    q.update = () => q;
    q.delete = () => { deleting = true; return q; };
    q.eq = (_c: string, id: unknown) => {
      if (!deleting) return Promise.resolve({ data: null, error: null });
      const answer = () => {
        h.deletes.push(id);
        if (h.deleteAnswer === "none") return { data: [], error: null };
        h.rows = h.rows.filter((r) => r.id !== id);
        return { data: [{ id }], error: null };
      };
      // Only `.select("id")` sends the delete here: a delete without it is the old shape.
      return Object.assign(Promise.resolve({ data: null, error: null }), { select: () => Promise.resolve(answer()) });
    };
    return q;
  };
  return { supabase: { from: () => chain() } };
});
vi.mock("@/lib/invoke-job-board", () => ({ invokeJobBoard: vi.fn(async () => ({ data: { total: 0 } })) }));

import { SavedSearchesCard, SS_UNDO_MS } from "@/components/account/SavedSearchesCard";
import { resetSavedSearchesRead } from "@/lib/saved-searches-read";

const search = (n: number) => ({ id: `s${n}`, name: `Search ${n}`, params: { q: `role ${n}` }, last_seen_at: "2026-12-01T00:00:00Z", digest_opt_in: true, fit_threshold: 0, digest_cadence: "daily" });
const flush = async () => { await act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); }); };
const mount = () => render(<MemoryRouter><SavedSearchesCard /></MemoryRouter>);

beforeEach(() => {
  h.rows = [search(1), search(2)]; h.deletes = []; h.deleteAnswer = "ok"; h.toasts = []; h.errors = [];
  resetSavedSearchesRead();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("deleting a saved search", () => {
  it("hides it at once and sends nothing until the Undo has passed", async () => {
    mount();
    await screen.findByText("Search 2");
    fireEvent.click(screen.getByLabelText("Delete search Search 2"));
    expect(screen.queryByText("Search 2")).toBeNull();
    expect(h.toasts.at(-1)?.action?.label).toBe("Undo");
    await act(async () => { vi.advanceTimersByTime(SS_UNDO_MS - 100); });
    expect(h.deletes).toEqual([]);
    await act(async () => { vi.advanceTimersByTime(200); });
    await flush();
    expect(h.deletes).toEqual(["s2"]);
    expect(h.rows.map((r) => r.id)).toEqual(["s1"]);
    expect(screen.queryByText("Search 2")).toBeNull();
  });

  it("Undo puts it back where it was and nothing is deleted", async () => {
    mount();
    await screen.findByText("Search 2");
    fireEvent.click(screen.getByLabelText("Delete search Search 1"));
    act(() => { h.toasts.at(-1)!.action!.onClick(); });
    await act(async () => { vi.advanceTimersByTime(SS_UNDO_MS + 100); });
    await flush();
    expect(h.deletes).toEqual([]);
    expect(screen.getAllByText(/^Search \d$/).map((e) => e.textContent)).toEqual(["Search 1", "Search 2"]);
  });

  it("a delete that removed no row brings it back and says so", async () => {
    h.deleteAnswer = "none";
    mount();
    await screen.findByText("Search 2");
    fireEvent.click(screen.getByLabelText("Delete search Search 2"));
    await act(async () => { vi.advanceTimersByTime(SS_UNDO_MS + 100); });
    await flush();
    expect(h.deletes).toEqual(["s2"]);
    expect(await screen.findByText("Search 2")).toBeTruthy();
    expect(h.errors.at(-1)).toMatch(/Couldn't delete that saved search/);
  });

  it("the fit bar names the résumé the digest really scores against", async () => {
    mount();
    await screen.findByText("Search 2");
    const bar = screen.getByLabelText("Minimum fit for Search 1 email alerts");
    expect(bar.getAttribute("title")).toMatch(/matching résumé/);
    expect(bar.getAttribute("title")).not.toMatch(/latest scan/);
  });
});
