// @vitest-environment jsdom
/**
 * CHECK FIT ROUND 4: A SCORE THAT NEVER COMES ENDS IN "TRY AGAIN".
 *
 * The scoring call had no clock. A function that hung (a cold start, a
 * worker out of resources: both seen on the board's scorer) left the panel
 * on "Scoring your résumé against this posting…" with nothing to press, for
 * as long as the platform let the call run. One posting scores in 1–4 s
 * (measured live 2026-12-23); past 20 s the call is a failure, which the
 * panel says and offers to retry.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) }, from: () => ({}) },
}));

import { FitCheckPanel } from "@/components/jobs/fit/FitCheckPanel";
import { FIT_CALL_TIMEOUT_MS, scoreAgainstText, scoreOneJob } from "@/components/jobs/fit/fit-check";

const RESUME = "Alex Sample. Software engineer. Python, Java, TypeScript, React, AWS, Docker, Kubernetes. ".repeat(3).trim();
const never = () => new Promise<never>(() => {});

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("a scorer that never answers", () => {
  it("is a failure after FIT_CALL_TIMEOUT_MS, for the board's scorer, the pasted-text scorer and a description fetch", async () => {
    expect(FIT_CALL_TIMEOUT_MS).toBeLessThanOrEqual(30_000);
    vi.useFakeTimers();
    const a = scoreOneJob({ jobId: "j", resumeText: RESUME, invoke: never });
    const b = scoreAgainstText({ jobId: "j", resumeText: RESUME, text: "x ".repeat(200), invoke: never });
    const noRow = vi.fn(async () => ({ data: { fits: {} }, error: null }));
    const c = scoreOneJob({ jobId: "j", resumeText: RESUME, invoke: noRow, description: never });
    await vi.advanceTimersByTimeAsync(FIT_CALL_TIMEOUT_MS + 1);
    expect(await a).toMatchObject({ kind: "failed" });
    expect(await b).toMatchObject({ kind: "failed" });
    expect(await c).toMatchObject({ kind: "failed" });
  });

  it("a fast answer is untouched by the clock", async () => {
    const invoke = vi.fn(async () => ({ data: { fits: { j: 12 }, matched: { j: ["python"] }, missing: { j: ["go"] } }, error: null }));
    expect(await scoreOneJob({ jobId: "j", resumeText: RESUME, invoke })).toEqual({ kind: "score", pct: 12, matched: ["python"], missing: ["go"] });
  });

  it("the panel stops spinning and offers Try again", async () => {
    vi.useFakeTimers();
    const invoke = vi.fn(never);
    render(<FitCheckPanel job={{ id: "j", title: "Software Engineer", company: "RTX" }} onClose={vi.fn()} phone={false}
      findResume={async () => RESUME} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={async () => true}
      score={(args) => scoreOneJob({ ...args, invoke })} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(document.querySelector("[data-fit-status]")?.getAttribute("data-fit-status")).toBe("scoring");
    await act(async () => { await vi.advanceTimersByTimeAsync(FIT_CALL_TIMEOUT_MS + 1); });
    expect(document.querySelector("[data-fit-failed]")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
