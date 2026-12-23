// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://resumebooster.work/" }
/**
 * CHECK FIT ROUND 9: THE POSTING PAGE ASKS AGAIN ON ITS OWN.
 *
 * Walked 2026-12-23: /jobs/posting/workday/hpe~wd5~acjobsite/1210917 opened
 * with no description, "We couldn't load the full description here", and
 * under Check fit "We don't hold this posting's description: paste it…". The
 * employer's system gave the description on the next ask, five seconds later,
 * but the page asked only once the reader pressed Check fit (round 8). Now an
 * empty first read is asked again at FIT_DESC_RETRY_MS with no press, the
 * section says "Loading the description…" meanwhile, and "paste it" is said
 * only once the last ask came back empty.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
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

const PATH = "/jobs/posting/workday/hpe~wd5~acjobsite/1210917";
const JD = "Software Engineer 2. Build cloud services in Go and Python on Kubernetes; design APIs; review code; mentor engineers. ".repeat(3);
const row = () => ({
  id: "workday:hpe~wd5~acjobsite:1210917", title: "Software Engineer 2", company: "HPE", location: "Sunnyvale, CA", country: "US",
  workMode: null, token: "hpe~wd5~acjobsite", source: "workday", postedAt: new Date(Date.now() - 86_400_000).toISOString(),
  missingSince: null, applyUrl: "https://hpe.wd5.myworkdayjobs.com/acjobsite/job/1210917", salary: null, agency: false,
});

beforeEach(() => { invoke.mockReset(); clearBoardBudgetRefusal(); sessionStorage.clear(); localStorage.clear(); vi.useFakeTimers({ shouldAdvanceTime: true }); });
afterEach(() => { cleanup(); vi.useRealTimers(); clearBoardBudgetRefusal(); });
const past = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
const mount = (describeOn: (n: number) => string | null) => {
  let details = 0;
  invoke.mockImplementation(async (_fn: string, opts: { body?: { action?: string } }) => {
    if (opts?.body?.action === "detail") { details++; return { data: { job: row(), description: describeOn(details) }, error: null }; }
    return { data: null, error: null };
  });
  render(<MemoryRouter initialEntries={[PATH]}><Routes><Route path="/jobs/posting/:source/:token/:key" element={<JobPosting />} /></Routes></MemoryRouter>);
  return () => details;
};

it("an empty first read is asked again with no press, and the description shows", async () => {
  const details = mount((n) => (n >= 2 ? JD : null));
  await screen.findByRole("button", { name: "Check fit" });
  expect(screen.getByText("Loading the description…")).toBeTruthy();
  expect(screen.queryByText(/We don't hold this posting's description/), "told to paste while still asking").toBeNull();
  await past(FIT_DESC_RETRY_MS[0] + 100);
  expect(details()).toBe(2);
  expect(await screen.findAllByText(/Build cloud services in Go and Python/)).not.toHaveLength(0);
  await past(FIT_DESC_RETRY_MS[2] + 100);
  expect(details(), "asked again after it came").toBe(2);
});

it("a posting with truly none says 'paste it' after the last ask, and stops asking", async () => {
  const details = mount(() => null);
  await screen.findByRole("button", { name: "Check fit" });
  await past(FIT_DESC_RETRY_MS[FIT_DESC_RETRY_MS.length - 1] + 100);
  expect(await screen.findByText(/We don't hold this posting's description/)).toBeTruthy();
  expect(screen.queryByText("Loading the description…")).toBeNull();
  await past(30_000);
  expect(details()).toBe(1 + FIT_DESC_RETRY_MS.length);
});
