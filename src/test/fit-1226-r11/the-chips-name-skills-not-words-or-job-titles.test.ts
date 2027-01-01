// @vitest-environment node
/**
 * CHECK FIT'S CHIPS NAME SKILLS, NOT WORDS OR JOB TITLES (round 11, 2026-12-26).
 *
 * Seen live on a Staff Accountant posting: "You already have: client,
 * accountant, reporting" and "Add to compete: development, initiative,
 * portfolio" beside the real gaps (sage 300, internal controls, accounts
 * receivable). job-fit's fit-batch now passes each list through
 * chip-filter.ts before it cuts the four and the six, so a real skill takes
 * the place a generic word held. The score is untouched.
 *
 * CORPUS FIRST: chip-corpus.json holds every chip main names on 128 real
 * postings (2,469 chips), labelled by hand. The filter must drop no chip
 * labelled a skill, and this file proves the corpus is still what main names.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { scoreBoardPosting } from "../../../supabase/functions/_shared/board-fit";
import { scanResume, skillsToName } from "../../../supabase/functions/_shared/fit-score";
import { chipWorthShowing, chipsWorthShowing } from "../../../supabase/functions/job-fit/chip-filter";

type Label = "skill" | "generic" | "occupation" | "title";
type CorpusPosting = { id: string; title: string; chips: [string, Label][] };
type Posting = { id: string; title: string; description: string };
const read = (p: string) => JSON.parse(readFileSync(resolve(__dirname, p), "utf8"));
const CORPUS = read("chip-corpus.json") as { postings: CorpusPosting[] };
const POSTINGS = new Map<string, Posting>();
for (const p of [...read("../fit-1222b/fixtures/board-postings-2026-12-22.json").postings, ...read("fixtures/live-postings-2026-12-26.json").postings] as Posting[]) {
  if (p.description && p.description.length > 150) POSTINGS.set(p.id, p);
}
const NOTHING = scanResume("x ".repeat(80) + " zzzz qqqq");
const named = (p: Posting) => {
  const f = scoreBoardPosting(p.description, NOTHING, null);
  return skillsToName(p.description, [...f.missing, ...f.matched]);
};
const cases = CORPUS.postings.flatMap((p) => p.chips.map(([term, label]) => ({ ...p, term, label })));

describe(`the corpus: ${cases.length} chips on ${CORPUS.postings.length} postings`, () => {
  it("is big enough and is what main names today", () => {
    expect(cases.length).toBeGreaterThanOrEqual(300);
    expect(CORPUS.postings.length).toBe(POSTINGS.size);
    for (const c of CORPUS.postings) expect(c.chips.map(([t]) => t), c.id).toEqual(named(POSTINGS.get(c.id)!));
  });

  it("drops no chip labelled a skill, and every generic word and job name", () => {
    const lost = cases.filter((c) => c.label === "skill" && !chipWorthShowing(c.term, c.title)).map((c) => `${c.title}: ${c.term}`);
    const kept = cases.filter((c) => c.label !== "skill" && chipWorthShowing(c.term, c.title)).map((c) => `${c.title}: ${c.term} (${c.label})`);
    expect(lost).toEqual([]);
    expect(kept).toEqual([]);
  });

  it("the four 'Add to compete' chips: junk on most postings on main, none now, and no fewer skills shown", () => {
    const junk = (c: CorpusPosting, terms: string[]) => terms.filter((t) => c.chips.find(([x]) => x === t)?.[1] !== "skill").length;
    const skills = (c: CorpusPosting, terms: string[]) => terms.length - junk(c, terms);
    let before = 0, after = 0, withJunkBefore = 0, skillsBefore = 0, skillsAfter = 0;
    for (const c of CORPUS.postings) {
      const all = c.chips.map(([t]) => t);
      const main = all.slice(0, 4), now = chipsWorthShowing(all, c.title).slice(0, 4);
      before += junk(c, main); after += junk(c, now);
      if (junk(c, main) > 0) withJunkBefore++;
      skillsBefore += skills(c, main); skillsAfter += skills(c, now);
      expect(skills(c, now), c.id).toBeGreaterThanOrEqual(skills(c, main));
    }
    expect(after).toBe(0);
    expect(before).toBeGreaterThan(100);
    expect(withJunkBefore).toBeGreaterThan(CORPUS.postings.length / 2);
    expect(skillsAfter).toBeGreaterThan(skillsBefore);
  });
});

describe("the screenshot's words", () => {
  it("client, accountant, reporting, development, initiative, portfolio are not chips; sage 300 and internal controls are", () => {
    for (const t of ["client", "accountant", "reporting", "development", "initiative", "portfolio", "record keeping"]) {
      expect(chipWorthShowing(t, "Staff Accountant"), t).toBe(false);
    }
    for (const t of ["sage 300", "internal controls", "accounts receivable", "general ledger", "excel", "gaap"]) {
      expect(chipWorthShowing(t, "Staff Accountant"), t).toBe(true);
    }
  });

  it("a licence is a chip, unless it is only the posting's own title", () => {
    expect(chipWorthShowing("registered nurse", "Dialysis Nurse")).toBe(true);
    expect(chipWorthShowing("registered nurse", "Registered Nurse")).toBe(false);
    expect(chipWorthShowing("master electrician", "Electrical Foreman")).toBe(true);
  });

  it("a skill in the title is still a chip: the title rule is for job names only", () => {
    expect(chipWorthShowing("accounts payable", "Accounts Payable")).toBe(true);
    expect(chipWorthShowing("python", "Python Developer")).toBe(true);
    expect(chipWorthShowing("payroll", "Payroll Specialist")).toBe(true);
  });
});

describe("job-fit uses it before the cut, and says so", () => {
  const SRC = readFileSync(resolve(__dirname, "../../../supabase/functions/job-fit/index.ts"), "utf8");
  it("filters both lists with the posting's title, then cuts four and six", () => {
    expect(SRC).toContain('import { chipsWorthShowing } from "./chip-filter.ts";');
    expect(SRC).toContain('.select("id, title, description, min_years")');
    expect(SRC).toContain("const lack = chipsWorthShowing(skillsToName(r.description, f.missing), r.title), have = chipsWorthShowing(skillsToName(r.description, f.matched), r.title);");
    expect(SRC).toContain("missing[r.id] = lack.slice(0, 4);");
    expect(SRC).toContain("matched[r.id] = have.slice(0, 6);");
  });
  it("names its new build", () => {
    expect(SRC).toMatch(/const FN_BUILD = "job-fit\.(?:2026-12-(?:2[6-9]|3[01])|20(?:2[7-9]|[3-9]\d)-\d\d-\d\d)\.\d+";/);
    expect(SRC).toMatch(/\/\/ 2026-12-26\.1 \(Check fit round 11/);
  });
  it("chip-filter.ts imports nothing, so it bundles alone", () => {
    const f = readFileSync(resolve(__dirname, "../../../supabase/functions/job-fit/chip-filter.ts"), "utf8");
    expect(f).not.toMatch(/^import /m);
  });
});
