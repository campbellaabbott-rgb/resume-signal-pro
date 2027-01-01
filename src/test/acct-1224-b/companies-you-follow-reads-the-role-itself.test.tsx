/**
 * COMPANIES YOU FOLLOW READS THE RÉSUMÉ'S ROLE ITSELF (B4, 2026-12-24).
 *
 * Landing straight on Applications (Today never rendered, so the page hands
 * down no role) the card reads the matching résumé and its title itself and
 * counts open jobs in that title, asking the board only once the title is
 * known. When Today opens later and hands down the same title, nothing is read
 * again; a second mount is answered from the tab's copy; a standing board
 * refusal asks nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { db, resetDb, RESUME } from "./fake-db";

const board = vi.hoisted(() => ({ calls: [] as Array<Record<string, unknown>> }));
vi.mock("@/integrations/supabase/client", async () => (await import("./fake-db")).supabaseModule);
vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: vi.fn(async ({ body }: { body: Record<string, unknown> }) => {
    board.calls.push(body);
    if (body.countOnly) return { data: { total: 2 }, error: null };
    return { data: { total: 5, jobs: [{ id: "greenhouse:acme:1", company: "Acme Corp", title: "Data Analyst" }] }, error: null };
  }),
}));

import { CompaniesYouFollow } from "@/components/account/CompaniesYouFollow";
import { resetFollows } from "@/lib/company-follows";
import { resetAccountResumeReads } from "@/lib/account-follow-resume";
import { clearBoardBudgetRefusal, markBoardBudgetRefused } from "@/lib/board-budget";
import { resetSavedSearchesRead } from "@/lib/saved-searches-read";

const verdict = () => "unknown" as never;
const mount = (role?: string | null) => (
  <MemoryRouter><CompaniesYouFollow userId="u1" role={role} verdict={verdict} /></MemoryRouter>
);

beforeEach(() => {
  resetDb();
  board.calls = [];
  resetFollows();
  resetAccountResumeReads();
  resetSavedSearchesRead();
  clearBoardBudgetRefusal();
  sessionStorage.clear();
  db.tables.user_profiles = [{ user_id: "u1", matching_resume_text: RESUME, matching_scan_id: null }];
  db.tables.user_job_searches = [{ id: "f1", name: "New roles at Acme Corp", params: { company: "acme" }, last_seen_at: "2026-12-01T00:00:00Z", digest_opt_in: false }];
});
afterEach(cleanup);

const openLists = () => board.calls.filter((b) => !b.countOnly);

describe("landing on Applications with no role handed down", () => {
  it("reads the résumé's title and asks the board once, for that title", async () => {
    render(mount(null));
    expect(await screen.findByText(/5 open Data Analyst jobs/)).toBeTruthy();
    expect(db.invokes.filter((i) => i.body.action === "fit-terms")).toHaveLength(1);
    expect(openLists()).toHaveLength(1);
    expect(openLists()[0]).toMatchObject({ companies: ["acme"], q: "Data Analyst" });
  });

  it("reads nothing again when Today later hands down the same title", async () => {
    const view = render(mount(null));
    await screen.findByText(/5 open Data Analyst jobs/);
    const before = board.calls.length;
    view.rerender(mount("Data Analyst"));
    await new Promise((r) => setTimeout(r, 20));
    expect(board.calls.length).toBe(before);
  });

  it("answers a second mount from the tab's copy", async () => {
    const view = render(mount(null));
    await screen.findByText(/5 open Data Analyst jobs/);
    const before = board.calls.length;
    view.unmount();
    render(mount(null));
    expect(await screen.findByText(/5 open Data Analyst jobs/)).toBeTruthy();
    expect(board.calls.length).toBe(before);
    expect(db.invokes.filter((i) => i.body.action === "fit-terms")).toHaveLength(1);
  });

  it("asks the board nothing while its allowance is refused", async () => {
    markBoardBudgetRefused({ code: "address", limit: 100, resetAt: new Date(Date.now() + 3_600_000).toISOString() });
    render(mount(null));
    await waitFor(() => expect(document.querySelector("[data-board-refused]")).toBeTruthy());
    expect(board.calls).toHaveLength(0);
  });

  it("with no résumé counts every open job there", async () => {
    db.tables.user_profiles = [];
    render(mount(null));
    expect(await screen.findByText(/5 open jobs/)).toBeTruthy();
    expect(openLists()[0].q).toBeUndefined();
  });
});
