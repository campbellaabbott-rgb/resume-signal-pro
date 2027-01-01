/**
 * A FIELD BESIDE ROLE WORDS IS NOT A FILTER (full debug D1, 2026-12-31; owner:
 * "make sure when users are searching for jobs that they are getting plenty of
 * listings to choose from").
 *
 * Live: nl-search read "remote entry level data analyst jobs posted this week"
 * as q "data analyst" AND category data_ai, and "nurse jobs in new york city
 * that show the salary" as q "nurse" AND category healthcare. On job-board
 * .126, "data analyst" found 1,516 and the same q with category data_ai 879;
 * with the sentence's other filters, 23 rows against 2. q already finds the
 * role; the field beside it hides the same roles filed under another field, the
 * uncategorised quarter of the board, and the description-match segment.
 */
import { describe, expect, it } from "vitest";
import { SYSTEM_PROMPT, validateParse } from "../../supabase/functions/nl-search/parse";

describe("a field the parser sets", () => {
  it("is left out beside role words, without a refusal the reader never asked for", () => {
    const r = validateParse({ q: "data analyst", category: "data_ai", experience: "entry", remote: true, maxAgeDays: 7, interpreted: ["Remote", "Entry-level", "Data Analyst"] });
    expect(r.filters).toEqual({ q: "data analyst", experience: "entry", remote: true, maxAgeDays: 7 });
    expect(r.applied).not.toContain("category");
    // `dropped` prints "isn't a value that filter takes" on the page (Jobs.tsx nlDropped): not for this.
    expect(r.dropped).toEqual([]);
  });
  it("takes the model's chip for it along, so \"Read as:\" never states it (the live interpreted array)", () => {
    const r = validateParse({ q: "data analyst", category: "data_ai", experience: "entry", remote: true, maxAgeDays: 7, interpreted: ["Remote", "Entry-level", "Data & AI", "Data Analyst", "Posted this week"] });
    expect(r.interpreted).toEqual(["Remote", "Entry-level", "Data Analyst", "Posted this week"]);
    const n = validateParse({ q: "nurse", category: "healthcare", hasStatedPay: true, location: "New York City", interpreted: ["Nurse roles", "Healthcare", "New York City", "Salary listed"] });
    expect(n.interpreted).toEqual(["Nurse roles", "New York City", "Salary listed"]);
  });
  it("is kept when q is only the field's own words", () => {
    expect(validateParse({ q: "healthcare jobs", category: "healthcare" }).filters).toEqual({ q: "healthcare jobs", category: "healthcare" });
  });
  it("is kept when the sentence names a field and no role", () => {
    const r = validateParse({ category: "healthcare", location: "Leeds", interpreted: ["Healthcare", "Leeds"] });
    expect(r.filters).toEqual({ category: "healthcare", location: "Leeds" });
    expect(r.dropped).toEqual([]);
  });
  it("is asked for only without role words, in the prompt the model reads", () => {
    const line = /^- category: .*/m.exec(SYSTEM_PROMPT)?.[0] ?? "";
    expect(line).toMatch(/ONLY when the user names a field and no role/);
    expect(line).toMatch(/leave category out/);
  });
});
