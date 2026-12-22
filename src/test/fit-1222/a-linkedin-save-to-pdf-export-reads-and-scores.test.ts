// @vitest-environment node
/**
 * A LINKEDIN "SAVE TO PDF" EXPORT READS, AND SCORES (Check fit, 2026-12-22).
 *
 * The fit panel tells a reader with no résumé file at hand: "On LinkedIn open
 * your profile → More → Save to PDF, then drop that PDF here." That promise
 * is only as good as parse-pdf's reading of LinkedIn's layout, which is not a
 * résumé template: a grey sidebar on the left (Contact, Top Skills,
 * Languages, Certifications) drawn BEFORE the main column (the name, the
 * headline, the place, Summary, Experience with "January 2021 - Present
 * (4 years)" dates, Education), and "Page 1 of 2" footers.
 *
 * The fixture is built here in that layout (jsPDF, the same producer the
 * other PDF tests use) and read with the pdfjs-serverless release parse-pdf
 * imports and parse-pdf's own page reader. Then the text goes where the board
 * sends it: job-fit's résumé scan and board scorer, against a data-analyst
 * posting, and the role and years readers fit-terms answers with.
 */
import { describe, expect, it, vi } from "vitest";
import { jsPDF } from "jspdf";
import { pdfText } from "../helpers/pdf-pages";
import { scoreBoardPosting } from "../../../supabase/functions/_shared/board-fit";
import { resumeRoleTerms, resumeYears, scanResume } from "../../../supabase/functions/_shared/fit-score";

vi.setConfig({ testTimeout: 60_000 });

/** A two-page LinkedIn profile export: sidebar first, then the main column, as LinkedIn draws it. */
function linkedInExport(): Uint8Array {
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const SIDE_X = 30, MAIN_X = 210;
  const side = (lines: Array<[string, number, boolean?]>, y0: number) => {
    let y = y0;
    for (const [text, size, bold] of lines) {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(size);
      doc.text(text, SIDE_X, y);
      y += size + 6;
    }
  };
  const main = (lines: Array<[string, number, boolean?]>, y0: number) => {
    let y = y0;
    for (const [text, size, bold] of lines) {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(size);
      doc.text(text, MAIN_X, y);
      y += size + 7;
    }
  };
  // Page 1: the sidebar, then the main column.
  side([
    ["Contact", 13, true],
    ["jordan.rivera@example.com", 9],
    ["www.linkedin.com/in/jordanrivera", 9],
    ["(LinkedIn)", 9],
    ["Top Skills", 13, true],
    ["SQL", 9],
    ["Tableau", 9],
    ["Python", 9],
    ["Languages", 13, true],
    ["Spanish (Professional Working)", 9],
    ["Certifications", 13, true],
    ["Google Data Analytics Certificate", 9],
    ["Tableau Desktop Specialist", 9],
  ], 60);
  main([
    ["Jordan Rivera", 24, true],
    ["Senior Data Analyst at Acme Health", 11],
    ["Columbus, Ohio, United States", 9],
    ["Summary", 14, true],
    ["Data analyst with eight years turning messy healthcare data into decisions.", 9],
    ["I build dashboards in Tableau and Power BI, write SQL and Python every day,", 9],
    ["and partner with finance and operations on forecasting and A/B testing.", 9],
    ["Experience", 14, true],
    ["Acme Health", 11, true],
    ["Senior Data Analyst", 10],
    ["January 2021 - Present (4 years)", 9],
    ["Columbus, Ohio", 9],
    ["Own the claims data model in Snowflake and the SQL behind 40 dashboards.", 9],
    ["Built a Python forecasting pipeline that cut staffing overtime by 12%.", 9],
    ["Globex Insurance", 11, true],
    ["Data Analyst", 10],
    ["June 2017 - December 2020 (3 years 7 months)", 9],
  ], 60);
  doc.setFontSize(8);
  doc.text("Page 1 of 2", 290, 760);
  // Page 2: the main column continues.
  doc.addPage();
  main([
    ["Columbus, Ohio", 9],
    ["Reporting in Excel and Tableau for underwriting; automated ETL jobs in Python.", 9],
    ["Initech", 11, true],
    ["Junior Analyst", 10],
    ["July 2016 - May 2017 (11 months)", 9],
    ["Education", 14, true],
    ["The Ohio State University", 11, true],
    ["Bachelor of Science - BS, Statistics · (2012 - 2016)", 9],
  ], 60);
  doc.setFontSize(8);
  doc.text("Page 2 of 2", 290, 760);
  return new Uint8Array(doc.output("arraybuffer"));
}

const POSTING = [
  "Senior Data Analyst, Population Health.",
  "You will write SQL against our Snowflake warehouse, build Tableau dashboards for clinical and finance leaders,",
  "and develop forecasting models in Python. Experience with A/B testing, Excel and stakeholder communication is required.",
  "Nice to have: dbt, Looker, R. 5+ years of experience in analytics.",
].join(" ");

describe("a LinkedIn Save to PDF export", () => {
  it("reads as text the board accepts, each section heading on its own line, the experience in order", async () => {
    const text = await pdfText(linkedInExport());
    expect(text.trim().length, "the board needs 100 characters").toBeGreaterThanOrEqual(100);
    const lines = text.split("\n").map((l) => l.trim());
    for (const heading of ["Contact", "Top Skills", "Summary", "Experience", "Education"]) {
      expect(lines, `${heading} is its own line`).toContain(heading);
    }
    const at = (s: string) => text.indexOf(s);
    expect(at("Acme Health")).toBeGreaterThan(-1);
    expect(at("January 2021 - Present (4 years)")).toBeGreaterThan(at("Senior Data Analyst\n") === -1 ? at("Senior Data Analyst") : at("Senior Data Analyst\n"));
    expect(at("Globex Insurance")).toBeGreaterThan(at("Acme Health"));
    expect(at("Education")).toBeGreaterThan(at("Globex Insurance"));
    expect(text).toContain("jordan.rivera@example.com");
  });

  it("scores against a matching posting with the board's own scorer, the skills matched named", async () => {
    const text = await pdfText(linkedInExport());
    const scan = scanResume(text);
    expect(scan.terms.length, "the scorer recognised the résumé's skills").toBeGreaterThan(3);
    const fit = scoreBoardPosting(POSTING, scan, null);
    expect(fit.pct, "a same-field LinkedIn profile is at least a possible match").toBeGreaterThanOrEqual(10);
    const matched = fit.matched.map((m) => m.toLowerCase());
    expect(matched).toEqual(expect.arrayContaining(["sql", "tableau", "python"]));
  });

  it("gives fit-terms its role and its years", async () => {
    const text = await pdfText(linkedInExport());
    expect(resumeRoleTerms(text, 4).map((r) => r.toLowerCase()).join(" | ")).toMatch(/data analyst/);
    // OPEN FOR ROUND 2: resumeYears reads "2021 - Present" but not "June 2017 -
    // December 2020" (its range wants a year straight after the dash), so a
    // LinkedIn export's closed roles add no years; only the current role is
    // counted. The years only demote a posting asking for 3+ more years than
    // the résumé shows, so the score here is unaffected. A fix is a
    // _shared/fit-score.ts change (an edge-function deploy), out of this round.
    expect(resumeYears(text) ?? 0, "the current role's LinkedIn dates are read as years").toBeGreaterThanOrEqual(5);
  });
});
