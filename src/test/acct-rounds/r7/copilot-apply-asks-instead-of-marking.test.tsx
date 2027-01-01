/**
 * ACCT ROUND 7, T7: THE CO-PILOT'S APPLY NO LONGER MARKS THE ROW APPLIED.
 *
 * BEFORE. Apply opened the employer's page and moved the row to Applied with
 * today's date on the click, before anything was sent. A week later the
 * person was nudged to follow up an application they never made.
 * NOW. The click only hands the row to the account, which asks "Did you
 * apply?" when the person comes back (U3).
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ update: () => ({ eq: () => Promise.resolve({ error: null }) }) }), functions: { invoke: vi.fn() } },
}));
vi.mock("@/components/ApplyAssistantResults", () => ({ ApplyAssistantResults: () => <div data-testid="kit-render" /> }));
vi.mock("@/types/resume-builder", () => ({ normalizeBuilderResume: (x: unknown) => x }));

import { ApplyCopilotPanel, type CopilotApp } from "@/components/account/ApplyCopilotPanel";

const row = (over: Partial<CopilotApp> = {}): CopilotApp => ({
  id: "r1", company: "Acme", role: "Engineer", status: "saved", job_posting: "y".repeat(200), apply_url: "https://acme.example/apply", job_id: "greenhouse:acme:1",
  kit: { tailoredResume: { name: "Jo" }, coverLetter: "Dear team", jobMetadata: { company: "Acme", roleTitle: "Engineer", applyMethodHint: "" }, skillGaps: [], checklist: [] },
  ...over,
});

describe("the co-pilot's Apply", () => {
  it("does not mark the row Applied on the click; it hands the row on to be asked about", () => {
    const onStatus = vi.fn();
    const onApplyOpen = vi.fn();
    render(<MemoryRouter><ApplyCopilotPanel apps={[row()]} resumeFor={() => "x".repeat(200)} proActive onKit={() => {}} onStatus={onStatus} onApplyOpen={onApplyOpen} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("link", { name: /Apply/ }));
    expect(onStatus, "the click recorded an application nobody had sent").not.toHaveBeenCalled();
    expect(onApplyOpen).toHaveBeenCalledWith(expect.objectContaining({ id: "r1", company: "Acme" }));
  });
});
