// @vitest-environment node
/**
 * KEY_STATUS WITH NO KEY SAYS IT IS NEVER COUNTED AGAINST THE KEYLESS
 * ALLOWANCE (lane fix/1122-connector-r2, a6).
 *
 * It answered "never counted" while the call is tallied in mcp_calls_daily as
 * board_stats is: it is never counted against the allowance, and board_stats
 * already says exactly that. The words change; the behaviour does not.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

let m: KeylessMcp;
beforeAll(async () => { m = await bootKeylessMcp(); }, 120_000);
beforeEach(() => { m.rpcs.length = 0; });

const answer = async (name: string) => {
  const r = await m.rpc("tools/call", { name, arguments: {} });
  const res = r.result as { isError?: boolean; content: Array<{ text: string }> };
  expect(res.isError, res.content[0].text.slice(0, 300)).not.toBe(true);
  return JSON.parse(res.content[0].text) as Record<string, unknown>;
};

describe("key_status with no key", () => {
  it("says it is never counted against the keyless allowance, in board_stats' own phrase", async () => {
    const ks = await answer("key_status");
    expect(ks.counted).toBe("key_status with no key is never counted against the keyless allowance.");
    m.board = () => new Response(JSON.stringify({ total: 1, sources: {} }), { status: 200 });
    const bs = await answer("board_stats");
    const phrase = "is never counted against the keyless allowance.";
    expect(String((bs.unkeyed as { note: string }).note).endsWith(phrase)).toBe(true);
    expect(String(ks.counted).endsWith(phrase)).toBe(true);
  });
  it("never reads the allowance, and is still tallied once as cached", async () => {
    await answer("key_status");
    expect(m.rpcs.filter((r) => r.name === "mcp_anon_check_v2")).toEqual([]);
    const counted = m.rpcs.filter((r) => r.name === "mcp_count_call");
    expect(counted.length).toBe(1);
    expect(counted[0].args.p_outcome).toBe("cached");
    expect(counted[0].args.p_tool).toBe("key_status");
  });
});
