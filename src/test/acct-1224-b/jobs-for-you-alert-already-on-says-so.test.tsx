/**
 * THE JOBS-FOR-YOU ALERT BUTTON SAYS WHEN ITS ALERT IS ALREADY ON (B11).
 *
 * It reset to "Email me new matches like these" on every visit, even when the
 * search on screen already mailed daily. It now reads the saved searches: a
 * row with the same filters that mails reads "Emailing you new matches
 * daily", and the button writes nothing. A saved row with its email off is
 * still an offer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { db, resetDb, RESUME } from "./fake-db";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/integrations/supabase/client", async () => (await import("./fake-db")).supabaseModule);
vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: vi.fn(async ({ body }: { body: Record<string, unknown> }) => {
    if (body.action === "verify") return { data: { live: {} }, error: null };
    return { data: { total: 30, jobs: [1, 2].map((n) => ({ id: `greenhouse:acme:${n}`, company: "Acme", title: `Data Analyst ${n}`, location: "Chicago, IL", applyUrl: `https://a.example/${n}` })) }, error: null };
  }),
}));

import { JobsForYouCard } from "@/components/account/JobsForYouCard";
import { resetFollows } from "@/lib/company-follows";
import { resetSavedSearchesRead } from "@/lib/saved-searches-read";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";

// The search the card makes for this résumé: the title in the résumé's place.
const SEARCH = { q: "Data Analyst", location: "Chicago", country: "US" };

beforeEach(() => {
  resetDb();
  resetFollows();
  resetSavedSearchesRead();
  clearBoardBudgetRefusal();
  sessionStorage.clear();
});
afterEach(cleanup);

const mount = () => render(<MemoryRouter><JobsForYouCard userId="u1" resumeText={RESUME} industry={null} trackedJobIds={new Set()} /></MemoryRouter>);
const alertButton = () => document.querySelector("[data-jfy-alert]") as HTMLButtonElement | null;

describe("the alert button", () => {
  it("reads as on when the search already mails", async () => {
    db.tables.user_job_searches = [{ id: "s1", name: "Data Analyst in Chicago", params: SEARCH, digest_opt_in: true, last_seen_at: null }];
    mount();
    await waitFor(() => expect(alertButton()?.getAttribute("data-jfy-alert")).toBe("on"));
    expect(alertButton()!.textContent).toMatch(/Emailing you new matches daily/);
    expect(alertButton()!.disabled).toBe(true);
  });

  it("is still an offer when the saved search does not mail", async () => {
    db.tables.user_job_searches = [{ id: "s1", name: "Data Analyst in Chicago", params: SEARCH, digest_opt_in: false, last_seen_at: null }];
    mount();
    await screen.findByTestId("jobs-for-you-rows");
    await new Promise((r) => setTimeout(r, 20));
    expect(alertButton()?.getAttribute("data-jfy-alert")).toBe("idle");
    expect(alertButton()!.textContent).toMatch(/Email me new matches like these/);
  });
});
