// @vitest-environment jsdom
/**
 * CHECK FIT ROUND 10: A SCANNED PDF OPENS THE PASTE BOX.
 *
 * Walked 2026-12-24: a scanned (image-only) PDF is refused with "It looks like
 * a scanned image ... or paste your resume text", but the box to paste into
 * sat closed under "Or paste your résumé text": the reader had to find and
 * open it. Any file that cannot be read now opens the box and puts the cursor
 * in it, so the next step is one paste.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) }, from: () => { const q: Record<string, unknown> = {}; q.select = () => q; q.eq = () => q; q.maybeSingle = async () => ({ data: null }); return q; } },
}));
vi.mock("@/lib/resilient-edge-function", () => ({
  resilientCallers: {
    parsePdf: vi.fn(async () => ({ data: null, error: { title: "x", description: "y" }, errorBody: { success: false, code: "scanned_or_empty" } })),
    parseDocx: vi.fn(async () => ({ data: null, error: { title: "x", description: "y" }, errorBody: { success: false, code: "scanned_or_empty" } })),
  },
}));

import { FitCheckPanel } from "@/components/jobs/fit/FitCheckPanel";

beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
afterEach(cleanup);

it("the refused file's message comes with the paste box open and focused", async () => {
  const { container } = render(
    <FitCheckPanel job={{ id: "j1", title: "Nurse", company: "SouthernMED" }} onClose={vi.fn()} phone
      findResume={vi.fn(async () => null)} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={vi.fn(async () => true)} />,
  );
  await screen.findByText("Add your résumé once");
  const details = () => document.querySelector<HTMLDetailsElement>("[data-fit-paste-resume]")!;
  expect(details().open, "closed before anything went wrong").toBe(false);
  const input = screen.getByTestId("fit-file-input");
  fireEvent.change(input, { target: { files: [new File(["%PDF-1.4 scanned"], "resume.pdf", { type: "application/pdf" })] } });
  await screen.findByRole("alert");
  await waitFor(() => expect(details().open).toBe(true));
  await waitFor(() => expect(document.activeElement).toBe(document.querySelector("[data-fit-resume-box]")));
  expect(container).toBeTruthy();
});
