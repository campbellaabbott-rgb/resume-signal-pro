/**
 * THE FULL REPORT USES THE BOARD'S RÉSUMÉ, AND SAYS SO (Check fit round 2).
 *
 * The fit panel's "Full report" hands the scanner the posting and the résumé
 * the board already scored with. The scanner took the text, but step 1 still
 * showed the Upload tab's empty drop zone, as if nothing had arrived, and the
 * page landed on the section's heading rather than the step. Now:
 *  - step 1 says "Using the résumé you gave the job board", with one press to
 *    choose another file; the scan button is live at once;
 *  - Index marks a handed résumé and #upload lands on step 1 itself;
 *  - Clear (or a file picked) puts the ordinary drop zone back.
 * And "Tailor my résumé for this" on the posting page asks the tailoring
 * function alone, with the board's own body.
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn() }, rpc: vi.fn(async () => ({ data: null, error: null })), auth: { getSession: async () => ({ data: { session: null } }) } },
}));

import { ResumeUploader } from "@/components/ResumeUploader";
import { tailorResume } from "@/components/jobs/fit/fit-check";

const RESUME = "Jordan Rivera. Senior data analyst. SQL, Tableau, Python, Snowflake, forecasting, A/B testing. ".repeat(3);
type Props = Parameters<typeof ResumeUploader>[0];
function uploader(over: Partial<Props>) {
  const props = { onFileSelect: vi.fn(), onTextSubmit: vi.fn(), onCheckout: vi.fn(), onFreeScan: vi.fn(), isLoading: false, resumeText: "", ...over } as Props;
  const view = render(<MemoryRouter><ResumeUploader {...props} /></MemoryRouter>);
  return { view, rerender: (next: Partial<Props>) => view.rerender(<MemoryRouter><ResumeUploader {...props} {...next} /></MemoryRouter>) };
}
const scanButton = () => screen.getAllByRole("button").find((b) => b.closest('[data-scan-button="true"]')) as HTMLButtonElement;

describe("step 1 shows the résumé the board handed over", () => {
  it("says it is using the board's résumé, not an empty drop zone, and the scan is ready", () => {
    uploader({ resumeText: RESUME, handedResume: true });
    expect(screen.getByText("Using the résumé you gave the job board.")).toBeTruthy();
    expect(document.querySelector('#resume-upload-panel input[type="file"]'), "no drop zone asking for a file").toBeNull();
    expect(scanButton().disabled).toBe(false);
    expect(document.getElementById("upload-step")?.contains(screen.getByText("Using the résumé you gave the job board."))).toBe(true);
  });

  it("one press brings the drop zone back for another file", () => {
    uploader({ resumeText: RESUME, handedResume: true });
    fireEvent.click(screen.getByRole("button", { name: "Use a different file" }));
    expect(document.querySelector('#resume-upload-panel input[type="file"]')).toBeTruthy();
  });

  it("a résumé the page does not hold (cleared) is never said to be in use", () => {
    const u = uploader({ resumeText: RESUME, handedResume: true });
    u.rerender({ resumeText: "" });
    expect(screen.queryByText("Using the résumé you gave the job board.")).toBeNull();
  });

  it("without a hand-off nothing changes", () => {
    uploader({ resumeText: RESUME });
    expect(screen.queryByText("Using the résumé you gave the job board.")).toBeNull();
  });

  it("Index marks a handed résumé, clears the mark on Clear, and lands #upload on step 1", () => {
    const index = readFileSync(resolve(__dirname, "../../pages/Index.tsx"), "utf8");
    expect(index).toMatch(/if \(h\.resumeText\) \{ setResumeText\(h\.resumeText\); setHandedResume\(true\); handedResumeRef\.current = true; \}/);
    expect(index).toContain("(handedResumeRef.current && document.getElementById('upload-step')) || document.getElementById('upload')");
    expect(index).toMatch(/const handleClearResume = useCallback\(\(\) => \{\s*setHandedResume\(false\);/);
    expect(index).toContain("handedResume={handedResume}");
  });
});

describe("Tailor on the posting page: the tailored résumé alone", () => {
  it("asks generate-tailored-resume once, with the board's body, and nothing else", async () => {
    const invoke = vi.fn(async () => ({ data: { success: true, summary: "x" }, error: null }));
    const r = await tailorResume({ resumeText: RESUME, title: "Analyst", company: "Acme", description: null, language: "en", invoke });
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith("generate-tailored-resume", { body: { resumeText: RESUME, jobTitle: "Analyst", jobCompany: "Acme", jobDescription: "Analyst at Acme.", language: "en", boardPass: undefined } });
    expect(r).toEqual({ content: { success: true, summary: "x" } });
    const refused = { message: "non-2xx", context: new Response("{}", { status: 429 }) };
    expect(await tailorResume({ resumeText: RESUME, title: "A", company: "B", description: "d", language: "en", invoke: vi.fn(async () => ({ data: null, error: refused })) })).toEqual({ error: refused });
  });

  it("the posting page tailors in place, signed out keeps the press across the sign-in, and never sends it to the board's Prepare", () => {
    const page = readFileSync(resolve(__dirname, "../../pages/JobPosting.tsx"), "utf8");
    expect(page).not.toContain("stashTailorOnBoard");
    expect(page).toMatch(/stashTailorHere\(id\);\s*navigate\(`\/auth\?next=\$\{encodeURIComponent\(path\)\}`\);/);
    expect(page).toContain("const r = await tailorResume({");
    expect(page).toContain('toast(await writingToolToast("tailor", r.error');
    expect(page).toMatch(/if \(backForTailor && id && takeTailorHere\(id\)\) tailorHereRef\.current\?\.\(\);/);
  });
});
