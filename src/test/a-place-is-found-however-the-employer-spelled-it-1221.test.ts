// @vitest-environment node
/**
 * A PLACE IS FOUND HOWEVER THE EMPLOYER'S SYSTEM SPELLED IT (2026-12-21).
 *
 * Counted on the live board: "Boston, MA" found 1,892 postings and missed 588
 * filed "Boston-MA" (Mass General Brigham) and 132 filed "MA - Boston" or
 * "MA-Boston"; "houston tx" found 179 where "Houston, TX" found 3,903;
 * "St. Louis, MO" missed 304 filed "Saint Louis, MO"; "Montreal" missed 793
 * filed "Montréal", and "Dusseldorf" 463 of 554. Résumé search now starts in
 * the résumé's city as "City, ST", so those rows were missed there too.
 */
import { describe, expect, it } from "vitest";
import { placeTerms } from "../../supabase/functions/job-board/query-place";
import { partMatchesTerm } from "../../supabase/functions/job-board/location-match";
import { searchedAsPlaces } from "@/lib/listing/location";

const finds = (typed: string, stored: string) => placeTerms(typed).terms.some((t) => partMatchesTerm(stored, t));

describe("a US city with its state", () => {
  it.each([
    ["Boston, MA", ["Boston-MA", "Boston-MA-US", "MA - Boston", "US-MA-Boston", "USA, MA, Boston", "Boston MA", "Boston, Massachusetts"]],
    ["New York, NY", ["NY - New York", "NY-New York"]],
    ["Washington, DC", ["DC - Washington", "DC-Washington"]],
    ["houston tx", ["Houston, TX", "TX - Houston", "Houston, Texas"]],
    ["portland or", ["Portland, OR"]],
    ["St. Louis, MO", ["Saint Louis, MO", "St Louis, MO", "St. Louis, Missouri"]],
    ["st louis mo", ["St. Louis, MO", "Saint Louis, MO"]],
    ["LA, CA", ["Los Angeles, CA"]],
  ])("%s", (typed, stored) => {
    for (const s of stored) expect(finds(typed, s), `${typed} -> ${s}`).toBe(true);
  });
  it("stays in its own state and country", () => {
    expect(finds("Columbus, OH", "GA - Columbus")).toBe(false);
    expect(finds("Austin, MN", "Round Rock, TX")).toBe(false);
    expect(placeTerms("Austin, MN").terms.join("|")).not.toMatch(/Round Rock|Bastrop/);
    expect(finds("Ontario, CA", "CA - Ontario - Toronto")).toBe(false);
  });
  it("small words that are also state codes need a city before them", () => {
    for (const t of ["remote or", "jobs in"]) expect(placeTerms(t).terms).toEqual([t]);
  });
});

describe("a city with and without its accents", () => {
  it.each([["Montreal", "Montréal, QC"], ["Montréal", "Montreal, Quebec"], ["Montreal, QC", "Montréal, QC"], ["Dusseldorf", "Düsseldorf"], ["Sao Paulo", "São Paulo, Brazil"], ["Bogotá", "Bogota, Colombia"], ["Quebec", "Québec, Canada"], ["Québec", "Laval, QC"]])(
    "%s finds %s", (typed, stored) => expect(finds(typed, stored)).toBe(true));
  it("a saint's city typed alone is searched both ways", () => {
    expect(finds("St. Louis", "Saint Louis, MO")).toBe(true);
    expect(finds("St. Louis", "West Louisville, KY")).toBe(false);
    expect(finds("Portland, ME", "Portland Metro; Vancouver, WA")).toBe(false);
    expect(finds("Portland, ME", "ME - Portland")).toBe(true);
    expect(finds("Saint Paul", "St. Paul, MN")).toBe(true);
  });
});

describe("the line saying what was searched", () => {
  it("does not list punctuation and word order as places", () => {
    expect(searchedAsPlaces("Boston, MA", placeTerms("Boston, MA").terms)).toEqual(["Boston, Massachusetts"]);
    expect(searchedAsPlaces("st louis mo", placeTerms("st louis mo").terms)).not.toContain("MO - st louis");
  });
});
