/**
 * THE CO-PILOT'S SCREENING ANSWERS ARE KEPT (acct round 1, T2). They lived in
 * memory only: a reload lost them and drafting again spent the writing
 * allowance again. Saved answers are shown without a call, and a new draft is
 * handed back to be kept with the job.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));
vi.mock("@/lib/invoke-job-board", () => ({ invokeJobBoard: async () => ({ data: null }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));

import { ApplicationAnswers, forgetKeptDrafts } from "@/components/apply/ApplicationAnswers";

const RESUME = "r".repeat(200);
const ANSWER = { question: "Why us?", answer: "Because of the data work.", supported: true, note: "" };

beforeEach(() => { invoke.mockReset(); forgetKeptDrafts(); });
afterEach(cleanup);

describe("answers kept with the job", () => {
  it("saved answers show on the next visit with no draft", () => {
    render(<ApplicationAnswers resumeText={RESUME} jobTitle="Analyst" jobCompany="Acme" jobDescription="p" saved={{ answers: [ANSWER], inferred: true, skipped: [], undrafted: [], requirements: [], language: "en", savedAt: "2026-12-24" }} />);
    expect(screen.getByText("Because of the data work.")).toBeTruthy();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("a new draft is handed back to be kept", async () => {
    invoke.mockResolvedValueOnce({ data: { answers: [ANSWER], inferred: true }, error: null });
    const onAnswers = vi.fn();
    render(<ApplicationAnswers resumeText={RESUME} jobTitle="Analyst" jobCompany="Acme" jobDescription="p" onAnswers={onAnswers} />);
    fireEvent.click(screen.getAllByRole("button")[0]);
    await waitFor(() => expect(onAnswers).toHaveBeenCalledTimes(1));
    expect(onAnswers.mock.calls[0][0]).toMatchObject({ answers: [ANSWER], inferred: true });
  });
});
