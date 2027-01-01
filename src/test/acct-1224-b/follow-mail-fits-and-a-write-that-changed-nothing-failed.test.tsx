/**
 * THE EMPLOYER EMAIL CARRIES ONLY ROLES THAT FIT; A WRITE THAT CHANGED NO ROW
 * FAILED; THE EMPLOYER RECORD RIDES ON EACH FOLLOW (B12, U6 c-d, 2026-12-24).
 *
 * With a matching résumé on the account, turning a follow's bell on also sets
 * fit_threshold (the Saved searches card's column, which send-search-digest
 * scores against the same résumé), and the card says the mail is fit-only.
 * Without a résumé the bell is the plain daily digest. An unfollow or a bell
 * that touched no row is a failure, never "done". Each followed employer shows
 * the tracker's employer-record chip where the record clears the gate.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { db, resetDb, RESUME } from "./fake-db";

const toasts = vi.hoisted(() => ({ error: [] as string[] }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn((m: string) => { toasts.error.push(m); }) }) }));
vi.mock("@/integrations/supabase/client", async () => (await import("./fake-db")).supabaseModule);
vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: vi.fn(async ({ body }: { body: Record<string, unknown> }) => (body.countOnly
    ? { data: { total: 0 }, error: null }
    : { data: { total: 4, jobs: [] }, error: null })),
}));

import { CompaniesYouFollow } from "@/components/account/CompaniesYouFollow";
import { FOLLOW_FIT_THRESHOLD, resetFollows, setFollowMail, unfollow } from "@/lib/company-follows";
import { resetAccountResumeReads } from "@/lib/account-follow-resume";
import { resetSavedSearchesRead } from "@/lib/saved-searches-read";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";
import { clearFillCurveCache } from "@/components/account/ClosingSoon";

const FOLLOW = { id: "f1", user_id: "u1", name: "New roles at Acme Corp", params: { company: "acme" }, last_seen_at: null, digest_opt_in: false, fit_threshold: 0 };

beforeEach(() => {
  resetDb();
  resetFollows();
  resetAccountResumeReads();
  resetSavedSearchesRead();
  clearBoardBudgetRefusal();
  clearFillCurveCache();
  sessionStorage.clear();
  toasts.error = [];
  db.tables.user_job_searches = [{ ...FOLLOW }];
});
afterEach(cleanup);

const mount = () => render(<MemoryRouter><CompaniesYouFollow userId="u1" role={null} verdict={() => "unknown" as never} /></MemoryRouter>);
const bellPatches = () => db.writes.filter((w) => w.table === "user_job_searches" && w.op === "update" && w.patch && "digest_opt_in" in w.patch);

describe("the bell", () => {
  it("with a résumé on file mails only the roles that fit it", async () => {
    db.tables.user_profiles = [{ user_id: "u1", matching_resume_text: RESUME }];
    mount();
    await screen.findByText(/4 open Data Analyst jobs/);
    fireEvent.click(screen.getByRole("button", { name: /Email me their new roles/ }));
    await waitFor(() => expect(bellPatches()).toHaveLength(1));
    expect(bellPatches()[0].patch).toMatchObject({ digest_opt_in: true, digest_cadence: "daily", fit_threshold: FOLLOW_FIT_THRESHOLD });
    expect(await screen.findByText("Only roles that fit your résumé")).toBeTruthy();
  });

  it("without a résumé is the plain daily digest", async () => {
    mount();
    await screen.findByText(/4 open jobs/);
    fireEvent.click(screen.getByRole("button", { name: /Email me their new roles/ }));
    await waitFor(() => expect(bellPatches()).toHaveLength(1));
    expect(bellPatches()[0].patch).not.toHaveProperty("fit_threshold");
  });

  it("that changed no row goes back and says it failed", async () => {
    db.zeroRows = true;
    mount();
    await screen.findByText(/4 open jobs/);
    fireEvent.click(screen.getByRole("button", { name: /Email me their new roles/ }));
    await waitFor(() => expect(toasts.error.length).toBe(1));
    expect(screen.getByRole("button", { name: /Email me their new roles/ }).getAttribute("aria-pressed")).toBe("false");
  });
});

describe("writes are read back", () => {
  it("an unfollow or a bell that touched no row is false", async () => {
    db.zeroRows = true;
    expect(await unfollow("f1")).toBe(false);
    expect(await setFollowMail("f1", true, "en")).toBe(false);
    db.zeroRows = false;
    expect(await setFollowMail("f1", true, "en", FOLLOW_FIT_THRESHOLD)).toBe(true);
    expect(db.tables.user_job_searches[0]).toMatchObject({ digest_opt_in: true, fit_threshold: FOLLOW_FIT_THRESHOLD });
    expect(await unfollow("f1")).toBe(true);
    expect(db.tables.user_job_searches).toHaveLength(0);
  });
});

describe("the employer record", () => {
  const record = { company_token: "acme", observability_bucket: "full_read", watched_from: "2026-09-01", tracking_days: 60, filled_roles_90d: 42, relisted_roles_90d: 5, multi_site_title_share: 0.05 };
  it("shows the roles that came down and stayed down", async () => {
    db.curves = [record];
    mount();
    await waitFor(() => expect(document.querySelector('[data-follow-record="stayed-down"]')?.textContent).toMatch(/42/));
  });
  it("shows nothing where the gate refuses the record", async () => {
    db.curves = [{ ...record, observability_bucket: "lap_proven" }];
    mount();
    await screen.findByText(/4 open jobs/);
    expect(document.querySelector("[data-follow-record]")).toBeNull();
  });
});
