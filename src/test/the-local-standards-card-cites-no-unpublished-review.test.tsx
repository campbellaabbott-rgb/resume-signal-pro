/**
 * THE LOCAL STANDARDS CARD CITES NO UNPUBLISHED REVIEW (reconcile ORPH-06, the
 * card's half; lane scan-report).
 *
 * The free report's "Local standards" card closed its first line with an
 * attribution to a 52-country review of July 2026 that is not published
 * anywhere a reader could check it (hp-switch-over recorded that it is not in
 * the repository either). A job seeker deciding whether to add a photo or a
 * date of birth was pointed at a source that does not exist for them. The
 * card now gives the document's name, paper size and length, and cites
 * nothing.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { CountryStandardsCard, type CountryStandardsData } from "@/components/ReportInsightCards";

afterEach(() => cleanup());

const GERMANY: CountryStandardsData = {
  iso: "DE",
  country: "Germany",
  confidence: "high",
  docTerm: "Lebenslauf",
  paper: "A4",
  lengthNote: "1–2 pages",
  photoNorm: "common",
  photoAdvice: "A photo is common but optional.",
  personalDataNote: "Date of birth and nationality are optional.",
  conventions: ["Reverse-chronological order"],
  advisories: [{ severity: "info", check: "photo", message: "A photo is optional in Germany." }],
};

describe("the local standards card", () => {
  it("names no review a reader cannot open", () => {
    const { container } = render(<CountryStandardsCard data={GERMANY} />);
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/review/i);
    expect(text).not.toMatch(/52[- ]country/i);
    expect(text).not.toMatch(/July 2026/);
  });

  it("control: it still gives the document's name, paper and length", () => {
    const { container } = render(<CountryStandardsCard data={GERMANY} />);
    expect(container.textContent).toContain("Lebenslauf · A4 · 1–2 pages.");
  });
});
