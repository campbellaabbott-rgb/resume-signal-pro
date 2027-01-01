// @vitest-environment node
// AN UNKNOWN TOOL NAMES ONLY THE TOOLS THE CALLER WAS LISTED (2026-12-22, fix/1222-mcp).
//
// Live on agent-mcp.2026-12-21.1: a keyless tools/call of "nonsense_tool" answered "This server's tools are:
// ... fit_resume, ... key_status, ..." while that caller's tools/list showed neither. An AI told of a tool it
// cannot see calls it next and is refused again. The list now follows tools/list's own rule.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

let m: KeylessMcp;
beforeAll(async () => { m = await bootKeylessMcp(); }, 120_000);

describe("a keyless caller's unknown tool", () => {
  it("lists exactly the names tools/list gave that caller", async () => {
    const listed = ((await m.rpc("tools/list")).result as { tools: Array<{ name: string }> }).tools.map((t) => t.name);
    expect(listed).not.toContain("fit_resume");
    const err = (await m.rpc("tools/call", { name: "nonsense_tool", arguments: {} })).error as { code: number; message: string };
    expect(err.code).toBe(-32602);
    const named = /This server's tools are: ([^.]+)\./.exec(err.message)?.[1].split(", ") ?? [];
    expect(new Set(named)).toEqual(new Set(listed));
    expect(err.message).not.toMatch(/fit_resume|key_status|debug_search/);
  });

  it("still reads a misspelt keyed tool as the tool it means", async () => {
    const r = await m.rpc("tools/call", { name: "fitResume", arguments: {} });
    expect(JSON.stringify(r)).not.toMatch(/unknown tool/);
  });
});
