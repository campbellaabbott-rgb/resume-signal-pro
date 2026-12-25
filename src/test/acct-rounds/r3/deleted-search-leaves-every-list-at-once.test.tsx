/**
 * A DELETED SAVED SEARCH LEAVES EVERY LIST AT ONCE (acct round 3, r2 leftovers 7 + 8).
 *
 * BEFORE. Deleting a saved search hid it in Saved searches and sent the delete
 * after a six-second Undo. Today's "new since" line and Companies you follow
 * re-read only once the delete was written, so for those six seconds they
 * still showed what the person had just deleted.
 *
 * NOW. The Saved searches card says which ids wait out their Undo
 * (lib/saved-search-hidden); the other two leave them out at once, and Undo
 * brings them back everywhere.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { db, resetDb } from "../../acct-1224-b/fake-db";

const h = vi.hoisted(() => ({ toasts: [] as Array<{ msg: string; action?: { label: string; onClick: () => void } }> }));
vi.mock("sonner", () => ({
  toast: Object.assign((msg: string, o?: { action?: { label: string; onClick: () => void } }) => { h.toasts.push({ msg, action: o?.action }); }, {
    error: () => undefined, success: () => undefined,
  }),
}));
vi.mock("@/integrations/supabase/client", async () => (await import("../../acct-1224-b/fake-db")).supabaseModule);
vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: vi.fn(async ({ body }: { body: Record<string, unknown> }) => (body.countOnly
    ? { data: { total: 2 }, error: null }
    : { data: { total: 0, jobs: [] }, error: null })),
}));
vi.mock("@/lib/saved-search-news", async (orig) => ({
  ...(await orig<typeof import("@/lib/saved-search-news")>()),
  newSinceCounts: async (rows: Array<{ id: string }>) => Object.fromEntries(rows.map((r) => [r.id, { n: 3, capped: false }])),
}));

import { SavedSearchesCard } from "@/components/account/SavedSearchesCard";
import { SavedSearchNews } from "@/components/account/SavedSearchNews";
import { CompaniesYouFollow } from "@/components/account/CompaniesYouFollow";
import { resetFollows } from "@/lib/company-follows";
import { resetSavedSearchesRead } from "@/lib/saved-searches-read";
import { resetAccountResumeReads } from "@/lib/account-follow-resume";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";
import { resetHiddenSavedSearches } from "@/lib/saved-search-hidden";

const settle = async () => { await act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); }); };
const verdict = () => "unknown" as never;

beforeEach(() => {
  resetDb(); resetFollows(); resetSavedSearchesRead(); resetAccountResumeReads(); clearBoardBudgetRefusal(); resetHiddenSavedSearches();
  sessionStorage.clear();
  h.toasts = [];
  db.tables.user_job_searches = [
    { id: "s1", name: "Data Analyst in Chicago", params: { q: "Data Analyst" }, last_seen_at: "2026-12-01T00:00:00Z", digest_opt_in: true, fit_threshold: 0, digest_cadence: "daily" },
    { id: "f1", name: "New roles at Acme Corp", params: { company: "acme" }, last_seen_at: "2026-12-01T00:00:00Z", digest_opt_in: false, fit_threshold: 0, digest_cadence: "daily" },
  ];
});
afterEach(cleanup);

const mount = () => render(
  <MemoryRouter>
    <div data-testid="today"><SavedSearchNews /></div>
    <CompaniesYouFollow userId="u1" role="Data Analyst" verdict={verdict} />
    <SavedSearchesCard />
  </MemoryRouter>,
);
const news = () => screen.getByTestId("today");
const follows = () => screen.getByTestId("companies-you-follow");

describe("during the six-second Undo", () => {
  it("Today's new-since line drops the deleted search at once, and Undo brings it back", async () => {
    mount();
    await settle();
    expect(news().querySelector('[data-search-news-row="s1"]')).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Delete search Data Analyst in Chicago" }));
    expect(news().querySelector('[data-search-news-row="s1"]')).toBeNull();
    expect(db.writes.filter((w) => w.op === "delete"), "nothing written yet").toHaveLength(0);
    await act(async () => { h.toasts.at(-1)!.action!.onClick(); });
    expect(news().querySelector('[data-search-news-row="s1"]')).not.toBeNull();
  });

  it("Companies you follow drops the deleted follow at once, and Undo brings it back", async () => {
    mount();
    await settle();
    expect(follows()).toHaveTextContent("Acme Corp");
    fireEvent.click(screen.getByRole("button", { name: "Delete search New roles at Acme Corp" }));
    expect(follows()).not.toHaveTextContent("Acme Corp");
    await act(async () => { h.toasts.at(-1)!.action!.onClick(); });
    expect(follows()).toHaveTextContent("Acme Corp");
  });
});
