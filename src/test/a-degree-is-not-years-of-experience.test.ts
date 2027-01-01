// @vitest-environment node
/**
 * A DEGREE IS NOT YEARS OF EXPERIENCE, AND FIT-TERMS SAYS WHERE THE READER IS
 * (match bench, 2026-12-19).
 *
 * resumeYears read every date range in the document, so a degree counted: the
 * four-year data analyst read 10, the new graduates 4-5. And fit-terms answered
 * only `terms`, so the site searched every résumé with no place at all.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resumeRoleTerms, resumeYears } from "../../supabase/functions/_shared/fit-score";
import { codeOf } from "./helpers/strip-comments";

const NOW = new Date().getUTCFullYear();

const SWE_NEW_GRAD = `Alex Chen
Seattle, WA 98105 | alex.chen@example.com | github.com/alexchen

Software Engineer (New Grad)

Recent computer science graduate seeking an entry-level software engineer role.

Education
B.S. Computer Science, University of Washington, 2021 - 2025

Experience
Software Engineering Intern, Zillow, Seattle, WA, Summer 2024
- Built a REST API in Python (FastAPI) and PostgreSQL
Teaching Assistant, Data Structures, University of Washington, 2023 - 2024

Skills: Python, Java, TypeScript, React, SQL, Git, AWS`;

const RN_NEW_GRAD = `Maria Lopez
Columbus, OH 43215 | maria.lopez@example.com

Registered Nurse (New Graduate)

Education
Bachelor of Science in Nursing, The Ohio State University, 2021 - 2025

Clinical Experience
Student Nurse Extern, OhioHealth Riverside Methodist Hospital, 2024 - 2025
- Assisted RNs with patient assessment
Patient Care Technician, Mount Carmel East, 2023 - 2024
- Provided patient care, phlebotomy`;

const ANALYST = `Samantha Reed
Charlotte, NC 28202 | samantha.reed@example.com

Data Analyst

Experience
Data Analyst, Bank of America, Charlotte, NC, 2021 - Present
Junior Analyst, Ally Financial, Charlotte, NC, 2020 - 2021

Education
B.S. Statistics, UNC Charlotte, 2016 - 2020`;

const NO_HEADINGS = `Kim Ng
Analyst, Acme 2020-2024
B.S. Economics, State University, 2014 - 2018`;

const WAREHOUSE = `Darnell Brooks
Memphis, TN 38118 | darnell.brooks@example.com

Warehouse Lead

Warehouse lead with 6 years of experience in distribution center operations. Certified forklift operator (sit-down, reach truck, order picker).

Experience
Warehouse Lead, FedEx Supply Chain, Memphis, TN, 2021 - Present
- Lead a shift of 15 associates in picking, packing and loading
Warehouse Associate, Amazon, Memphis, TN, 2019 - 2021`;

describe("years come from employment, not from a degree", () => {
  it("a new-grad engineer is one year (the TA job), not the four of the B.S.", () => {
    expect(resumeYears(SWE_NEW_GRAD)).toBe(1);
  });

  it("a new-grad nurse is one year: the extern line is not employment and the BSN is not experience", () => {
    expect(resumeYears(RN_NEW_GRAD)).toBe(1);
  });

  it("an analyst's span starts at her first job, not her first semester", () => {
    expect(resumeYears(ANALYST)).toBe(NOW - 2020);
  });

  it("without headings, a degree line is skipped", () => {
    expect(resumeYears(NO_HEADINGS)).toBe(4);
  });

  it("the claim still counts when it is larger", () => {
    expect(resumeYears(WAREHOUSE)).toBe(Math.max(6, NOW - 2019));
  });
});

describe("a warehouse lead is searched as a warehouse lead", () => {
  it("the headline title leads, not the forklift certificate in the summary", () => {
    expect(resumeRoleTerms(WAREHOUSE, 4)[0]).toBe("warehouse lead");
  });
});

describe("fit-terms answers the place beside the terms", () => {
  const src = codeOf(readFileSync(resolve(__dirname, "../../supabase/functions/job-fit/index.ts"), "utf8"));

  it("returns terms, place, placeSearch and years from the shared readers", () => {
    expect(src).toMatch(/import \{ placeSearch, readResumePlace \} from "\.\/resume-place\.ts"/);
    const branch = src.slice(src.indexOf('action === "fit-terms"'), src.indexOf('action === "fit-batch"'));
    expect(branch).toMatch(/readResumePlace\(resumeText\)/);
    // Since 2026-12-24.1 the terms come from search-terms.ts (resumeRoleTerms first, then a stated objective or the headline).
    expect(branch).toMatch(/json\(\{ terms: found\.terms, termsSource: found\.source, place, placeSearch: placeSearch\(place\), years: resumeYears\(resumeText\) \}\)/);
  });

  it("names its build", () => {
    // 2026-12-26.1: Check fit round 11 (chips without generic words or job names).
    expect(src).toMatch(/const FN_BUILD = "job-fit\.(?:2026-12-(?:2[6-9]|3[01])|20(?:2[7-9]|[3-9]\d)-\d\d-\d\d)\.\d+"/);
  });
});
