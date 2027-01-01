// @vitest-environment node
/**
 * A CLIENT THAT SETS A LOG LEVEL IS ANSWERED, NOT REFUSED (owner, 2026-12-08:
 * "fix all the mcp errors you found"). Live 2026-12-08: logging/setLevel
 * answered -32601. Held here: it answers an empty result, ping and it are in
 * the supported list a refusal prints, and an unknown method still refuses.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

let m: KeylessMcp;
beforeAll(async () => { m = await bootKeylessMcp(); }, 120_000);

describe("logging/setLevel", () => {
  it("answers an empty result", async () => {
    const r = await m.rpc("logging/setLevel", { level: "info" });
    expect(r.error).toBeUndefined();
    expect(r.result).toEqual({});
  });
  it("an unknown method still refuses, naming ping and logging/setLevel among the supported", async () => {
    const r = await m.rpc("foo/bar", {});
    const msg = String((r.error as { message?: string })?.message);
    expect((r.error as { code?: number }).code).toBe(-32601);
    expect(msg).toContain("ping");
    expect(msg).toContain("logging/setLevel");
  });
});
