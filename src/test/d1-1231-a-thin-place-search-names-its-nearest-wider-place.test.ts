/**
 * A THIN PLACE SEARCH NAMES ITS NEAREST WIDER PLACE (full debug D1, 2026-12-31).
 * Live on job-board .126: "warehouse" in "Atlanta, GA" posted in the last 7 days
 * found 5 title matches, "accountant" in "Los Angeles, CA" 7; the only place
 * step the page offered was removing the place outright. src/lib/wider-place.ts
 * names the state, then remote, for the page to count.
 */
import { describe, expect, it } from "vitest";
import { stateOfPlace, widerPlaces } from "@/lib/wider-place";

describe("the state a typed place sits in", () => {
  it.each([
    ["Atlanta, GA", "Georgia"],
    ["Atlanta GA", "Georgia"],
    ["Atlanta, Georgia", "Georgia"],
    ["Los Angeles, CA", "California"],
    ["Austin, TX 78701", "Texas"],
    ["Washington, D.C.", "District of Columbia"],
    ["Toronto, ON", "Ontario"],
    ["Chicago", "Illinois"],
    ["chicago", "Illinois"],
  ])("%s is in %s", (typed, state) => {
    expect(stateOfPlace(typed)).toBe(state);
  });
  it.each(["", "Dallas", "Portland", "Texas", "TX", "Remote", "London", "Berlin, Germany", "Atlanta, constructor", "constructor", "nurse ga"])(
    "%s has no wider state to offer",
    (typed) => {
      expect(stateOfPlace(typed)).toBeNull();
    },
  );
  it("never reads Object's own names", () => {
    for (const w of ["constructor", "toString", "Austin, constructor", "Austin, __proto__"]) expect(() => stateOfPlace(w)).not.toThrow();
  });
});

describe("the wider places a page measures", () => {
  const off = { remoteOnly: false, workMode: "" };
  it("state first, then remote", () => {
    expect(widerPlaces("Atlanta, GA", off)).toEqual([
      { key: "place:state", label: "Georgia", patch: { location: "Georgia" } },
      { key: "place:remote", label: "remote", patch: { location: "", remoteOnly: true, workMode: "" } },
    ]);
  });
  it("a city the table cannot place offers remote only", () => {
    expect(widerPlaces("Dallas", off).map((w) => w.key)).toEqual(["place:remote"]);
  });
  it("no remote step while remote is already asked for", () => {
    expect(widerPlaces("Atlanta, GA", { remoteOnly: true, workMode: "" }).map((w) => w.key)).toEqual(["place:state"]);
    expect(widerPlaces("Atlanta, GA", { remoteOnly: false, workMode: "remote" }).map((w) => w.key)).toEqual(["place:state"]);
    expect(widerPlaces("Remote", off)).toEqual([]);
  });
  it("hybrid or on-site in a city may widen to remote", () => {
    expect(widerPlaces("Atlanta, GA", { remoteOnly: false, workMode: "hybrid,onsite" }).map((w) => w.key)).toEqual(["place:state", "place:remote"]);
  });
  it("nothing without a place", () => {
    expect(widerPlaces("", off)).toEqual([]);
    expect(widerPlaces(undefined, off)).toEqual([]);
  });
});
