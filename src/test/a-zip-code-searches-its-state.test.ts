// @vitest-environment node
/**
 * A U.S. ZIP CODE IS SEARCHED AS ITS STATE (owner, 2026-12-08: "fix all the
 * mcp errors you found"). Live 2026-12-08, agent-mcp.2026-11-21.2:
 * search_jobs {query: "teacher", location: "90210"} answered zero jobs and a
 * hint. Held here: the USPS prefix table on known codes, ZIP+4, a code that
 * names no state, a five-digit code beside another country left alone, and
 * the board asked for the state with the answer saying how it read the ZIP.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { readsAsUsZip, zipState } from "../../supabase/functions/agent-mcp/zip-state.ts";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

describe("the prefix table", () => {
  it("reads known codes as their states", () => {
    const cases: Array<[string, string]> = [
      ["90210", "California"], ["10001", "New York"], ["00501", "New York"], ["02139", "Massachusetts"],
      ["05501", "Massachusetts"], ["60601", "Illinois"], ["73301", "Texas"], ["73102", "Oklahoma"], ["78701", "Texas"],
      ["79901", "Texas"], ["88510", "Texas"], ["20500", "Washington, DC"], ["20171", "Virginia"], ["98101", "Washington"],
      ["99501", "Alaska"], ["96813", "Hawaii"], ["33101", "Florida"], ["30301", "Georgia"], ["39901", "Georgia"],
      ["84101", "Utah"], ["80202", "Colorado"], ["97201", "Oregon"], ["19801", "Delaware"], ["07030", "New Jersey"],
    ];
    for (const [zip, state] of cases) expect(zipState(zip)?.state, zip).toBe(state);
    expect(zipState("90210-1234")).toEqual({ zip: "90210", state: "California" });
  });

  it("reads no state for a territory, a military code, an unassigned prefix or anything not a ZIP", () => {
    for (const x of ["00601", "09001", "34001", "96201", "96910", "26901", "Austin, TX", "9021", "902100", "SW1A 1AA", 90210]) {
      expect(zipState(x), String(x)).toBeNull();
    }
  });

  it("reads a five-digit code as a ZIP only with no country or the U.S. alone", () => {
    expect(readsAsUsZip(undefined)).toBe(true);
    expect(readsAsUsZip("US")).toBe(true);
    expect(readsAsUsZip("DE")).toBe(false);
    expect(readsAsUsZip("US,CA")).toBe(false);
  });
});

describe("search_jobs", () => {
  let m: KeylessMcp;
  beforeAll(async () => { m = await bootKeylessMcp(); }, 120_000);
  const search = async (args: Record<string, unknown>) => {
    const r = await m.rpc("tools/call", { name: "search_jobs", arguments: args });
    return (r.result as { structuredContent: Record<string, unknown> }).structuredContent;
  };

  it("asks the board for the state and says how the ZIP was read", async () => {
    m.boardCalls.length = 0;
    m.board = () => new Response(JSON.stringify({ jobs: [{ id: "greenhouse:acme:1", source: "greenhouse", title: "Teacher", location: "Los Angeles, CA" }], total: 1, hasMore: false }), { status: 200 });
    const out = await search({ query: "teacher", location: "90210" });
    expect(m.boardCalls.some((b) => b.location === "California")).toBe(true);
    expect(m.boardCalls.some((b) => b.location === "90210")).toBe(false);
    expect(out.locationRead).toEqual({ "90210": "California" });
    expect(String(out.locationNote)).toMatch(/90210 was read as a U\.S\. ZIP code and searched as all of California/);
    expect(out.locationUnrecognised).toBeUndefined();
  });

  it("leaves a German postcode to the board as typed", async () => {
    m.boardCalls.length = 0;
    m.board = () => new Response(JSON.stringify({ jobs: [], total: 0, hasMore: false }), { status: 200 });
    const out = await search({ query: "pflege", location: "10115", country: "DE" });
    expect(m.boardCalls.some((b) => b.location === "New York")).toBe(false);
    expect(out.locationRead).toBeUndefined();
  });
});
