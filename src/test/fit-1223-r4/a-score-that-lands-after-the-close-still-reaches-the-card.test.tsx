// @vitest-environment jsdom
/**
 * CHECK FIT ROUND 4: A SCORE THAT LANDS AFTER THE CLOSE STILL REACHES THE CARD.
 *
 * Round 3's leftover, confirmed by reading the code: a reader who adds a
 * résumé in the panel and closes it before the score lands lost the answer
 * (the panel dropped it with its run), and the job they checked, pinned
 * first on the board, showed "Check fit" again, because the board's ranking
 * pass scores only the list it fetched, not the pinned job. The panel now
 * hands every answer to the page; only its own display is for the run on
 * show.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) }, from: () => ({}) },
}));

import { FitCheckPanel, type FitCheckPanelProps } from "@/components/jobs/fit/FitCheckPanel";
import type { FitOutcome } from "@/components/jobs/fit/fit-check";

const RESUME = "Jordan Rivera. Registered nurse, telemetry, Epic, BLS, ACLS, IV therapy, patient education. ".repeat(3).trim();
const JOB = { id: "paylocity:comhar:1", title: "Staff Nurse", company: "COMHAR" };
const SCORE: FitOutcome = { kind: "score", pct: 14, matched: ["registered nurse"], missing: ["wound care"] };

afterEach(() => cleanup());

function base(over: Partial<FitCheckPanelProps>): FitCheckPanelProps {
  return {
    job: JOB, onClose: vi.fn(), phone: true, findResume: vi.fn(async () => null), onResumeAdded: vi.fn(),
    onTailor: vi.fn(), signedIn: false, onFullReport: vi.fn(async () => true), ...over,
  };
}

describe("closing before the score lands", () => {
  it("a résumé pasted, the panel closed at once: the late answer still goes to the page", async () => {
    let land!: (o: FitOutcome) => void;
    const score = vi.fn(() => new Promise<FitOutcome>((r) => { land = r; }));
    const onScored = vi.fn();
    const props = base({ score, onScored });
    const { rerender } = render(<FitCheckPanel {...props} />);
    fireEvent.change(await screen.findByPlaceholderText("Paste your résumé here"), { target: { value: RESUME } });
    fireEvent.click(screen.getByRole("button", { name: "Score this job" }));
    await vi.waitFor(() => expect(score).toHaveBeenCalled());
    // The reader closes the panel (the page sets job to null) before the scorer answers.
    rerender(<FitCheckPanel {...props} job={null} />);
    await act(async () => { land(SCORE); });
    expect(onScored).toHaveBeenCalledWith(JOB.id, SCORE, RESUME);
  });

  it("a pasted description scored after the close reaches the page too", async () => {
    let land!: (o: FitOutcome) => void;
    const scorePasted = vi.fn(() => new Promise<FitOutcome>((r) => { land = r; }));
    const onScored = vi.fn();
    const props = base({ findResume: vi.fn(async () => RESUME), noDescription: true, scorePasted, onScored, postingUrl: "https://example.com/job/1" });
    const { rerender } = render(<FitCheckPanel {...props} />);
    const box = await screen.findByPlaceholderText("Paste the job description here");
    fireEvent.change(box, { target: { value: "Registered nurse for a telemetry unit. Epic charting, BLS and ACLS required. ".repeat(3) } });
    fireEvent.click(screen.getByRole("button", { name: "Score it" }));
    await vi.waitFor(() => expect(scorePasted).toHaveBeenCalled());
    rerender(<FitCheckPanel {...props} job={null} />);
    await act(async () => { land(SCORE); });
    expect(onScored).toHaveBeenCalledWith(JOB.id, SCORE, RESUME);
  });
});
