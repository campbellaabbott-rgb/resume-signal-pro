// @vitest-environment node
/**
 * totalAtLeast COUNTS IN THE SAME UNITS AS total (lane fix/1122-connector-r2,
 * a3). With a count read, total leaves the withheld rows out, while the floor
 * was offset + answered in board offsets, withheld rows included: one answer
 * mixed two units.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const SR = (i: number) => ({ id: `smartrecruiters:acme:${i}`, source: "smartrecruiters", title: `Nurse ${i}` });
const GH = (i: number) => ({ id: `greenhouse:acme:${i}`, source: "greenhouse", title: `Nurse ${i}` });

let m: KeylessMcp;
beforeAll(async () => { m = await bootKeylessMcp(); }, 120_000);

const search = async (args: Record<string, unknown>) => {
  const r = await m.rpc("tools/call", { name: "search_jobs", arguments: args });
  return (r.result as { structuredContent: Record<string, unknown> }).structuredContent;
};

describe("a total floor", () => {
  it("board total 25, a count read of 5 withheld, offset 20, 10 answered with 2 withheld: total 20 and totalAtLeast 25, never 30", async () => {
    m.board = (b) => {
      if (b.countOnly) return new Response(JSON.stringify({ total: 5 }), { status: 200 });
      if (Number(b.offset) === 20) {
        return new Response(JSON.stringify({ jobs: [GH(20), SR(21), GH(22), GH(23), SR(24), GH(25), GH(26), GH(27), GH(28), GH(29)], total: 25, hasMore: true, nextOffset: 30 }), { status: 200 });
      }
      return new Response(JSON.stringify({ jobs: [], total: 25, hasMore: false }), { status: 200 });
    };
    const out = await search({ query: "nurse", offset: 20 });
    expect(out.withheldTotal).toBe(5);
    expect(out.total).toBe(20);
    expect(out.totalAtLeast).toBe(25);
  });
  it("with no count read the board's own units are kept, as before", async () => {
    m.board = () => new Response(JSON.stringify({ jobs: [GH(20), GH(21), GH(22)], total: 21, hasMore: false }), { status: 200 });
    const out = await search({ query: "nurse", offset: 20 });
    expect(out.total).toBe(21);
    expect(out.totalAtLeast).toBe(23);
  });
});

/**
 * A FLOOR NEVER COUNTS DESCRIPTION-ONLY ROWS AGAINST A TITLE TOTAL (live
 * 2026-12-08: "Krankenpfleger" in DE answered total 4, relatedTotal 168, ten
 * rows and totalAtLeast 10, so an agent read the total as wrong). total counts
 * title, employer and department matches and relatedTotal the rest; a page has
 * passed the count only when it has passed both together.
 */
describe("a floor beside a relatedTotal", () => {
  it("total 4 and relatedTotal 168 with ten rows on the first page: no totalAtLeast", async () => {
    m.board = () => new Response(JSON.stringify({ jobs: Array.from({ length: 10 }, (_, i) => GH(i)), total: 4, relatedTotal: 168, hasMore: true, nextOffset: 10 }), { status: 200 });
    const out = await search({ query: "krankenpfleger" });
    expect(out.total).toBe(4);
    expect(out.relatedTotal).toBe(168);
    expect(out.totalAtLeast).toBeUndefined();
  });
  it("a page past both counts still says so", async () => {
    m.board = () => new Response(JSON.stringify({ jobs: [GH(20), GH(21), GH(22)], total: 15, relatedTotal: 6, hasMore: false }), { status: 200 });
    const out = await search({ query: "nurse", offset: 20 });
    expect(out.totalAtLeast).toBe(23);
  });
});
