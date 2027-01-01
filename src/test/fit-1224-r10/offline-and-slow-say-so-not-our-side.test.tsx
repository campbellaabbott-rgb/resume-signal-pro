// @vitest-environment jsdom
/**
 * CHECK FIT ROUND 10: OFFLINE AND SLOW SAY SO, NOT "THAT'S ON OUR SIDE".
 *
 * Walked 2026-12-24 with the network cut: Check fit said "We couldn't score
 * this just now. That's on our side, not your résumé." (false: the reader was
 * offline) and offered "Full report", which cannot load offline either. A
 * call past the 20-second limit said the same. Now: offline says so in one
 * line, hides the full report and scores by itself once the browser is back
 * online; a call that ran out of time says it took too long; only a failure
 * that reached us keeps "on our side".
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) }, from: () => { const q: Record<string, unknown> = {}; q.select = () => q; q.eq = () => q; q.maybeSingle = async () => ({ data: null }); return q; } },
}));

import { FitCheckPanel } from "@/components/jobs/fit/FitCheckPanel";
import { FIT_CALL_TIMEOUT_MS, scoreOneJob, type FitOutcome } from "@/components/jobs/fit/fit-check";

const RESUME = "Registered nurse. BLS, ACLS, patient care, triage, medication administration, Epic. ".repeat(3).trim();
const setOnline = (v: boolean) => Object.defineProperty(navigator, "onLine", { configurable: true, get: () => v });
beforeEach(() => { sessionStorage.clear(); localStorage.clear(); setOnline(true); });
afterEach(() => { cleanup(); vi.useRealTimers(); setOnline(true); });

class FunctionsFetchError extends Error { name = "FunctionsFetchError"; }

it("a request that never left the browser is offline, not a failure of ours", async () => {
  const invoke = vi.fn(async () => ({ data: null, error: new FunctionsFetchError("Failed to send a request to the Edge Function") }));
  expect(await scoreOneJob({ jobId: "j", resumeText: RESUME, invoke })).toEqual({ kind: "failed", cause: "offline" });
  setOnline(false);
  const thrown = vi.fn(async () => { throw new Error("anything"); });
  expect(await scoreOneJob({ jobId: "j", resumeText: RESUME, invoke: thrown })).toEqual({ kind: "failed", cause: "offline" });
});

it("a call past the limit is slow, and a 500 is still ours", async () => {
  vi.useFakeTimers();
  const hung = scoreOneJob({ jobId: "j", resumeText: RESUME, invoke: () => new Promise(() => {}) });
  await vi.advanceTimersByTimeAsync(FIT_CALL_TIMEOUT_MS + 1);
  expect(await hung).toEqual({ kind: "failed", cause: "timeout" });
  vi.useRealTimers();
  const http = Object.assign(new Error("Edge Function returned a non-2xx status code"), { name: "FunctionsHttpError", context: { status: 500, json: async () => ({}) } });
  expect(await scoreOneJob({ jobId: "j", resumeText: RESUME, invoke: async () => ({ data: null, error: http }) })).toEqual({ kind: "failed" });
});

const open = (score: (...a: unknown[]) => Promise<FitOutcome>) => render(
  <FitCheckPanel job={{ id: "j1", title: "Nurse", company: "SouthernMED" }} onClose={vi.fn()} phone
    findResume={vi.fn(async () => RESUME)} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={vi.fn(async () => true)}
    score={score as never} />,
);

it("offline: one line, no full report, and it scores itself once back online", async () => {
  const score = vi.fn()
    .mockResolvedValueOnce({ kind: "failed", cause: "offline" })
    .mockResolvedValueOnce({ kind: "score", pct: 25, matched: ["triage"], missing: [] });
  open(score);
  await screen.findByText("You're offline. We'll score it when you're back online.");
  expect(screen.queryByText(/on our side/)).toBeNull();
  expect(screen.queryByRole("button", { name: /Full report/ }), "a report that cannot load offline was offered").toBeNull();
  expect(screen.getByRole("button", { name: /Try again/ })).toBeTruthy();
  await act(async () => { setOnline(true); window.dispatchEvent(new Event("online")); });
  await screen.findByText("Strong match");
  expect(score).toHaveBeenCalledTimes(2);
});

it("slow: says it took too long and offers Try again", async () => {
  open(vi.fn(async (): Promise<FitOutcome> => ({ kind: "failed", cause: "timeout" })));
  await screen.findByText("That took too long, likely a slow connection. Try again.");
  expect(screen.queryByText(/on our side/)).toBeNull();
  expect(screen.getByRole("button", { name: /Try again/ })).toBeTruthy();
});
