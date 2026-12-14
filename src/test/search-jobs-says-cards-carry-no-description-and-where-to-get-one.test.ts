// @vitest-environment node
/**
 * SEARCH_JOBS SAYS CARDS CARRY NO DESCRIPTION, AND WHERE TO GET ONE (lane
 * fix/1122-connector-r2, d5 / AD-23, d6 and d11).
 *
 * An agent read the slim cards as the whole posting and judged fit on a
 * title. The description now says where the text is, with get_jobs' own cap;
 * the two description cuts are named once (get_job's call site still spells its number, held equal); and feedFreshness, on every
 * search answer since round 1, is declared. Every listing stays under its
 * budget: 25,000 bytes, and 27,500 (26,500 before make_job_board_widget) for the keyed listing since
 * create_job_alert (agent-mcp.2026-12-12.1) was added to a listing with 2
 * bytes left (the-connector-lists-only-what-its-caller-can-call).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { bootKeylessMcp, CHATGPT_ADDRESS, type KeylessMcp } from "./helpers/keyless-mcp";
import type { EdgeHandler } from "./helpers/edge-harness";
import { MCP_GET_JOBS_MAX, MCP_TOOLS } from "@/config/mcp-tools";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const SRC = readFileSync(resolve(__dirname, "../../supabase/functions/agent-mcp/index.ts"), "utf8");
const GET_JOBS_MAX = Number(/^const GET_JOBS_MAX = (\d+);$/m.exec(SRC)?.[1]);
const SENTENCE = `Cards carry no description: get_job returns one whole, and get_jobs returns up to ${GET_JOBS_MAX}.`;
type Tool = { name: string; description: string; outputSchema?: { properties: Record<string, { type?: string; required?: string[]; properties?: Record<string, unknown> }>; required?: string[] } };

let m: KeylessMcp;
let handler: EdgeHandler;
beforeAll(async () => {
  m = await bootKeylessMcp();
  handler = (globalThis as Record<string, unknown>).__edgeHandler as EdgeHandler;
  m.answers.api_key_check = { data: { is_allowed: true, deny_reason: "", api_key_id: "key-1", key_tier: "free", rate_limit: 60, rate_used: 1, quota_limit: 1000, quota_used: 1 }, error: null };
}, 120_000);
const list = async (headers: Record<string, string> = {}) => {
  const res = await handler(new Request("https://harness.supabase.co/functions/v1/agent-mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "x-forwarded-for": "203.0.113.7", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  }));
  const text = await res.text();
  return { tools: (JSON.parse(text) as { result: { tools: Tool[] } }).result.tools, bytes: Buffer.byteLength(text) };
};
const LISTINGS: Array<[string, Record<string, string>]> = [
  ["keyless", {}],
  ["keyed", { authorization: "Bearer rb_live_harness_key" }],
  ["ChatGPT", { "x-forwarded-for": CHATGPT_ADDRESS, "user-agent": "openai-mcp/1.0 (ChatGPT)" }],
];

describe("search_jobs says where a description is", () => {
  it("get_jobs' cap is 10 in the server and the mirror", () => {
    expect(GET_JOBS_MAX).toBe(10);
    expect(MCP_GET_JOBS_MAX).toBe(GET_JOBS_MAX);
  });
  it.each(LISTINGS)("the %s listing's search_jobs description ends with the sentence, and the listing stays under its byte budget", async (w, headers) => {
    const { tools, bytes } = await list(headers);
    const search = tools.find((t) => t.name === "search_jobs")!;
    expect(search.description.endsWith(SENTENCE)).toBe(true);
    expect(bytes).toBeLessThanOrEqual(w === "keyed" ? 27_500 : 25_000);
  });
  it("the mirror's search_jobs body ends with the same sentence, built from its own constant", () => {
    const body = MCP_TOOLS.find((t) => t.name === "search_jobs")!.body;
    expect(body.endsWith(SENTENCE)).toBe(true);
    expect(readFileSync(resolve(__dirname, "../config/mcp-tools.ts"), "utf8")).toContain("get_jobs returns up to ${MCP_GET_JOBS_MAX}.");
  });
  it("the sentence is built from GET_JOBS_MAX, never spelt", () => {
    expect(SRC).toContain("`Cards carry no description: get_job returns one whole, and get_jobs returns up to ${GET_JOBS_MAX}.`");
    expect(SRC).not.toContain("get_jobs returns up to 10.");
  });
  it("key_status keeps required ['key'], and no nested object requires a field", async () => {
    const ks = (await list(LISTINGS[1][1])).tools.find((t) => t.name === "key_status")!;
    expect(ks.outputSchema?.required).toEqual(["key"]);
    for (const [name, p] of Object.entries(ks.outputSchema?.properties ?? {})) expect(p.required, name).toBeUndefined();
  });
});

describe("the two description cuts are named constants get_job and get_jobs use", () => {
  it("both names are declared once", () => {
    expect(SRC.match(/^const GET_JOBS_DESCRIPTION_CUT = 8_000;$/gm)?.length).toBe(1);
    expect(SRC.match(/^const GET_JOB_DESCRIPTION_CUT = 24_000;$/gm)?.length).toBe(1);
  });
  it("get_jobs' call site uses its constant, and get_job's spelt cut equals its constant", () => {
    // runGetJob's call site keeps its number: a guard another claim holds
    // (an-agent-could-not-ask-what-its-own-key-could-do) pins it there.
    expect(SRC).toMatch(/includeDescription \? GET_JOBS_DESCRIPTION_CUT : 0,/);
    const spelt = /detailOf\(id, ([\d_]+), "\\n\[truncated\]", ctx\)/.exec(SRC)?.[1];
    expect(Number(spelt?.replace(/_/g, ""))).toBe(Number(/^const GET_JOB_DESCRIPTION_CUT = ([\d_]+);$/m.exec(SRC)?.[1].replace(/_/g, "")));
    const calls = [...SRC.matchAll(/await detailOf\(([\s\S]*?)\);/g)].map((x) => x[1]);
    expect(calls.length).toBe(2);
  });
  it("get_job's description field is worded from the constant and renders 24,000", () => {
    // The listing carries output schemas as shapes only, so the words are read where TOOLS declares them.
    expect(SRC).toContain('description: { type: "string", description: `The posting\'s full text, cut at ${GET_JOB_DESCRIPTION_CUT.toLocaleString("en-US")} characters with a [truncated] marker.` }');
    expect((24_000).toLocaleString("en-US")).toBe("24,000");
    expect(SRC).not.toContain("cut at 24,000 characters");
  });
});

describe("search_jobs declares feedFreshness", () => {
  it.each(LISTINGS)("in the %s listing: an object, not required", async (_w, headers) => {
    const search = (await list(headers)).tools.find((t) => t.name === "search_jobs")!;
    expect(search.outputSchema?.properties.feedFreshness?.type).toBe("object");
    expect(search.outputSchema?.required ?? []).not.toContain("feedFreshness");
  });
});
