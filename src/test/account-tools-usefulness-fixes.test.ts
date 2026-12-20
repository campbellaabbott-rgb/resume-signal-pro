// @vitest-environment node
/**
 * WHAT THE ACCOUNT TOOLS AUDIT FIXED, HELD (2026-12-19; owner: "A lot of hr
 * tools are bs. Make sure these are actually usable and add value").
 *
 * Each case is a shape the audit saw on real postings for five fictional job
 * seekers (docs/account-tools-usefulness-2026-12-19.md): a pay range mixing
 * interns with staff engineers, "education" as the top thing postings ask
 * for, a counter-offer figure rounded past the posting's own top, interview
 * questions about "lICENSES & CERTIFICATIONS" and "shall be a U.S. citizen",
 * and "1 of 1 replied" printed as what works.
 */
import { describe, expect, it } from "vitest";
import { atLevel, resumeLevel, titleLevel } from "@/lib/title-level";
import { isNoiseTerm } from "@/lib/term-noise";
import { PAY_MIN_STATED, summarizeMarket, topTerms, type MarketRow } from "@/lib/market-sample";
import { counterAsk, summarizeRolePay } from "@/lib/negotiation";
import { buildPrep, datedSpan, splitRequirements, statedYearsOf } from "@/lib/interview-prep";
import { computeInsights } from "@/lib/application-insights";

const row = (i: number, title: string, lo: number | null, hi: number | null = lo): MarketRow => ({
  id: `x:y:${i}`, company: `Co ${i}`, title, workMode: null, salaryMinAnnual: lo, salaryMaxAnnual: hi, salaryCurrency: lo ? "USD" : null,
});

describe("a title's stated level", () => {
  it("reads only the level words a title states, and treats the searched role's own words as the role", () => {
    expect(titleLevel("Software Engineer")).toBeNull();
    expect(titleLevel("Software Engineer (Early Career)")).toBe("entry");
    expect(titleLevel("Software Engineer II")).toBe("mid");
    expect(titleLevel("Senior Software Engineer")).toBe("senior");
    expect(titleLevel("Staff Software Engineer")).toBe("senior");
    expect(titleLevel("Staff Accountant")).toBeNull();
    expect(titleLevel("Engineering Manager")).toBe("manager");
    expect(titleLevel("Shift Lead 1", "shift lead")).toBe("entry");
    expect(titleLevel("Warehouse Shift Lead", "shift lead")).toBeNull();
    expect(titleLevel("Marketing Manager", "marketing manager")).toBeNull();
  });

  it("puts a résumé at a level by its years, and keeps every title that states none", () => {
    expect([resumeLevel(0), resumeLevel(4), resumeLevel(9), resumeLevel(null)]).toEqual(["entry", "mid", "senior", null]);
    const rows = ["Software Engineer", "Senior Software Engineer", "Software Engineer Intern", "Software Engineer II", "Engineering Manager"];
    const r = atLevel(rows, (t) => t, "senior");
    expect(r.kept).toEqual(["Software Engineer", "Senior Software Engineer"]);
    expect(r.byLevel).toEqual({ entry: 1, mid: 1, manager: 1 });
  });
});

describe("Your market", () => {
  it("reads pay only from the résumé's level, says how many it left out, and withholds a thin range", () => {
    const rows = [
      ...Array.from({ length: 6 }, (_, i) => row(i, "Software Engineer", 150_000, 180_000)),
      ...Array.from({ length: 4 }, (_, i) => row(10 + i, "Software Engineer Intern", 50_000, 60_000)),
      row(20, "Principal Engineer", 280_000, 290_000),
    ];
    const s = summarizeMarket({ rows, res: null, retrieval: { by: "resume", role: "software engineer" }, search: { q: "software engineer" }, at: "2026-12-19T00:00:00Z", fit: [], fitUnavailable: null, years: 9 });
    // Seven rows at the senior level or unstated: under PAY_MIN_STATED, so no range — never the $50k–$290k mix.
    expect(PAY_MIN_STATED).toBe(8);
    expect(s.pay).toBeNull();
    expect(s.payStated).toBe(7);
    expect(s.payLevel).toEqual({ level: "senior", leftOut: 4, min: 8 });
    const more = [...rows, row(30, "Senior Software Engineer", 170_000, 200_000), row(31, "Software Engineer", 155_000, 175_000)];
    const t = summarizeMarket({ rows: more, res: null, retrieval: { by: "resume", role: "software engineer" }, search: { q: "software engineer" }, at: "x", fit: [], fitUnavailable: null, years: 9 });
    expect(t.pay).toMatchObject({ stated: 9, low: 150_000, high: 290_000 });
  });

  it("lists only terms a fifth of the postings name, and never the generic ones", () => {
    const matched: Record<string, string[]> = {};
    const missing: Record<string, string[]> = {};
    for (let i = 0; i < 20; i++) {
      matched[`p${i}`] = ["education", "requirements", ...(i < 12 ? ["kubernetes"] : []), ...(i < 2 ? ["rust"] : [])];
      missing[`p${i}`] = i < 6 ? ["terraform", "software"] : [];
    }
    const t = topTerms([{ matched, missing }], 8, 5, "software engineer");
    expect(t.top.map((x) => x.term)).toEqual(["kubernetes", "terraform"]);
    expect(isNoiseTerm("education")).toBe(true);
    expect(isNoiseTerm("gaap")).toBe(false);
    expect(isNoiseTerm("nurse", "registered nurse")).toBe(true);
  });
});

describe("Know your number", () => {
  it("compares a plain title only with plain and mid-level titles", () => {
    const rows = [...Array.from({ length: 4 }, (_, i) => row(i, "Software Engineer", 120_000, 140_000)), row(9, "Senior Software Engineer", 190_000, 220_000), row(10, "Software Engineer Intern", 40_000, 50_000)];
    const p = summarizeRolePay({ role: "Software Engineer", place: null, search: { q: "Software Engineer" }, at: "x", rows, raw: [] });
    expect(p.levelLeftOut).toBe(2);
    expect(p.sampled).toBe(4);
    expect(p.pay).toBeNull();
  });

  it("never rounds the ask past the posting's own stated top (Ford, $147,077–$192,925)", () => {
    const own = { text: "$147,077.00 - $192,925.08/yr", low: 147_077, high: 192_925, currency: "USD", period: "year" };
    const a = counterAsk({ amount: 175_000, currency: "USD", period: "year" }, null, own);
    expect(a).toMatchObject({ ask: 190_000, basis: "posting" });
  });

  it("an offer under the posting's own floor asks for at least that floor (Caterpillar, $112,710–$169,060 against $68,000)", () => {
    const own = { text: "$112,710.00 - $169,060.00", low: 112_710, high: 169_060, currency: "USD", period: null };
    expect(counterAsk({ amount: 68_000, currency: "USD", period: "year" }, null, own)).toMatchObject({ ask: 115_000, basis: "posting" });
  });

  it("suggests no figure with nothing to lean on (an offer over the posting's own range)", () => {
    const own = { text: "$15.00 - $17.00 / Hour", low: 31_200, high: 35_360, currency: "USD", period: "hour" };
    expect(counterAsk({ amount: 21, currency: "USD", period: "hour" }, null, own)).toMatchObject({ ask: null, basis: "none" });
  });
});

describe("Interview prep on real posting shapes", () => {
  const NURSE_POSTING = [
    "REQUIRED SKILLS AND KNOWLEDGE: The RN demonstrates the knowledge, abilities, and skills to provide age and culturally specific patient care and education. The RN effectively communicates with peers, utilizes appropriate channels of communication and maintains absolute confidentiality. The RN maintains competence and demonstrates evidence of continuing professional growth.",
    "LICENSES & CERTIFICATIONS:",
    "The RN holds a current licensure to practice nursing in Ohio. Membership in professional organizations is desirable. BLS certification is required prior to patient contact. ACLS is required within 6 months of hire in step-down and ICU areas.",
  ].join("\n");
  const NURSE = "Registered Nurse, Ohio Board of Nursing, active\nBLS and ACLS, American Heart Association\nRegistered Nurse, Riverside Methodist Hospital, Columbus, OH | 2021 - Present\nProvide direct patient care for 5-6 patients per shift";

  it("never lists a heading as a requirement, and reads a paragraph sentence by sentence", () => {
    const r = splitRequirements(NURSE_POSTING);
    expect([...r.must, ...r.nice].join("\n")).not.toMatch(/LICENSES & CERTIFICATIONS/);
    expect(r.must).toContain("BLS certification is required prior to patient contact.");
    expect(r.nice).toEqual(["Membership in professional organizations is desirable."]);
  });

  it("quotes a credential the résumé names in capitals, and asks about terms, never half a sentence", () => {
    const m = buildPrep(NURSE_POSTING, NURSE, { matched: ["patient care", "acls", "education"], missing: ["confidentiality", "icu"] });
    expect(m.must.find((x) => x.text.startsWith("BLS"))?.evidence).toBe("BLS and ACLS, American Heart Association");
    expect(m.questions.map((q) => q.topic)).toEqual(["confidentiality", "patient care", "icu", "acls", ""]);
    expect(m.questions.some((q) => /education|licenses|the rn/i.test(q.topic))).toBe(false);
  });

  it("treats lead-ins, 'Why join us?' and benefits as headings, not requirements", () => {
    const r = splitRequirements([
      "The following qualifications are mandatory for this position:",
      "Shall be a U.S. citizen holding no citizenship of any other country",
      "The following qualifications are strongly desired and will be viewed favorably:",
      "Technical experience with SAP EWM or TM",
      "Why Join LG Group?",
      "Gain exposure to multiple entities, business lines, and project types",
      "What We Offer",
      "Bonus opportunities",
      "Medical, Dental, and Vision coverage",
    ].join("\n"));
    expect(r.must).toEqual(["Shall be a U.S. citizen holding no citizenship of any other country"]);
    expect(r.nice).toEqual(["Technical experience with SAP EWM or TM"]);
  });

  it("dates the résumé's experience, so a met years requirement is evidenced, not a gap", () => {
    expect(datedSpan("Staff Accountant\nMidwest Supply, Chicago | 2022 - Present\nB.S. Accounting, University of Illinois, 2018 - 2022", 2026)).toBe(4);
    expect(statedYearsOf(["2–3+ years of public accounting experience"])).toBe(2);
    const m = buildPrep("Requirements\n- 2–3+ years of public accounting, audit, or relevant corporate accounting experience", "Staff Accountant\nMidwest Supply Partners, Chicago, IL | 2022 - Present\nOwn month-end close tasks for 4 entities", null);
    expect(m.must[0].evidence).toBe("Midwest Supply Partners, Chicago, IL | 2022 - Present");
    expect(m.questions.map((q) => q.kind)).not.toContain("years");
  });
});

describe("Application insights", () => {
  const app = (status: string, role: string) => ({ status, role, applied_at: "2026-12-01", job_id: "gh:a:1" });
  it("prints no 'what got replies' tally under the floor, and names a group by its most common title", () => {
    expect(computeInsights([app("interviewing", "Painter Lead - 2nd Shift"), app("offer", "Shift Lead 1"), app("applied", "Department Lead Shift 1")]).repliedRoles).toEqual([]);
    const ins = computeInsights([app("interviewing", "Sr. Accountant"), app("applied", "Accountant"), app("offer", "Accountant"), app("applied", "Accountant I"), app("applied", "Clerk")]);
    expect(ins.repliedRoles).toEqual([{ role: "Accountant", applied: 4, replies: 2 }]);
  });
});
