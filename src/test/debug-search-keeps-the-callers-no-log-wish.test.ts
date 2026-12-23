// @vitest-environment node
/**
 * DEBUG_SEARCH KEEPS THE CALLER'S NO-LOG WISH (lane fix/1122-connector-r2,
 * N6).
 *
 * A ChatGPT caller's searches are never written to the board's demand log
 * (owner decision 2026-10-11). debug_search read the board through the shared
 * keyed context, so its decision, explain and run bodies went without noLog.
 * The board is a stub; no live call.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const KEY = { authorization: "Bearer rb_live_harness_key" };
let m: KeylessMcp;
beforeAll(async () => { m = await bootKeylessMcp(); }, 120_000);
beforeEach(() => {
  m.boardCalls.length = 0;
  m.answers.api_key_check = { data: { is_allowed: true, deny_reason: "", api_key_id: "key-1", key_tier: "builder", rate_limit: 60, rate_used: 1, quota_limit: 1000, quota_used: 1 }, error: null };
  m.board = () => new Response(JSON.stringify({ jobs: [{ id: "greenhouse:acme:1", source: "greenhouse", title: "Nurse" }], total: 1, hasMore: false }), { status: 200 });
});
const debug = async (headers: Record<string, string>) => {
  const r = await m.rpc("tools/call", { name: "debug_search", arguments: { query: "nurse" } }, { ...KEY, ...headers });
  const res = r.result as { isError?: boolean; content: Array<{ text: string }> };
  expect(res.isError, res.content[0].text.slice(0, 300)).not.toBe(true);
};

describe("debug_search", () => {
  it("with a ChatGPT caller, every board body it sends carries noLog", async () => {
    await debug({ "user-agent": "openai-mcp/1.0 (ChatGPT)" });
    expect(m.boardCalls.length).toBeGreaterThanOrEqual(2);
    for (const b of m.boardCalls) expect(b.noLog, JSON.stringify(b).slice(0, 120)).toBe(true);
  });
  it("with any other caller, its first read is logged as before", async () => {
    await debug({});
    expect(m.boardCalls.length).toBeGreaterThanOrEqual(2);
    expect(m.boardCalls.some((b) => b.noLog !== true)).toBe(true);
  });
});
