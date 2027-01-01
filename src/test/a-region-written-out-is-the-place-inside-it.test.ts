/**
 * A REGION WRITTEN OUT IS THE PLACE INSIDE IT (owner, 2026-12-14: "make sure
 * every search on mcp works ... for everyone").
 *
 * Measured live through the connector on 2026-12-14: "nurse" in "Bay Area"
 * found 135, in "San Francisco Bay Area" (how people and LinkedIn write it)
 * found ZERO, because the location was matched as that literal string and
 * only two postings spell it out. The same wrapper words hide every metro:
 * "Greater Boston Area", "Atlanta Metro", "Greater London".
 *
 * Held here: both Bay Area spellings are the Bay Area's three cities; a
 * "Greater"/"Area"/"Metro" wrapper falls back to the place inside it (which the
 * typed text contains, so nothing it matched before is lost), through an alias
 * when the core is one; a two-letter core is never left to match inside words;
 * a place with no wrapper is untouched.
 */
import { describe, expect, it } from "vitest";
import { DENVER_METRO, locationTerms, rankedLocationParam, regionCore } from "../../supabase/functions/_shared/location-terms";

const BAY = ["San Francisco", "Oakland", "San Jose"];

describe("the Bay Area, however it is written", () => {
  it("is its three cities", () => {
    for (const s of ["Bay Area", "San Francisco Bay Area", "san francisco bay area", "SF Bay Area"]) {
      expect(locationTerms(s).terms, s).toEqual(BAY);
    }
    expect(rankedLocationParam("San Francisco Bay Area")).toBe("San Francisco|Oakland|San Jose");
  });
});

describe("a region's wrapper words", () => {
  it("fall back to the place inside them, said as expanded from what was typed", () => {
    expect(locationTerms("Greater Seattle Area")).toEqual({ terms: ["Seattle"], expandedFrom: "Greater Seattle Area" });
    expect(locationTerms("Atlanta Metro").terms).toEqual(["Atlanta"]);
    expect(locationTerms("Phoenix Metropolitan Area").terms).toEqual(["Phoenix"]);
    expect(locationTerms("Greater London").terms).toEqual(["London"]);
  });
  it("go through an alias when the core is one", () => {
    expect(locationTerms("Greater NYC Area").terms).toEqual(["NYC", "New York"]);
    expect(locationTerms("DFW Metro").terms).toEqual(["Dallas", "Fort Worth"]);
    expect(locationTerms("Greater Texas").terms).toEqual(["Texas", ", TX"]);
    // Denver became a metro of its own on 2026-12-19 (a-chicago-search-includes-the-suburbs...): its suburbs come with it.
    expect(locationTerms("Denver Metropolitan Area").terms).toEqual(DENVER_METRO);
  });
  it("the core is always inside what was typed, so a wrapper only widens", () => {
    for (const s of ["Greater Boston Area", "Phoenix Metro Area", "Greater Toronto Area", "Greater Manchester"]) {
      const core = regionCore(s)!;
      expect(s.toLowerCase()).toContain(core.toLowerCase());
    }
  });
  it("never leaves a two-letter code to match inside words, and leaves a plain place alone", () => {
    expect(regionCore("Greater CA")).toBeNull();
    expect(locationTerms("Greater CA").terms).toEqual(["Greater CA"]);
    expect(regionCore("Area")).toBeNull();
    expect(locationTerms("Austin, TX")).toEqual({ terms: ["Austin, TX"], expandedFrom: null });
    expect(locationTerms("Greenville")).toEqual({ terms: ["Greenville"], expandedFrom: null });
  });
});
