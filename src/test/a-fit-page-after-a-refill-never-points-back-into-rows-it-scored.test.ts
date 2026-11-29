// @vitest-environment node
/**
 * A FIT PAGE AFTER A REFILL NEVER POINTS BACK INTO ROWS IT SCORED (lane
 * fix/1122-connector-r2, a4).
 *
 * fit_resume refills past withheld rows as search_jobs does, but answered the
 * FIRST read's paging: after a refill its nextOffset pointed back into rows
 * the refill had already scored, and on a last page it named a next page that
 * does not exist. The scorer is a stub: no model call.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const KEY = { authorization: "Bearer rb_live_harness_key" };
const CV = "Registered nurse with eight years on acute medical wards, IV therapy, patient assessment and discharge planning. ".repeat(3);
const SR_AT = new Set([2, 9, 14]);
const row = (i: number) => SR_AT.has(i)
  ? { id: `smartrecruiters:acme:${i}`, source: "smartrecruiters", title: `Nurse ${i}` }
  : { id: `greenhouse:acme:${i}`, source: "greenhouse", title: `Nurse ${i}` };
const span = (from: number, n: number) => Array.from({ length: n }, (_, i) => row(from + i));

let m: KeylessMcp;
let scored: string[][] = [];
beforeAll(async () => {
  m = await bootKeylessMcp();
  const inner = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (String(url).endsWith("/functions/v1/job-fit")) {
      const ids = (JSON.parse(String(init?.body ?? "{}")) as { ids: string[] }).ids;
      scored.push(ids);
      return new Response(JSON.stringify({ fits: Object.fromEntries(ids.map((id) => [id, 60])), matched: {}, missing: {} }), { status: 200 });
    }
    return inner(url, init);
  }) as typeof fetch;
}, 120_000);
beforeEach(() => {
  m.boardCalls.length = 0;
  scored = [];
  m.answers.api_key_check = { data: { is_allowed: true, deny_reason: "", api_key_id: "key-1", key_tier: "builder", rate_limit: 60, rate_used: 1, quota_limit: 1000, quota_used: 1 }, error: null };
});
const fit = async (args: Record<string, unknown> = {}) => {
  const r = await m.rpc("tools/call", { name: "fit_resume", arguments: { resumeText: CV, query: "nurse", ...args } }, KEY);
  const res = r.result as { isError?: boolean; content: Array<{ text: string }> };
  expect(res.isError, res.content[0].text.slice(0, 300)).not.toBe(true);
  return JSON.parse(res.content[0].text) as Record<string, unknown>;
};

describe("fit_resume pages after a refill", () => {
  it("a first read with 3 SmartRecruiters rows and a refill with hasMore false and no nextOffset: no nextOffset", async () => {
    m.board = (b) => Number(b.offset ?? 0) === 0
      ? new Response(JSON.stringify({ jobs: span(0, 20), total: 23, hasMore: true, nextOffset: 20 }), { status: 200 })
      : new Response(JSON.stringify({ jobs: span(20, 3), total: 23, hasMore: false }), { status: 200 });
    const out = await fit();
    expect(m.boardCalls.length).toBe(2);
    expect((out.jobs as unknown[]).length).toBe(20);
    expect(out.hasMore).toBe(false);
    expect(out).not.toHaveProperty("nextOffset");
  });

  it("a refill that says more exists: the next page starts after the refill, never at the first read's 20", async () => {
    m.board = (b) => Number(b.offset ?? 0) === 0
      ? new Response(JSON.stringify({ jobs: span(0, 20), total: 100, hasMore: true, nextOffset: 20 }), { status: 200 })
      : new Response(JSON.stringify({ jobs: span(Number(b.offset), Number(b.limit)), total: 100, hasMore: true, nextOffset: Number(b.offset) + Number(b.limit) }), { status: 200 });
    const out = await fit();
    expect(out.hasMore).toBe(true);
    expect(out.nextOffset).toBe(23);
    const ids = (out.jobs as Array<{ id: string }>).map((j) => j.id);
    expect(ids).toContain("greenhouse:acme:22");
    expect(scored[0]).toEqual(ids);
  });

  it("a refill that answers more rows than asked: the next page starts right after the last row scored", async () => {
    m.board = (b) => Number(b.offset ?? 0) === 0
      ? new Response(JSON.stringify({ jobs: span(0, 20), total: 100, hasMore: true, nextOffset: 20 }), { status: 200 })
      : new Response(JSON.stringify({ jobs: span(20, 8), total: 100, hasMore: true, nextOffset: 28 }), { status: 200 });
    const out = await fit();
    const ids = (out.jobs as Array<{ id: string }>).map((j) => j.id);
    expect(ids.length).toBe(20);
    expect(ids.at(-1)).toBe("greenhouse:acme:22");
    expect(out.nextOffset).toBe(23);
    expect(out.hasMore).toBe(true);
  });

  it("with nothing withheld the board's own paging is kept, as before", async () => {
    SR_AT.clear();
    try {
      m.board = () => new Response(JSON.stringify({ jobs: span(0, 20), total: 100, hasMore: true, nextOffset: 20 }), { status: 200 });
      const out = await fit();
      expect(m.boardCalls.length).toBe(1);
      expect(out.nextOffset).toBe(20);
    } finally {
      [2, 9, 14].forEach((i) => SR_AT.add(i));
    }
  });
});
