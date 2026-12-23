// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://resumebooster.work/" }
/**
 * A JOB PAGE OFFERED ONLY "APPLY" AND NEVER THE FREE SCORE AGAINST IT.
 *
 * WHAT WAS WRONG. The posting page holds the employer's whole description,
 * and the scanner on "/" already reads a posting handed to it (the board's
 * "Check my fit" writes it, Index reads it on mount and pre-fills the job
 * description). Yet the page's one action was Apply: 23 of 40 sampled posting
 * descriptions promise a résumé check (commercial-readiness plan, 2026-10-08)
 * and the page offered none.
 *
 * WHAT THIS HOLDS. A live posting with a description shows the free fit check
 * ("Check my fit, free" since the page took the board's listing vocabulary,
 * 2026-10-12; it read "Score my résumé against this job (free)" before);
 * pressing it is counted (with the page view that is its denominator) and,
 * SINCE 2026-12-22, opens the board's fit panel on the page instead of
 * leaving it (owner: "make it as easy as possible, like a couple of
 * clicks"): with no résumé it asks for one once, then scores; the scored
 * answer's "Full report" (since round 2 it is offered only once there is an
 * answer, the ask itself is kept to the résumé) stores
 * the posting for the scanner through the same hand-off the scanner reads
 * and lands on "/resume-checker#upload" (the scanner's address since the
 * homepage switch-over), as the button itself used to. A description too
 * short to score (or none) no longer hides the button (Check fit round 3,
 * 2026-12-22): the panel opens on the employer's own page and a box to paste
 * the description into, with no scoring call that could only say there is
 * nothing to score. Apply on the employer's site stays the first action.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { allowAnalytics } from "./helpers/analytics-consent";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";
import { takeJdHandoff } from "@/lib/jd-handoff";

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
    rpc: async () => ({ data: [] }),
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));

import JobPosting from "../pages/JobPosting";

const PATH = "/jobs/posting/greenhouse/acme/4012345";
const DESCRIPTION = "We are hiring a staff accountant to own month-end close, reconciliations and audit support. ".repeat(4);
const row = () => ({
  id: "greenhouse:acme:4012345", title: "Staff Accountant", company: "Acme", location: "Austin, TX", country: "US",
  workMode: null, token: "acme", source: "greenhouse", postedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
  missingSince: null, applyUrl: "https://boards.greenhouse.io/acme/jobs/4012345", salary: null, agency: false,
});

function Scanner() {
  const loc = useLocation();
  return <div data-testid="scanner">{`${loc.pathname}${loc.hash}`}</div>;
}
const at = () =>
  render(
    <MemoryRouter initialEntries={[PATH]}>
      <Routes>
        <Route path="/jobs/posting/:source/:token/:key" element={<JobPosting />} />
        <Route path="/resume-checker" element={<Scanner />} />
      </Routes>
    </MemoryRouter>,
  );
function hookFetch() {
  vi.stubEnv("DEV", false);
  const spy = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ status: "recorded" }), { status: 200 }));
  vi.stubGlobal("fetch", spy);
  return () =>
    spy.mock.calls
      .filter(([u]) => String(u).endsWith("/functions/v1/track-ab-event"))
      .map(([, init]) => JSON.parse(String((init as RequestInit).body)) as { testName: string; variant: string; metadata?: { page?: string } });
}

beforeEach(() => { invoke.mockReset(); clearBoardBudgetRefusal(); sessionStorage.clear(); allowAnalytics(); });
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); clearBoardBudgetRefusal(); });

describe("a job page offers the free score against its own posting", () => {
  it("the button opens the fit panel in place, is counted, and its Full report hands the posting to the scanner", async () => {
    const sent = hookFetch();
    invoke.mockImplementation(async (fn: string) => fn === "job-fit"
      ? { data: { fits: { "greenhouse:acme:4012345": 41 }, matched: { "greenhouse:acme:4012345": ["reconciliations"] }, missing: { "greenhouse:acme:4012345": ["audit"] } }, error: null }
      : { data: { job: row(), description: DESCRIPTION }, error: null });
    at();
    const button = await screen.findByRole("button", { name: "Check my fit, free" });
    await waitFor(() => expect(sent().some((b) => b.testName === "job_page" && b.variant === "posting_view")).toBe(true));
    expect(sent().find((b) => b.variant === "posting_view")!.metadata?.page).toBe(PATH);

    fireEvent.click(button);
    // In place: the panel asks for the résumé once (none is held in this tab).
    expect(await screen.findByText("Add your résumé once")).toBeTruthy();
    expect(screen.queryByTestId("scanner")).toBeNull();
    await waitFor(() => expect(sent().some((b) => b.testName === "job_page" && b.variant === "score_against_job")).toBe(true));
    expect(screen.queryByRole("button", { name: "Full report" }), "the ask is only the résumé").toBeNull();
    fireEvent.change(await screen.findByLabelText("Your résumé text"), { target: { value: "Staff accountant. Month-end close, reconciliations, GAAP, NetSuite, Excel. ".repeat(3) } });
    fireEvent.click(screen.getByRole("button", { name: "Score this job" }));
    fireEvent.click(await screen.findByRole("button", { name: "Full report" }));
    expect((await screen.findByTestId("scanner")).textContent).toBe("/resume-checker#upload");
    // What the scanner will read on mount: this posting, whole.
    // ...and the résumé it was scored with, so the scanner does not ask again.
    expect(takeJdHandoff()).toEqual({
      jd: DESCRIPTION, title: "Staff Accountant", company: "Acme", applyUrl: "https://boards.greenhouse.io/acme/jobs/4012345",
      resumeText: expect.stringContaining("Staff accountant. Month-end close"),
    });
  });

  it("Apply stays, and stays first", async () => {
    invoke.mockResolvedValue({ data: { job: row(), description: DESCRIPTION }, error: null });
    at();
    const score = await screen.findByRole("button", { name: "Check my fit, free" });
    const apply = screen.getByRole("link", { name: /Apply on Acme's site/ });
    expect(apply.compareDocumentPosition(score) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("a description too short to score opens the employer's page and a paste box, with no scoring call", async () => {
    invoke.mockResolvedValue({ data: { job: row(), description: "Short blurb." }, error: null });
    sessionStorage.setItem("rb_board_resume", "Staff accountant. Month-end close, reconciliations, GAAP, NetSuite, Excel. ".repeat(3));
    at();
    fireEvent.click(await screen.findByRole("button", { name: "Check my fit, free" }));
    expect(await screen.findByLabelText("Paste its description")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Open the posting/ }).getAttribute("href")).toBe("https://boards.greenhouse.io/acme/jobs/4012345");
    expect(screen.queryByRole("button", { name: "Full report" })).toBeNull();
    expect(invoke.mock.calls.some(([fn]) => fn === "job-fit" || fn === "application-fit"), "nothing to score, so nothing asked").toBe(false);
  });
});
