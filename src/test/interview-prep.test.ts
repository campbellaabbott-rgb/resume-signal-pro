// @vitest-environment node
/**
 * INTERVIEW PREP FROM THE POSTING ITSELF (account tools, 2026-12-19).
 *
 * The must-haves and nice-to-haves are the posting's own lines under its own
 * headings (or, with none, the lines whose wording says required/preferred);
 * each is evidenced by a résumé line quoted as written, or by nothing — never
 * a near miss, and never when every recognised term it names is absent from
 * the résumé; five questions come from the requirements, "why us" last.
 */
import { describe, expect, it } from "vitest";
import {
  buildPrep, contentWords, evidenceFor, likelyQuestions, namesTerm, resumeLines, splitRequirements, statedYearsOf,
  QUESTION_COUNT, type PrepItem,
} from "@/lib/interview-prep";

const POSTING = `About the role
We are a logistics company growing fast across Texas.

Responsibilities
- Build weekly dashboards for operations leaders
- Partner with finance on forecasting

Requirements:
- 5+ years of experience writing SQL against large warehouses
- Experience building dashboards in Tableau or Power BI
- Strong written communication with non-technical stakeholders
- Python for data cleaning is a plus

Nice to have
• Experience with dbt
• Familiarity with supply chain metrics

Benefits
- Health insurance
- 401(k) match`;

const RESUME = `Jane Doe
Austin, TX
Experience
Senior Data Analyst, Acme Freight (2019–2025)
- Wrote SQL against a 4 TB Snowflake warehouse to report weekly freight margins
- Built Power BI dashboards used by 40 operations managers
- Presented findings to non-technical stakeholders every month
Skills: SQL, Power BI, Excel`;

describe("the posting's own requirements", () => {
  it("reads the lines under its requirement and preferred headings, and nothing under the others", () => {
    const r = splitRequirements(POSTING);
    expect(r.source).toBe("headings");
    expect(r.must).toEqual([
      "5+ years of experience writing SQL against large warehouses",
      "Experience building dashboards in Tableau or Power BI",
      "Strong written communication with non-technical stakeholders",
    ]);
    // "a plus" under Requirements is a nice-to-have; inline "•" bullets split.
    expect(r.nice).toEqual(["Python for data cleaning is a plus", "Experience with dbt", "Familiarity with supply chain metrics"]);
    expect([...r.must, ...r.nice].join(" ")).not.toMatch(/Health insurance|dashboards for operations leaders/);
  });

  it("takes an item written on the heading's own line", () => {
    const r = splitRequirements("Minimum qualifications: Bachelor's degree in nursing and an active RN licence\nPreferred: ICU experience of two years");
    expect(r.must).toEqual(["Bachelor's degree in nursing and an active RN licence"]);
    expect(r.nice).toEqual(["ICU experience of two years"]);
  });

  it("with no headings, reads the lines whose own wording says required or preferred", () => {
    const r = splitRequirements("We need someone great. A valid CDL licence is required for this role. Forklift certification preferred. You will drive routes across the county every day.");
    expect(r.source).toBe("phrases");
    expect(r.must).toEqual(["A valid CDL licence is required for this role."]);
    expect(r.nice).toEqual(["Forklift certification preferred."]);
  });

  it("says when it found nothing", () => {
    expect(splitRequirements("Come work with us! We are fun.").source).toBe("none");
    expect(splitRequirements("").must).toEqual([]);
  });
});

describe("evidence from the résumé", () => {
  const lines = resumeLines(RESUME);

  it("quotes the résumé line as written, by recognised terms first", () => {
    expect(evidenceFor("Experience building dashboards in Tableau or Power BI", lines, ["power bi"])).toBe("Built Power BI dashboards used by 40 operations managers");
  });

  it("finds a line by the requirement's own words when no terms are known", () => {
    expect(evidenceFor("Strong written communication with non-technical stakeholders", lines, [])).toBe("Presented findings to non-technical stakeholders every month");
  });

  it("gives no quote when nothing clears the bar", () => {
    expect(evidenceFor("Experience with dbt", lines, [])).toBeNull();
  });

  it("drops headings and fragments from the quotable lines", () => {
    expect(lines).not.toContain("Experience");
    expect(lines).not.toContain("Austin, TX");
  });

  it("matches a term the way the fit scorer does", () => {
    expect(namesTerm("Skills: SQL, Excel", "sql")).toBe(true);
    expect(namesTerm("NoSQL stores", "sql")).toBe(false);
    expect(contentWords("Built the dashboards")).toEqual(["built", "dashboard"]);
  });
});

describe("the whole prep", () => {
  const fit = { matched: ["sql", "power bi"], missing: ["tableau", "python", "dbt"] };

  it("evidences what the résumé shows and marks what it does not", () => {
    const m = buildPrep(POSTING, RESUME, fit);
    const sql = m.must[0];
    expect(sql.terms).toEqual(["sql"]);
    expect(sql.evidence).toMatch(/^Wrote SQL against a 4 TB Snowflake warehouse/);
    expect(m.must[1].missingTerms).toEqual(["tableau"]);
    expect(m.must[1].evidence).toBe("Built Power BI dashboards used by 40 operations managers");
    const dbt = m.nice.find((n) => n.text === "Experience with dbt")!;
    expect(dbt.evidence).toBeNull();
    expect(dbt.missingTerms).toEqual(["dbt"]);
    expect(m.statedYears).toBe(5);
  });

  it("never quotes a line for a requirement whose every recognised term the résumé lacks", () => {
    const m = buildPrep("Requirements\n- Python scripting for cleaning freight data every week", RESUME, { matched: [], missing: ["python"] });
    expect(m.must[0].evidence).toBeNull();
  });

  it("works without the scorer's answer", () => {
    const m = buildPrep(POSTING, RESUME, null);
    expect(m.must).toHaveLength(3);
    expect(m.must[2].evidence).toBe("Presented findings to non-technical stakeholders every month");
  });

  it("asks about the skills the posting names: the gap first, an evidenced one next, why-us last", () => {
    const m = buildPrep(POSTING, RESUME, fit);
    expect(m.questions[0]).toEqual({ kind: "gap", topic: "tableau" });
    expect(m.questions[1]).toEqual({ kind: "evidence", topic: "sql" });
    expect(m.questions[m.questions.length - 1]).toEqual({ kind: "why", topic: "" });
    expect(m.questions.length).toBeLessThanOrEqual(QUESTION_COUNT);
    const topics = m.questions.map((q) => q.topic).filter(Boolean);
    expect(new Set(topics).size).toBe(topics.length);
    // 2019–2025 is six years against a stated five: no years question.
    expect(m.resumeYears).toBe(6);
    expect(m.questions.map((q) => q.kind)).not.toContain("years");
  });

  it("asks about the stated years when the résumé's dates fall short of them or date nothing", () => {
    const undated = buildPrep(POSTING, RESUME.replace("(2019–2025)", ""), fit);
    expect(undated.questions.find((q) => q.kind === "years")?.years).toBe(5);
    const short = buildPrep(POSTING, RESUME.replace("(2019–2025)", "(2023–2025)"), fit);
    expect(short.questions.find((q) => q.kind === "years")?.years).toBe(5);
  });

  it("still asks why-us with no requirements at all", () => {
    expect(likelyQuestions([], [], null)).toEqual([{ kind: "why", topic: "" }]);
  });

  it("gives no question for a requirement that names no recognised term (never half a sentence)", () => {
    const item: PrepItem = { kind: "must", text: "Comfortable lifting fifty pounds repeatedly during long warehouse shifts in summer heat", terms: [], evidence: null, missingTerms: [] };
    expect(likelyQuestions([item], [], null)).toEqual([{ kind: "why", topic: "" }]);
  });

  it("reads the largest stated years", () => {
    expect(statedYearsOf(["3+ years of Java", "at least 7 years in finance", "a 401 plan"])).toBe(7);
    expect(statedYearsOf(["no number here"])).toBeNull();
    // A range states its lower end; a deadline or a "more than N years ... may" is not a requirement.
    expect(statedYearsOf(["3–5 years of experience in marketing coordination"])).toBe(3);
    expect(statedYearsOf(["all nurses must receive their BSN within 5 years of the date of hire"])).toBeNull();
    expect(statedYearsOf(["RNs with more than 20 years of experience as an RN may pursue it voluntarily"])).toBeNull();
    expect(statedYearsOf(["four (4) years of relevant software engineering experience"])).toBe(4);
  });
});
