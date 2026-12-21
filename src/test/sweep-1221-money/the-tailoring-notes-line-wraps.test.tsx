/**
 * THE TAILORING NOTES' "TARGETING" LINE STAYS ON THE PAGE (2026-12-21): a long
 * title at a long company name ran off the right edge of the PDF, and so did
 * the footer. Drawn with the real jsPDF; every line is measured.
 */
import { beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const drawn: Array<{ text: string; width: number }> = [];
const printed = vi.fn();
const done = vi.fn();
vi.mock("jspdf", async (orig) => {
  const { jsPDF } = await orig<typeof import("jspdf")>();
  return {
    default: function (o: object) {
      const pdf = new jsPDF(o as never);
      const text = pdf.text.bind(pdf);
      pdf.text = ((s: string | string[], ...rest: unknown[]) => {
        for (const line of ([] as string[]).concat(s)) drawn.push({ text: line, width: pdf.getTextWidth(line) });
        return (text as (...a: unknown[]) => unknown)(s, ...rest);
      }) as never;
      pdf.save = ((n: string) => { done(n); return pdf; }) as never;
      return pdf;
    },
  };
});
vi.mock("@/lib/career-tools-export", () => ({ printHtml: (h: string) => printed(h) }));
import { TailoredResumeModal, type TailoredResumeContent } from "@/components/TailoredResumeModal";

const content = (jobTitle: string) => ({
  suggestedJobTitle: "Senior Principal Regulatory Affairs and Clinical Operations Program Manager", jobTitle,
  jobCompany: "The International Consolidated Healthcare and Life Sciences Holding Company of North America",
  professionalSummary: "Summary.", keySkills: ["Excel"], experienceHighlights: [], keywordsRequired: [], keywordGaps: [], applicationTips: [], coverLetterOpening: "",
}) as unknown as TailoredResumeContent;
const download = (jobTitle: string) => {
  render(<TailoredResumeModal isOpen onClose={() => {}} content={content(jobTitle)} originalName="Sam Lee" />);
  fireEvent.click(screen.getAllByRole("button").find((x) => x.querySelector(".lucide-download"))!);
};
beforeEach(() => { cleanup(); drawn.length = 0; printed.mockReset(); done.mockReset(); });

it("keeps every line inside the 170 mm between the margins, and says the whole target", async () => {
  download("Senior Principal Regulatory Affairs and Clinical Operations Program Manager, North America and Latin America, Full Time");
  await waitFor(() => expect(done).toHaveBeenCalledTimes(1), { timeout: 4000 });
  expect(drawn.filter((d) => d.width > 170.5).map((d) => d.text)).toEqual([]);
  expect(drawn.map((d) => d.text).join(" ")).toContain("Holding Company of North America");
});

it("a posting's title the font cannot draw goes to print, though the notes are in English", async () => {
  download("Księgowy główny");
  await waitFor(() => expect(printed).toHaveBeenCalledTimes(1), { timeout: 4000 });
  expect(done).not.toHaveBeenCalled();
});
