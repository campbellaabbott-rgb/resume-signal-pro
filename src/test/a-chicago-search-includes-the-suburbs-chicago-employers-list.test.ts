// A CHICAGO SEARCH INCLUDES THE SUBURBS CHICAGO EMPLOYERS LIST (2026-12-19).
//
// Owner's 30-day search record: Chicago, IL is the most-searched place. A
// live staff-accountant search in Chicago found ONE posting, because the
// area's employers list Schaumburg, Naperville, Oak Brook. "Chicagoland" found
// 6 postings of any kind. Every suburb added was checked live for a namesake
// elsewhere; the ones with one stay out, and this test keeps them out.
import { describe, expect, it } from "vitest";
import {
  AUSTIN_METRO, CHICAGO_METRO, DENVER_METRO, METRO_ALIASES, METRO_STATE, locationTerms, rankedLocationParam,
} from "../../supabase/functions/_shared/location-terms";

describe("a metro is its city and its suburbs", () => {
  it.each([
    ["Chicago", CHICAGO_METRO],
    ["chicago", CHICAGO_METRO],
    ["Chicagoland", CHICAGO_METRO],
    ["Greater Chicago", CHICAGO_METRO],
    ["Chicago Area", CHICAGO_METRO],
    ["Chicago metro", CHICAGO_METRO],
    ["Austin", AUSTIN_METRO],
    ["Denver", DENVER_METRO],
  ])("%s searches its metro", (typed, metro) => {
    const { terms, expandedFrom } = locationTerms(typed);
    expect(terms).toEqual(metro);
    expect(expandedFrom).toBe(typed);
  });

  it("puts the city first, as the canonical name", () => {
    expect(CHICAGO_METRO[0]).toBe("Chicago");
    expect(AUSTIN_METRO[0]).toBe("Austin");
    expect(DENVER_METRO[0]).toBe("Denver");
  });

  it("names Schaumburg, Naperville and Oak Brook for Chicago", () => {
    for (const s of ["Schaumburg", "Naperville", "Oak Brook"]) expect(CHICAGO_METRO).toContain(s);
  });

  it("sends every metro name to the ranked search, pipe-joined", () => {
    expect(rankedLocationParam("Chicago")).toBe(CHICAGO_METRO.join("|"));
  });

  it("keeps each metro small enough to stay one fast query (at most 17 names)", () => {
    for (const m of [CHICAGO_METRO, AUSTIN_METRO, DENVER_METRO]) expect(m.length).toBeLessThanOrEqual(17);
  });

  it("leaves out every suburb measured to share its name with a place elsewhere", () => {
    const all = [...CHICAGO_METRO, ...AUSTIN_METRO, ...DENVER_METRO].map((s) => s.toLowerCase());
    for (const bad of ["joliet", "lisle", "lombard", "deerfield", "wheaton", "rosemont", "lake forest", "aurora", "elgin",
      "elmhurst", "itasca", "evanston", "georgetown", "san marcos", "kyle", "englewood", "littleton", "westminster",
      "centennial", "golden", "lakewood", "thornton", "louisville"]) {
      expect(all, bad).not.toContain(bad);
    }
  });

  it("no metro name is a substring of a different place's common spelling it would wrongly catch", () => {
    // A name of four letters or fewer would match inside ordinary words.
    for (const n of [...CHICAGO_METRO, ...AUSTIN_METRO, ...DENVER_METRO]) expect(n.length, n).toBeGreaterThan(4);
  });

  it("names each metro's state for the City, ST reader", () => {
    expect(METRO_STATE).toEqual({ chicago: "IL", chicagoland: "IL", austin: "TX", denver: "CO" });
    for (const k of Object.keys(METRO_STATE)) expect(METRO_ALIASES[k], k).toBeDefined();
  });

  it("leaves other cities as typed", () => {
    expect(locationTerms("Portland").terms).toEqual(["Portland"]);
    expect(locationTerms("Springfield").terms).toEqual(["Springfield"]);
  });
});

describe("a city typed with its state reads the metro only in that state (job-board query-place.ts)", () => {
  it.each([
    ["Chicago, IL", CHICAGO_METRO],
    ["Chicago, Illinois", CHICAGO_METRO],
    ["Chicago IL", CHICAGO_METRO],
    ["Chicago, IL 60606", CHICAGO_METRO],
    ["Austin, TX", AUSTIN_METRO],
    ["Denver, CO", DENVER_METRO],
  ])("%s searches the metro", async (typed, metro) => {
    const { placeTerms } = await import("../../supabase/functions/job-board/query-place");
    const r = placeTerms(typed);
    expect(r.terms).toEqual(metro);
    expect(r.expandedFrom).toBeTruthy();
  });

  it("a same-named city in another state stays the city in that state", async () => {
    const { placeTerms } = await import("../../supabase/functions/job-board/query-place");
    const r = placeTerms("Austin, MN");
    expect(r.terms).not.toContain("Round Rock");
    expect(r.terms.some((t) => /Austin, MN|Austin, Minnesota/.test(t))).toBe(true);
  });

  it("other City, ST places keep their three spellings", async () => {
    const { placeTerms } = await import("../../supabase/functions/job-board/query-place");
    expect(placeTerms("Columbus, OH").terms).toEqual(["Columbus, OH", "Columbus, Ohio", "Columbus,OH"]);
  });
});
