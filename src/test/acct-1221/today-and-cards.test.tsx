/**
 * WHAT BRINGS A PERSON BACK IS ON TODAY (2026-12-21): the new jobs for their
 * saved searches, each opening its search. The board is asked for each count
 * once a visit, though Today and Settings both show it.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";

const h = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  updates: [] as Array<{ id: string; patch: Record<string, unknown> }>,
  bodies: [] as Array<Record<string, unknown>>,
  totals: {} as Record<string, unknown>,
}));
vi.mock("@/integrations/supabase/client", () => {
  const chain = (table: string) => {
    const q: Record<string, unknown> = {};
    let patch: Record<string, unknown> | null = null;
    let deleting = false;
    q.select = () => q; q.order = () => q;
    q.limit = () => Promise.resolve({ data: table === "user_job_searches" ? h.rows : [], error: null });
    q.maybeSingle = () => Promise.resolve({ data: null, error: null });
    q.update = (p: Record<string, unknown>) => { patch = p; return q; };
    q.delete = () => { deleting = true; return q; };
    q.eq = (_c: string, id: string) => {
      if (patch) h.updates.push({ id, patch });
      if (deleting) {
        // The delete asks for the deleted ids back (acct round 2, T9).
        const had = h.rows.some((r) => r.id === id);
        h.rows = h.rows.filter((r) => r.id !== id);
        const answer = { data: had ? [{ id }] : [], error: null };
        return Object.assign(Promise.resolve(answer), { select: () => Promise.resolve(answer) });
      }
      return Promise.resolve({ data: null, error: null });
    };
    return q;
  };
  return { supabase: { from: chain } };
});
vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: vi.fn(async ({ body }: { body: Record<string, unknown> }) => {
    h.bodies.push(body);
    const t = h.totals[String(body.q)];
    if (t === "down") throw new Error("down");
    return { data: typeof t === "object" ? t : { total: t ?? 0 } };
  }),
}));

import { SavedSearchNews } from "@/components/account/SavedSearchNews";
import { NotificationsPanel } from "@/components/account/NotificationsPanel";
import { SS_UNDO_MS } from "@/components/account/SavedSearchesCard";

const search = (id: string) => ({ id, name: `${id} jobs`, params: { q: id }, last_seen_at: "2026-12-01T00:00:00Z", digest_opt_in: false, fit_threshold: 0, digest_cadence: "weekly" });
let at = "";
function Where() { const l = useLocation(); at = l.pathname + l.search; return null; }
const settle = async () => { await act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); }); };
const page = (settings = false) => <MemoryRouter initialEntries={["/account"]}><SavedSearchNews />{settings && <NotificationsPanel />}<Where /></MemoryRouter>;
const lines = () => [...document.querySelectorAll("[data-search-news-row]")].map((b) => b.textContent);

beforeEach(() => { h.rows = ["nurse", "cook", "driver", "clerk"].map(search); h.updates = []; h.bodies = []; h.totals = {}; });
afterEach(cleanup);

describe("Today's new jobs", () => {
  it("says there are new jobs (no summed total: one job can match two searches), then the three searches with the most, and where the rest are", async () => {
    h.totals = { nurse: 2, cook: 9, driver: 1, clerk: 4 };
    render(page());
    await settle();
    expect(document.querySelector("[data-new-headline]")!.textContent).toBe("New jobs for your saved searches since your last visit");
    expect(lines()).toEqual(["cook jobs 9 new View →", "clerk jobs 4 new View →", "nurse jobs 2 new View →"]);
    expect(screen.getByText("1 more under Saved searches.").getAttribute("href")).toBe("#searches");
  });

  it("a line opens its own search on the board and starts its count again from now", async () => {
    h.totals = { nurse: 2, cook: 9 };
    render(page());
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /nurse jobs/ }));
    await settle();
    expect(at).toBe("/jobs?q=nurse");
    expect(h.updates.map((u) => u.id)).toEqual(["nurse"]);
    expect(Date.parse(String(h.updates[0].patch.last_seen_at))).toBeGreaterThan(Date.now() - 60_000);
    expect(h.updates[0].patch.locale).toBe("en");
  });

  // Acct round 8 (X18): no news is no longer nothing. The searches stay on
  // Today as one quiet line, which names no count (an unanswered count is not 0).
  it.each([["nothing is new", {}], ["the board does not answer", { nurse: "down", cook: "down", driver: "down", clerk: "down" }]])("shows only the quiet line of searches when %s", async (_n, totals) => {
    h.totals = totals;
    render(page());
    await settle();
    expect(document.querySelector("[data-new-headline]")).toBeNull();
    expect(lines()).toEqual([]);
    const quiet = document.querySelector("[data-search-quiet]")!;
    expect(quiet.textContent).toContain("Your saved searches:");
    expect(quiet.textContent).not.toMatch(/\d+ new/);
  });

  it("Settings reuses the counts, badges each row and says no second headline", async () => {
    h.totals = { nurse: 2, cook: { total: 10_000, countCapped: true } };
    const v = render(page());
    await settle();
    expect(h.bodies).toHaveLength(4);
    v.rerender(page(true));
    await settle();
    expect(h.bodies, "the board was asked again").toHaveLength(4);
    expect(document.querySelector('[data-notif-search="nurse"]')!.textContent).toMatch(/2 new/);
    expect(document.querySelectorAll("[data-new-headline]")).toHaveLength(1);
    expect(document.querySelector("#emails [data-new-headline]")).toBeNull();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(screen.getByRole("button", { name: "Delete search nurse jobs" }));
      // The delete is sent once its Undo has passed (acct round 2, T9).
      await act(async () => { vi.advanceTimersByTime(SS_UNDO_MS + 10); });
    } finally { vi.useRealTimers(); }
    await settle();
    expect(lines(), "a deleted search stayed on Today").toEqual(["cook jobs 10,000+ new View →"]);
  });

  it("the next visit counts afresh", async () => {
    h.totals = { nurse: 2 };
    const v = render(page()); await settle(); v.unmount();
    render(page()); await settle();
    expect(h.bodies).toHaveLength(8);
  });
});

it("the empty Companies you follow points at nothing that is not there", () => {
  const above = /above|oben|arriba|ci-dessus|ऊपर|hierboven|acima|itaas/i;
  for (const l of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
    const s = JSON.parse(readFileSync(resolve(__dirname, `../../i18n/shards/account/${l}.json`), "utf8")).accountView.followEmpty as string;
    expect(s, l).not.toMatch(above);
  }
});
