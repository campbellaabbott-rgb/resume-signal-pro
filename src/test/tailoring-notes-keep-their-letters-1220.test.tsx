/**
 * A tailored résumé in Polish or Hindi downloaded as a PDF of garbage: jsPDF's
 * built-in font holds Windows-1252 only, and this one export never checked
 * (2026-12-20).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const saved = vi.fn();
const printed = vi.fn();
vi.mock("jspdf", () => ({
  default: class {
    internal = { pageSize: { getWidth: () => 210 } };
    setFontSize() {} setFont() {} setTextColor() {} setDrawColor() {} setLineWidth() {} line() {} text() {} addPage() {}
    splitTextToSize(s: string) { return [s]; }
    save(n: string) { saved(n); }
  },
}));
vi.mock("@/lib/career-tools-export", () => ({ printHtml: (h: string) => printed(h) }));

import { TailoredResumeModal, type TailoredResumeContent } from "@/components/TailoredResumeModal";

const content = (summary: string) => ({
  suggestedJobTitle: "Accountant", jobTitle: "Accountant", jobCompany: "Acme",
  professionalSummary: summary, keySkills: ["Excel"],
  experienceHighlights: [{ original: "a", tailored: "Closed <month> end", reason: "" }],
  keywordsRequired: [], keywordGaps: [], applicationTips: [], coverLetterOpening: "",
}) as unknown as TailoredResumeContent;
const download = async (summary: string) => {
  render(<TailoredResumeModal isOpen onClose={() => {}} content={content(summary)} isLoading={false} originalName="Łukasz Żak" />);
  const b = screen.getAllByRole("button").find((x) => x.querySelector(".lucide-download"));
  expect(b, "the download button").toBeTruthy();
  fireEvent.click(b!);
};
beforeEach(() => { saved.mockReset(); printed.mockReset(); });

describe("the tailoring notes file", () => {
  it("opens in the print dialog, letters intact and escaped, when the font cannot draw them", async () => {
    await download("Księgowy z doświadczeniem");
    await waitFor(() => expect(printed).toHaveBeenCalledTimes(1));
    expect(saved).not.toHaveBeenCalled();
    const html = printed.mock.calls[0][0] as string;
    expect(html).toContain("Łukasz Żak");
    expect(html).toContain("Księgowy z doświadczeniem");
    expect(html).toContain("Closed &#60;month&#62; end");
  });
});

describe("a résumé the font can draw", () => {
  it("still downloads the PDF", async () => {
    render(<TailoredResumeModal isOpen onClose={() => {}} content={content("Résumé of a café accountant")} isLoading={false} originalName="Zoë" />);
    fireEvent.click(screen.getAllByRole("button").find((x) => x.querySelector(".lucide-download"))!);
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
    expect(printed).not.toHaveBeenCalled();
  });
});
