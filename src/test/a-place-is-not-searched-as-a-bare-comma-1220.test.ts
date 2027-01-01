// @vitest-environment node
// A search for Illinois said: Searched “Illinois” as Illinois, , IL. (live, 2026-12-20).
import { describe, expect, it } from "vitest";
import { searchedAsPlaces } from "@/lib/listing/location";
import { placeTerms } from "../../supabase/functions/job-board/query-place";

describe("what a place was searched as", () => {
  const said = (typed: string) => searchedAsPlaces(typed, placeTerms(typed).terms);
  it("names no blank, no repeat and no bare punctuation", () => {
    expect(said("Illinois")).toEqual(["IL"]);
    expect(said("Boise, ID")).toEqual(["Boise, Idaho"]);
    for (const p of ["Illinois", "IL", "NYC", "Chicago, IL", "Austin, MN", "Greater Seattle Area"]) {
      const names = said(p);
      for (const n of names) expect(n, p).toMatch(/^[\p{L}\p{N}].*[\p{L}\p{N}.)]$/u);
      expect(new Set(names.map((n) => n.toLowerCase())).size, p).toBe(names.length);
      expect(names.map((n) => n.toLowerCase()), p).not.toContain(p.toLowerCase());
    }
  });
  it("says nothing when only the typed place is left", () => {
    expect(searchedAsPlaces("Ohio", ["Ohio", ", ", ""])).toEqual([]);
  });
});
