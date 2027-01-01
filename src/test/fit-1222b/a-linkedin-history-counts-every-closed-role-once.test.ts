// @vitest-environment node
/**
 * A LINKEDIN HISTORY COUNTS EVERY CLOSED ROLE, AND EACH MONTH ONCE (Check fit
 * round 2, 2026-12-22).
 *
 * resumeYears read "2021 - Present" and "2015-2020", but its range wanted a
 * year straight after the dash, so "June 2017 - December 2020" (LinkedIn's
 * Save to PDF), "06/2017 – 12/2020" and "Sept. 2010 - Mar 2012" counted
 * nothing: a LinkedIn export's closed roles added no years, and only the
 * current one was read. The years decide whether a posting asking for more
 * is demoted (reachFactor), so a reader whose history went unread was sunk
 * under jobs they could have had.
 *
 * Now a start and an end may each be a month name, a month number or a bare
 * year; roles that overlap are counted once, and a gap of up to a year
 * between roles is bridged (between-jobs months are still a career, and the
 * file's rule is to read years high rather than low); a longer break is not
 * counted. The headings rule (education is not employment) is unchanged.
 */
import { describe, expect, it } from "vitest";
import { resumeYears } from "../../../supabase/functions/_shared/fit-score";

const now = new Date();
const NOW_M = now.getUTCFullYear() * 12 + now.getUTCMonth();
const yearsSince = (y: number, m0 = 0) => Math.floor((NOW_M - (y * 12 + m0)) / 12);

/** The text parse-pdf reads from LinkedIn's Save to PDF (the round 1 fixture's layout, as text). */
const LINKEDIN = `Contact
jordan.rivera@example.com
Top Skills
SQL
Tableau
Jordan Rivera
Senior Data Analyst at Acme Health
Summary
Data analyst with eight years turning messy healthcare data into decisions.
Experience
Acme Health
Senior Data Analyst
January 2021 - Present (4 years)
Globex Insurance
Data Analyst
June 2017 - December 2020 (3 years 7 months)
Page 1 of 2
Initech
Junior Analyst
July 2016 - May 2017 (11 months)
Education
The Ohio State University
Bachelor of Science - BS, Statistics · (2012 - 2016)`;

describe("every closed range is read", () => {
  it("LinkedIn's month-name ranges: all three roles, from July 2016, not the current role alone", () => {
    expect(resumeYears(LINKEDIN)).toBe(yearsSince(2016, 6));
    expect(resumeYears(LINKEDIN)!).toBeGreaterThanOrEqual(10);
  });

  it("month numbers, abbreviations with a period, an en dash, \"to\" and a bare year", () => {
    expect(resumeYears("Experience\nAnalyst, Acme 06/2017 – 12/2020\nLead, Beta 01/2021 – 03/2023")).toBe(5);
    expect(resumeYears("Experience\nAnalyst Sept. 2010 - Mar 2012")).toBe(1);
    expect(resumeYears("Experience\nAnalyst 2017–2020")).toBe(3);
    expect(resumeYears("Experience\nAnalyst, Jun 2019 to Jun 2023")).toBe(4);
    expect(resumeYears("Experience\nAnalyst, May 2020 - Present")).toBe(yearsSince(2020, 4));
  });
});

describe("each month once", () => {
  it("two overlapping roles are one span, not the sum of both", () => {
    // 2017-2020 and 2018-2022 overlap: 2017 to 2022 is five years, not 3 + 4.
    expect(resumeYears("Experience\nAnalyst, Acme 2017 - 2020\nConsultant, Beta 2018 - 2022")).toBe(5);
  });

  it("a gap of up to a year is bridged; a longer break is not counted", () => {
    expect(resumeYears("Experience\nAnalyst, Acme Jan 2015 - Jan 2018\nLead, Beta Jun 2018 - Jan 2021")).toBe(6);
    // Sep 2010 - Mar 2012 (1y6m), then nothing until Jan 2020 - Jan 2024 (4y).
    expect(resumeYears("Experience\nClerk Sept. 2010 - Mar 2012\nManager Jan 2020 - Jan 2024")).toBe(5);
  });

  it("what the file already read still reads the same", () => {
    expect(resumeYears("Engineer, Acme 2015-2020. Engineer, Beta 2020-2026.")).toBe(11);
    expect(resumeYears("No dates here at all, just prose about the work.")).toBeNull();
    expect(resumeYears("Experience\nAnalyst, Acme 2021 - Present")).toBe(yearsSince(2021));
  });

  it("an end in the future is not experience, and an end before its start is not a range", () => {
    expect(resumeYears(`Experience\nAnalyst 2018 - ${now.getUTCFullYear() + 3}`)).toBeNull();
    expect(resumeYears("Experience\nAnalyst 2020 - 2018")).toBeNull();
  });
});
