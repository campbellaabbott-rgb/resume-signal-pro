// @vitest-environment node
/**
 * A TRAILING "UNITED" BECAME A PLACE FILTER (L8-09).
 *
 * {q:"pilot united"} took the location-split rescue: locationSplit {q:"pilot",
 * location:"united"}, total 1,283 — pilots anywhere "United" appears (United
 * States, United Kingdom), the employer the searcher named discarded. Any
 * letters-only tail was bound as location ILIKE '%tail%', and the acceptance
 * gate (hits >= max(2 x total, 15)) passes trivially for a word in half the
 * board's locations. A one-word tail that only ever qualifies a place
 * (united, states, kingdom, county, remote, north, new, ...) is no longer tried;
 * a real place, and a two-word one ("united kingdom"), still is.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bootBoardList, row, type BoardList } from "./helpers/board-list";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

let board: BoardList;
beforeAll(async () => { board = await bootBoardList(); });
beforeEach(() => board.reset());

const thin = (total: number) => ({ data: [{ ...row("greenhouse:a:1", "Pilot"), total_rows: total, related_rows: null }], error: null });
const probesAt = () => board.db.rpcArgs("search_jobs").map((a) => a.p_location).filter((l) => l !== null && l !== undefined);

describe("the location-split rescue", () => {
  it("never tries a word that only qualifies a place", async () => {
    board.answer((q) => (q.rpc === "search_jobs" ? thin(3) : undefined));
    await board.post({ action: "list", q: "pilot united", limit: 20, groupSimilar: false });
    expect(probesAt()).toEqual([]);
    board.reset();
    board.answer((q) => (q.rpc === "search_jobs" ? thin(3) : undefined));
    await board.post({ action: "list", q: "nurse county", limit: 20, groupSimilar: false });
    expect(probesAt()).toEqual([]);
  });

  it("still reads a real place, and a two-word place, once", async () => {
    // Since the bare-place lift (query-place.ts liftBarePlace) a known place typed last is read before any rescue:
    // a city as the location, a country as the country. Neither search it runs splits the query again (noRescue),
    // so "boston" is asked once and "senior pilot" never offers "pilot" as a place (2026-12-13).
    board.answer((q) => (q.rpc === "search_jobs" ? thin(3) : undefined));
    await board.post({ action: "list", q: "nurse boston", limit: 20, groupSimilar: false });
    expect(probesAt()).toEqual(["boston"]);
    board.reset();
    board.answer((q) => (q.rpc === "search_jobs" ? thin(3) : undefined));
    await board.post({ action: "list", q: "senior pilot united kingdom", limit: 20, groupSimilar: false });
    expect(probesAt()).toEqual([]);
    expect(board.db.rpcArgs("search_jobs").some((a) => a.p_q === "senior pilot" && a.p_country === "GB")).toBe(true);
  });
});
