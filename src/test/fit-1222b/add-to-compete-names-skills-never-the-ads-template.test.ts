// @vitest-environment node
/**
 * "ADD TO COMPETE" NAMES SKILLS, NEVER THE AD'S OWN TEMPLATE (Check fit round 2).
 *
 * A phone screenshot of the fit panel for Concentrix's "Nurse I" said
 * "Add to compete: job description, requirements, retail, title". The
 * dictionary the scorer reads carries those words for real reasons ("job
 * description" and "benefits" are HR terms, "requirements" a product term,
 * "title" a real-estate one), so a posting's own headings, its hiring
 * process, its pay and benefits, and its location line came back as skills
 * the reader should add.
 *
 * CORPUS FIRST. 75 live board postings (25 searches, 15 hiring systems), read
 * read-only from the board's detail action on 2026-12-22, are in
 * fixtures/board-postings-2026-12-22.json with what main's scorer named for
 * each. Every term main named (534 distinct) was reviewed: 47 name the ad,
 * not a skill (REVIEWED below; why each is there is in
 * docs/job-board-deploy-notes.md, "fit-score chips"). The fix is
 * skillsToName in _shared/fit-score.ts, which every chip goes through (the
 * board's fit-batch in job-fit and job-board, the tracker's application-fit):
 * it leaves those out, and anything stated only on a "Location:" or "Job
 * title:" line, and leads with multi-word terms, most-stated first. The SCORE
 * and computeFit's own lists are unchanged (the AI-drafting terms and the
 * score read them): the tiers were calibrated on those counts, and board-fit.ts
 * records what stripping the scored text cost.
 *
 * Measured: template chips 430 -> 0; postings whose four shown chips held a
 * template word 37 of 75 -> 0; skill chips 1,304 -> 1,303 kept (the one
 * dropped is "anchorage", a city on a Location: line).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { scoreBoardPosting } from "../../../supabase/functions/_shared/board-fit";
import { computeFit, skillsToName } from "../../../supabase/functions/_shared/fit-score";

type Posting = { id: string; q: string; title: string; description: string; before: { pct: number | null; totalRecognized: number; chips: string[] } };
const CORPUS = JSON.parse(readFileSync(resolve(__dirname, "fixtures/board-postings-2026-12-22.json"), "utf8")) as { postings: Posting[] };

/** The review: every term main named on the corpus that names the ad, its process or its terms, not a skill. */
const REVIEWED = new Set([
  // the ad's own headings
  "job description", "requirements", "title", "benefits", "education", "high school", "completion",
  // the hiring process
  "application", "candidates", "hiring", "interviews", "background check",
  // the terms of employment
  "compensation", "total rewards", "health insurance", "life insurance", "coverage", "commission", "holiday",
  "sabbatical", "seasonal", "tenure", "grade", "locations",
  // equal-opportunity, policy and legal boilerplate
  "veteran", "eeo", "ada", "diversity", "inclusion", "equity", "policy", "policies", "federal", "state", "law", "agency",
  "department of", "fine motor", "culture", "employees", "employee",
  // fragments of ordinary sentences ("don't", "safe and", "no matter", "nice to have", "the rest")
  "develop", "safe", "matter", "nice", "rest", "don",
]);
/** A résumé that matches nothing, so every term the posting states is a chip. */
const NOTHING = "x ".repeat(80) + " zzzz qqqq";

describe(`the ${CORPUS.postings.length} postings of the corpus`, () => {
  it("is the corpus the rule was built on: 30+ postings, many searches", () => {
    expect(CORPUS.postings.length).toBeGreaterThanOrEqual(30);
    expect(new Set(CORPUS.postings.map((p) => p.q)).size).toBeGreaterThanOrEqual(20);
  });

  it("main named the ad's template as skills: 430 chips, in the four shown for 37 postings", () => {
    let chips = 0, shown = 0;
    for (const p of CORPUS.postings) {
      chips += p.before.chips.filter((t) => REVIEWED.has(t)).length;
      if (p.before.chips.slice(0, 4).some((t) => REVIEWED.has(t))) shown++;
    }
    expect(chips).toBe(430);
    expect(shown).toBe(37);
  });

  it("no heading or boilerplate word is named now, and every skill main named still is", () => {
    const lost: string[] = [];
    for (const p of CORPUS.postings) {
      const f = scoreBoardPosting(p.description, NOTHING, null);
      const named = skillsToName(p.description, [...f.missing, ...f.matched]);
      expect(named.filter((t) => REVIEWED.has(t)), p.id).toEqual([]);
      for (const t of p.before.chips) if (!REVIEWED.has(t) && !named.includes(t)) lost.push(`${p.id}: ${t}`);
      expect(named.length, `${p.id} still names something`).toBeGreaterThan(0);
    }
    // A city, stated on the posting's "Location:" line, is not a skill either.
    expect(lost).toEqual(["greenhouse:marksman:4556143009: anchorage"]);
  });

  it("the score is the same to the digit: only the named chips changed", () => {
    for (const p of CORPUS.postings) {
      const f = scoreBoardPosting(p.description, NOTHING, null);
      expect({ pct: f.pct, totalRecognized: f.totalRecognized }, p.id).toEqual({ pct: p.before.pct, totalRecognized: p.before.totalRecognized });
    }
  });
});

describe("the screenshot's posting, in its shape", () => {
  const POSTING = [
    "Job Title: Nurse I",
    "Location: PHL Quezon City - 2nd Floor Retail Area UP Ayala TechnoHub",
    "Job Description",
    "Provide patient care and wound care to employees on site; keep medical records and documentation; triage walk-ins.",
    "Requirements",
    "Registered nurse license, BLS certified, at least 1 year of clinical experience. Competitive compensation and benefits.",
  ].join("\n");

  it("names nursing skills, never the headings, the pay or the floor the clinic is on", () => {
    const f = computeFit(POSTING, NOTHING, 40, null);
    // What main named: the screenshot's words.
    expect(f.missing).toEqual(expect.arrayContaining(["job description", "requirements", "retail", "title"]));
    const named = skillsToName(POSTING, f.missing);
    for (const junk of ["job description", "requirements", "retail", "title", "compensation", "benefits", "employees"]) expect(named, junk).not.toContain(junk);
    expect(named).toEqual(expect.arrayContaining(["patient care", "wound care", "registered nurse"]));
  });

  it("leads with the specific: multi-word terms first, then the most stated", () => {
    const named = skillsToName(POSTING, computeFit(POSTING, NOTHING, 40, null).missing);
    const firstSingle = named.findIndex((t) => !t.includes(" "));
    expect(named.slice(firstSingle).every((t) => !t.includes(" ")), named.join(", ")).toBe(true);
  });

  it("a word the posting states as a skill outside a template line is still named", () => {
    const p = "Retail sales associate. Retail merchandising and retail sales experience on a busy sales floor.\nLocation: Austin";
    expect(skillsToName(p, computeFit(p, NOTHING, 40, null).missing)).toEqual(expect.arrayContaining(["retail sales", "sales floor"]));
  });
});

describe("every chip a reader sees goes through it", () => {
  const src = (f: string) => readFileSync(resolve(__dirname, "../../../supabase/functions", f), "utf8");
  it("the board's fit-batch (job-fit and job-board's own) and the tracker's application-fit", () => {
    for (const f of ["job-fit/index.ts", "job-board/index.ts"]) {
      // job-fit's chips also leave out generic words and job names since round 11 (src/test/fit-1226-r11).
      expect(src(f), f).toContain(f === "job-fit/index.ts"
        ? "const lack = chipsWorthShowing(skillsToName(r.description, f.missing), r.title), have = chipsWorthShowing(skillsToName(r.description, f.matched), r.title);"
        : "const lack = skillsToName(r.description, f.missing), have = skillsToName(r.description, f.matched);");
      expect(src(f), f).toContain("missing[r.id] = lack.slice(0, 4);");
    }
    expect(src("application-fit/index.ts")).toContain("missing: skillsToName(jobPosting, missing),");
  });
});
