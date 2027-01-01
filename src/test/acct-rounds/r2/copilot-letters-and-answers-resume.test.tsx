/**
 * THE CO-PILOT SAYS WHAT A RUN WILL WRITE, AND SAVED ANSWERS SAY WHICH RÉSUMÉ
 * THEY CAME FROM (acct round 2, from round 1's leftovers 8 and 12). Each case
 * failed before the fix:
 *  - rows that already had their tailored résumé (a row kit) were counted as
 *    "Prep N tailored applications" when the run writes only their letters;
 *  - answers kept on the kit showed after the matching résumé changed, with
 *    nothing to say they were drafted from another one.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({ update: () => ({ eq: () => ({ select: async () => ({ data: [], error: null }) }) }) }),
    functions: { invoke: vi.fn(async () => ({ data: null, error: null })) },
    auth: { getSession: async () => ({ data: { session: null } }) },
  },
}));
vi.mock("@/lib/invoke-job-board", () => ({ invokeJobBoard: vi.fn(async () => ({ data: null, error: null })) }));
vi.mock("@/components/ApplyAssistantResults", () => ({ ApplyAssistantResults: () => <div data-testid="kit-render" /> }));
vi.mock("@/types/resume-builder", () => ({ normalizeBuilderResume: (x: unknown) => x }));

import { ApplyCopilotPanel } from "@/components/account/ApplyCopilotPanel";
import { ApplicationAnswers, savedAnswersFromOlderResume } from "@/components/apply/ApplicationAnswers";
import { resumeFingerprint } from "@/lib/gap-report";

afterEach(cleanup);

const ROW_KIT = { jobMetadata: { company: "Acme", roleTitle: "Engineer", applyMethodHint: "" }, tailoredResume: { name: "A" }, skillGaps: [], checklist: [] };
const row = (id: string, company: string, kit: unknown) => ({ id, company, role: "Engineer", status: "saved", job_posting: "y".repeat(200), kit });
const mount = (apps: unknown[]) => render(<MemoryRouter><ApplyCopilotPanel apps={apps as never} resumeFor={() => "x".repeat(200)} proActive onKit={() => {}} onStatus={() => {}} /></MemoryRouter>);

describe("the co-pilot's batch button", () => {
  it("says it writes cover letters when every row left already has its tailored résumé", () => {
    mount([row("1", "Acme", ROW_KIT), row("2", "Beta", ROW_KIT)]);
    expect(screen.getByRole("button", { name: "Write 2 cover letters" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Prep 2 tailored/ })).toBeNull();
  });
  it("still says Prep when a row has nothing yet", () => {
    mount([row("1", "Acme", ROW_KIT), row("2", "Beta", null)]);
    expect(screen.getByRole("button", { name: "Prep 2 tailored applications" })).toBeTruthy();
  });
});

const RESUME_NOW = "Engineer with ten years of Go and Kubernetes. ".repeat(5);
const RESUME_THEN = "Engineer with two years of Python. ".repeat(5);
const saved = (fp?: string) => ({ answers: [{ question: "Why us?", answer: "Because.", supported: true, note: "" }], inferred: true, skipped: [], undrafted: [], requirements: [], language: "en", savedAt: "2026-12-20T00:00:00Z", ...(fp ? { resumeFingerprint: fp } : {}) });
const answers = (s: unknown) => render(<MemoryRouter><ApplicationAnswers resumeText={RESUME_NOW} jobTitle="Engineer" jobCompany="Acme" jobDescription={"y".repeat(200)} saved={s} /></MemoryRouter>);

describe("saved screening answers", () => {
  it("drafted from another résumé say so", () => {
    answers(saved(resumeFingerprint(RESUME_THEN.trim())));
    expect(screen.getByText("Because.")).toBeTruthy();
    expect(document.querySelector("[data-answers-older-resume]")!.textContent).toMatch(/earlier version of your résumé/);
  });
  it("drafted from this résumé, or saved before the fingerprint, say nothing", () => {
    answers(saved(resumeFingerprint(RESUME_NOW.trim())));
    expect(document.querySelector("[data-answers-older-resume]")).toBeNull();
    cleanup();
    answers(saved());
    expect(document.querySelector("[data-answers-older-resume]")).toBeNull();
  });
  it("the rule", () => {
    expect(savedAnswersFromOlderResume(saved("1:a"), RESUME_NOW)).toBe(true);
    expect(savedAnswersFromOlderResume(saved(resumeFingerprint(RESUME_NOW.trim())), `  ${RESUME_NOW}  `)).toBe(false);
    expect(savedAnswersFromOlderResume(saved("1:a"), "")).toBe(false);
    expect(savedAnswersFromOlderResume(null, RESUME_NOW)).toBe(false);
  });
});
