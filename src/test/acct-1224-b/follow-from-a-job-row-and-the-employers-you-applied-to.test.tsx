/**
 * FOLLOW FROM WHERE THE JOBS ARE (B5, 2026-12-24).
 *
 * Every Jobs-for-you row carries a Follow button that writes the follow row
 * (email off), and Companies you follow offers one tap that follows every
 * employer on the tracker the person has applied to: read from their own
 * rows, Saved rows and employers already followed left out, the page told
 * once.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { db, resetDb, RESUME } from "./fake-db";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/integrations/supabase/client", async () => (await import("./fake-db")).supabaseModule);
vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: vi.fn(async ({ body }: { body: Record<string, unknown> }) => {
    if (body.action === "verify") return { data: { live: {} }, error: null };
    if (body.countOnly) return { data: { total: 0 }, error: null };
    return { data: { total: 3, jobs: [1, 2, 3].map((n) => ({ id: `greenhouse:acme${n}:${20 + n}`, company: `Acme ${n}`, title: `Data Analyst ${n}`, location: "Chicago, IL", applyUrl: `https://a.example/${n}` })) }, error: null };
  }),
}));

import { JobsForYouCard } from "@/components/account/JobsForYouCard";
import { CompaniesYouFollow, appliedEmployers } from "@/components/account/CompaniesYouFollow";
import { resetFollows } from "@/lib/company-follows";
import { SEARCHES_CHANGED_EVENT } from "@/lib/account-job-actions";
import { resetAccountResumeReads } from "@/lib/account-follow-resume";
import { resetSavedSearchesRead } from "@/lib/saved-searches-read";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";

beforeEach(() => {
  resetDb();
  resetFollows();
  resetAccountResumeReads();
  resetSavedSearchesRead();
  clearBoardBudgetRefusal();
  sessionStorage.clear();
});
afterEach(cleanup);

const followInserts = () => db.writes.filter((w) => w.table === "user_job_searches" && w.op === "insert");

describe("a Jobs-for-you row follows its employer", () => {
  it("has a Follow button on each row that saves the follow with its email off", async () => {
    render(<MemoryRouter><JobsForYouCard userId="u1" resumeText={RESUME} industry={null} trackedJobIds={new Set()} /></MemoryRouter>);
    const rows = await screen.findByTestId("jobs-for-you-rows");
    const first = within(rows).getAllByRole("listitem")[0];
    const btn = await within(first).findByRole("button", { name: /Follow company: Acme 3/ });
    await waitFor(() => expect((btn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(btn);
    await waitFor(() => expect(followInserts()).toHaveLength(1));
    expect(followInserts()[0].row).toMatchObject({ user_id: "u1", params: { company: "acme3" }, digest_opt_in: false });
    await waitFor(() => expect(within(first).getByRole("button", { name: /Following: Acme 3/ })).toBeTruthy());
  });
});

describe("follow the employers you've applied to", () => {
  it("picks applied rows' employers once each, never Saved rows or employers followed already", () => {
    const out = appliedEmployers([
      { job_id: "greenhouse:acme:1", company: "Acme", status: "applied" },
      { job_id: "greenhouse:acme:2", company: "Acme", status: "interviewing" },
      { job_id: "lever:beta:3", company: "Beta", status: "saved" },
      { job_id: "ashby:gamma:4", company: "Gamma", status: "rejected" },
      { job_id: null, company: "Typed In", status: "applied" },
      { job_id: "lever:delta:5", company: "Delta", status: "applied" },
    ], [{ id: "f", name: "x", params: { company: "delta" }, last_seen_at: null }]);
    expect(out).toEqual([{ token: "acme", company: "Acme" }, { token: "gamma", company: "Gamma" }]);
  });

  it("follows them all in one tap and tells the page once", async () => {
    db.tables.user_applications = [
      { user_id: "u1", job_id: "greenhouse:acme:1", company: "Acme", status: "applied" },
      { user_id: "u1", job_id: "ashby:gamma:4", company: "Gamma", status: "interviewing" },
      { user_id: "u1", job_id: "lever:beta:3", company: "Beta", status: "saved" },
    ];
    let told = 0;
    const onChange = () => { told++; };
    window.addEventListener(SEARCHES_CHANGED_EVENT, onChange);
    render(<MemoryRouter><CompaniesYouFollow userId="u1" role={null} verdict={() => "unknown" as never} /></MemoryRouter>);
    const btn = await screen.findByRole("button", { name: /Follow the 2 employers you've applied to/ });
    fireEvent.click(btn);
    await waitFor(() => expect(followInserts()).toHaveLength(2));
    expect(followInserts().map((w) => (w.row!.params as { company: string }).company)).toEqual(["acme", "gamma"]);
    expect(followInserts().every((w) => w.row!.digest_opt_in === false)).toBe(true);
    expect(told).toBe(1);
    // Followed now: the offer goes.
    await waitFor(() => expect(screen.queryByRole("button", { name: /employers you've applied to/ })).toBeNull());
    window.removeEventListener(SEARCHES_CHANGED_EVENT, onChange);
  });
});
