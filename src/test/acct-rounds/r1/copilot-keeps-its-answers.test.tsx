/**
 * THE CO-PILOT KEEPS ITS SCREENING ANSWERS ON THE ROW'S KIT (acct round 1, T2).
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const updates: Array<Record<string, unknown>> = [];
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({ update: (p: Record<string, unknown>) => ({ eq: (_c: string, id: unknown) => ({ select: async () => { updates.push(p); return { data: [{ id }], error: null }; } }) }) }),
    functions: { invoke: vi.fn() },
  },
}));
vi.mock("@/components/ApplyAssistantResults", () => ({ ApplyAssistantResults: () => <div data-testid="kit-render" /> }));
vi.mock("@/types/resume-builder", () => ({ normalizeBuilderResume: (x: unknown) => x }));
const seen = vi.hoisted(() => ({ saved: undefined as unknown, onAnswers: null as null | ((a: unknown) => void) }));
vi.mock("@/components/apply/ApplicationAnswers", () => ({
  ApplicationAnswers: (p: { saved?: unknown; onAnswers?: (a: unknown) => void }) => { seen.saved = p.saved; seen.onAnswers = p.onAnswers ?? null; return null; },
}));

import { ApplyCopilotPanel } from "@/components/account/ApplyCopilotPanel";

const KIT = { jobMetadata: { company: "Acme", roleTitle: "Engineer", applyMethodHint: "" }, tailoredResume: { name: "A" }, skillGaps: [], checklist: [], coverLetter: "Dear", answers: { answers: [{ question: "Q", answer: "A" }] } };

describe("answers on the co-pilot's kit", () => {
  it("are handed to the answers panel, and a new draft is saved onto the kit", async () => {
    const onKit = vi.fn();
    render(<MemoryRouter><ApplyCopilotPanel apps={[{ id: "1", company: "Acme", role: "Engineer", status: "saved", job_posting: "y".repeat(200), kit: KIT }]} resumeFor={() => "x".repeat(200)} proActive onKit={onKit} onStatus={() => {}} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /Acme/ }));
    expect(seen.saved).toEqual(KIT.answers);
    const next = { answers: [{ question: "Q2", answer: "A2" }] };
    seen.onAnswers!(next);
    await waitFor(() => expect(onKit).toHaveBeenCalledTimes(1));
    expect(updates[0].kit).toMatchObject({ coverLetter: "Dear", answers: next });
  });
});
