// @vitest-environment node
// A CITY WITH ITS STATE LEAVES OUT THE SAME NAME IN ANOTHER STATE (2026-12-22, fix/1222-mcp).
//
// "Austin, TX" searches the Austin metro, whose names are bare, so live it served "Austin, MN, United States"
// (Hormel, Mayo), "Austintown, OH", and for Denver, CO "Denver, NC" and "Denver City, TX". A row the bare city
// matched is now left out when that part of its location names another state. A row naming no state stays:
// requiring the state would have dropped 51 of 600 Denver, 70 of 595 Chicago and 96 of 586 Austin rows, nearly all
// real (docs/job-board-index-notes.md#n1222-a-metro-row-in-another-state).
import { describe, expect, it } from "vitest";
import { inStatedState } from "../../supabase/functions/job-board/query-place";
import { readQuery } from "../../supabase/functions/agent-mcp/query-place";

describe("a metro searched with its state", () => {
  it.each([
    ["Austin, TX", "Austin, MN, United States"],
    ["Austin, TX", "Austin,  18th Ave NW, Austin, MN"],
    ["Austin, TX", "Austintown, OH"],
    ["Austin, TX", "Nevada - Austin Boulevard"],
    ["Austin TX", "Austin, Minnesota"],
    ["Denver, CO", "Denver, NC"],
    ["Denver, CO", "Denver City, TX, United States"],
    ["Chicago, IL", "East Chicago, IN"],
  ])("%s leaves out %s", (place, row) => {
    expect(inStatedState(row, place)).toBe(false);
  });

  it.each([
    ["Austin, TX", "Austin, TX"], ["Austin, TX", "AUSTIN, TX"], ["Austin, TX", "Austin, Texas, United States"],
    ["Austin, TX", "US-TX-Austin"], ["Austin, TX", "TX - Austin"], ["Austin, TX", "Austin TX 78758"],
    // No state named: kept (the real "Denver"/"Austin" rows outnumber the false ones; "Austin; Molade" is a follow-up).
    ["Austin, TX", "Austin"], ["Austin, TX", "USA - Austin"], ["Austin, TX", "Austin; Molade"], ["Denver, CO", "Hybrid - Denver"],
    // Judged part by part, and a suburb or a state-bound term keeps a row.
    ["Austin, TX", "USA - Austin; Denver, Colorado, United States, AMER"],
    ["Austin, TX", "Round Rock, NE; Austin, MN"],
    ["Austin, TX", "Austin, Texas or San Antonio, Texas"],
    // Street names are not states.
    ["Chicago, IL", "Chicago, Michigan Avenue"], ["Chicago, IL", "Washington St, Chicago"],
    ["Chicago, IL", "Chicago - 20 S. Wacker"], ["Denver, CO", "Denver, Colorado"],
  ])("%s keeps %s", (place, row) => {
    expect(inStatedState(row, place)).toBe(true);
  });

  it("touches nothing outside a metro searched with its own state", () => {
    for (const place of ["Austin", "Austin, MN", "Portland, OR", "Columbus, OH", "Texas", "", null]) {
      expect(inStatedState("Austin, MN", place)).toBe(true);
      expect(inStatedState("Portland, ME", place)).toBe(true);
    }
  });

  it("the connector sends the state on with the metro (agent-mcp query-place.ts)", () => {
    expect(readQuery("teacher Austin TX")).toMatchObject({ query: "teacher", location: "Austin, TX" });
    expect(readQuery("nurse Chicago IL")).toMatchObject({ query: "nurse", location: "Chicago, IL" });
    expect(readQuery("data analyst jobs NYC")).toMatchObject({ location: "NYC" });
  });
});
