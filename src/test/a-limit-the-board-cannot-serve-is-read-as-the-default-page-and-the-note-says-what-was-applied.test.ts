// @vitest-environment node
/**
 * A LIMIT THE BOARD CANNOT SERVE IS READ AS THE DEFAULT PAGE, AND THE NOTE
 * SAYS WHAT WAS APPLIED (lane fix/1122-connector-r2, items a1, L4 and N4).
 *
 * Before: limit -5 is truthy after Number(), so the board was asked for one
 * row while limitApplied said 10; 2.5 reached the page filler unfloored and a
 * refill asked the board for 0.5 rows, which it reads as its 60 default.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";
import { fillPage } from "../../supabase/functions/agent-mcp/board-page-fill";
import { pageLimit } from "../../supabase/functions/agent-mcp/tool-args";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const KEY = { authorization: "Bearer rb_live_harness_key" };
const CV = "Registered nurse with eight years on acute medical wards, IV therapy, patient assessment and discharge planning. ".repeat(3);
const rows = (n: number, at = 0) => Array.from({ length: n }, (_, i) => ({ id: `greenhouse:acme:${at + i}`, source: "greenhouse", title: `Nurse ${at + i}` }));
const keyed = (m: KeylessMcp, tier = "free") => {
  m.answers.api_key_check = { data: { is_allowed: true, deny_reason: "", api_key_id: "key-1", key_tier: tier, rate_limit: 60, rate_used: 1, quota_limit: 1000, quota_used: 1 }, error: null };
};

describe("pageLimit, the one reader of a page's size", () => {
  it.each([
    [-5, 10, 10, 10], [0.5, 10, 10, 10], [0, 10, 10, 10], ["lots", 10, 10, 10], [Number.NaN, 10, 10, 10], [Infinity, 60, 20, 20],
    [2.5, 10, 10, 2], [10, 10, 10, 10], [50, 10, 10, 10], [500, 60, 20, 60], [undefined, 60, 20, 20], [null, 60, 20, 20], ["7", 60, 20, 7],
  ])("limit %j with cap %j and default %j reads as %j", (raw, cap, fallback, want) => {
    expect(pageLimit(raw, cap as number, fallback as number)).toBe(want);
  });
});

describe("through the shipped handler", () => {
  let m: KeylessMcp;
  const inner = { fetch: globalThis.fetch };
  beforeAll(async () => {
    m = await bootKeylessMcp();
    inner.fetch = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) =>
      String(url).endsWith("/functions/v1/job-fit")
        ? new Response(JSON.stringify({ fits: {}, matched: {}, missing: {} }), { status: 200 })
        : inner.fetch(url, init)) as typeof fetch;
  }, 120_000);
  beforeEach(() => {
    m.boardCalls.length = 0;
    m.rpcs.length = 0;
    delete m.answers.api_key_check;
    m.board = (b) => new Response(JSON.stringify({ jobs: rows(Number(b.limit ?? 20)), total: 500, hasMore: true, nextOffset: Number(b.limit ?? 20) }), { status: 200 });
  });
  const call = async (name: string, args: Record<string, unknown>, headers: Record<string, string> = {}) => {
    const r = await m.rpc("tools/call", { name, arguments: args }, headers);
    const res = r.result as { isError?: boolean; content: Array<{ text: string }> };
    return { isError: res.isError === true, body: JSON.parse(res.content[0].text) as Record<string, unknown> };
  };

  it.each([-5, 0.5])("keyless limit %j asks the board for the default 10 and says limitApplied 10", async (limit) => {
    const r = await call("search_jobs", { query: "nurse", limit });
    expect(r.isError).toBe(false);
    expect(m.boardCalls[0].limit).toBe(10);
    expect(r.body).toMatchObject({ limitAsked: limit, limitApplied: 10 });
    expect((r.body.jobs as unknown[]).length).toBe(10);
  });

  it("keyless limit 2.5 asks for 2, says limitApplied 2, and the note says the fraction was read down", async () => {
    const r = await call("search_jobs", { query: "nurse", limit: 2.5 });
    expect(m.boardCalls[0].limit).toBe(2);
    expect(r.body).toMatchObject({ limitAsked: 2.5, limitApplied: 2 });
    expect(String(r.body.limitNote)).toMatch(/2\.5 was read as 2/);
  });

  it("keyed limit -5 asks the board for the keyed default of 20", async () => {
    keyed(m);
    const r = await call("search_jobs", { query: "nurse", limit: -5 }, KEY);
    expect(r.isError).toBe(false);
    expect(m.boardCalls[0].limit).toBe(20);
    expect(r.body).toMatchObject({ limitAsked: -5, limitApplied: 20 });
  });

  it("fit_resume limit -5 asks the board for 20", async () => {
    keyed(m, "builder");
    await call("fit_resume", { resumeText: CV, limit: -5 }, KEY);
    expect(m.boardCalls[0]?.limit).toBe(20);
  });
});

describe("the page filler never asks the board for part of a row", () => {
  const gate = async (rs: Array<Record<string, unknown>>) => {
    const kept = rs.filter((j) => j.source !== "smartrecruiters");
    return { kept, dropped: { bySource: { smartrecruiters: rs.length - kept.length }, federalUnlabelled: 0 } };
  };
  it("given limit 2.5 it reads down to 2, and every refill asks for a whole row or more", async () => {
    const reads: Array<Record<string, unknown>> = [];
    const out = await fillPage({
      read: async (b) => {
        reads.push(b);
        return { jobs: rows(Number(b.limit), Number(b.offset)), hasMore: true, nextOffset: Number(b.offset) + Number(b.limit) };
      },
      gate,
      body: { action: "list", q: "nurse", limit: 2.5, offset: 0 },
      first: { jobs: [{ id: "smartrecruiters:x:1", source: "smartrecruiters" }, ...rows(1)], hasMore: true, nextOffset: 2 },
      limit: 2.5,
      offset: 0,
      deepestOffset: 200,
    });
    expect(reads.length).toBeGreaterThan(0);
    for (const b of reads) {
      expect(Number.isInteger(b.limit), JSON.stringify(b)).toBe(true);
      expect(Number(b.limit)).toBeGreaterThanOrEqual(1);
    }
    expect(out.rows.length).toBe(2);
  });
  it("given limit 0.5 it sends no refill at all", async () => {
    const reads: unknown[] = [];
    await fillPage({
      read: async (b) => { reads.push(b); return { jobs: [], hasMore: false }; },
      gate,
      body: { action: "list", q: "nurse", limit: 0.5, offset: 0 },
      first: { jobs: [{ id: "smartrecruiters:x:1", source: "smartrecruiters" }], hasMore: true, nextOffset: 1 },
      limit: 0.5,
      offset: 0,
      deepestOffset: 200,
    });
    expect(reads).toEqual([]);
  });
});
