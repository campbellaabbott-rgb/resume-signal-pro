// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://resumebooster.work/" }
/**
 * CHECK FIT ROUND 8: THE POSTING PAGE ASKS AGAIN, AS THE BOARD DOES.
 *
 * Round 7 taught the board's fit panel to ask again (FIT_DESC_RETRY_MS) when
 * the employer's site answered a description read with nothing and gave it a
 * few seconds later. The posting page handed the panel its one stored answer,
 * so the panel "asked again" and got the same nothing: the reader was left to
 * open the employer's page, copy and paste. Now the page reads the posting
 * again, and a description that comes back is scored with no paste and shown
 * on the page.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";
import { FIT_DESC_RETRY_MS } from "@/components/jobs/fit/fit-check";

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
    rpc: async () => ({ data: [] }),
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));

import JobPosting from "../../pages/JobPosting";

const PATH = "/jobs/posting/workday/davita/R0490261";
const JD = "As a DaVita RN you deliver dialysis treatments, monitor patient status, educate patients and support patient care. ".repeat(3);
const RESUME = "Registered nurse, BSN. Dialysis, patient care, patient education, IV therapy, BLS, ACLS. ".repeat(3);
const row = () => ({
  id: "workday:davita:R0490261", title: "Registered Nurse", company: "DaVita", location: "Denver, CO", country: "US",
  workMode: null, token: "davita", source: "workday", postedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
  missingSince: null, applyUrl: "https://davita.wd1.myworkdayjobs.com/x/job/R0490261", salary: null, agency: false,
});

beforeEach(() => { invoke.mockReset(); clearBoardBudgetRefusal(); sessionStorage.clear(); localStorage.clear(); vi.useFakeTimers({ shouldAdvanceTime: true }); });
afterEach(() => { cleanup(); vi.useRealTimers(); clearBoardBudgetRefusal(); });
const past = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

it("an empty first read is asked again while the paste box shows, and the late description is scored with no paste", async () => {
  let details = 0;
  invoke.mockImplementation(async (fn: string, opts: { body?: { action?: string } }) => {
    if (fn === "application-fit") return { data: { success: true, data: { pct: 33, matched: ["dialysis", "patient care"], missing: ["epic"] } }, error: null };
    if (opts?.body?.action === "detail") { details++; return { data: { job: row(), description: details >= 3 ? JD : null }, error: null }; }
    return { data: null, error: null };
  });
  sessionStorage.setItem("rb_board_resume", RESUME);
  render(<MemoryRouter initialEntries={[PATH]}><Routes><Route path="/jobs/posting/:source/:token/:key" element={<JobPosting />} /></Routes></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Check fit" }));
  expect(await screen.findByLabelText("Paste its description")).toBeTruthy();
  const before = details;
  await past(FIT_DESC_RETRY_MS[1] + 100);
  expect(details, "the page asked the board again").toBeGreaterThan(before);
  await past(500);
  expect(invoke.mock.calls.some(([fn]) => fn === "application-fit"), "the late description was scored").toBe(true);
  expect(screen.queryByLabelText("Paste its description"), "the paste box outlived the answer").toBeNull();
});
