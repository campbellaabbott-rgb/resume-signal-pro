// @vitest-environment node
/**
 * A SEARCH THE BOARD COULD NOT FINISH SAYS NARROW IT, AND ONLY WHAT IS KNOWN
 * ABOUT COUNTING (lane fix/1122-connector-r2, L1).
 *
 * Every board failure answered "hit an internal error. Try again shortly."
 * A broad search that ran the board out of time fails the same way again, so
 * a search the board answered 5xx after doing its work now says to narrow it,
 * and, keyless, that the try was counted (nothing gives a 500, 546 or 504
 * back). A board not reached (a fetch failure, 502, 503) says so, and,
 * keyless, that a few a day are given back. A keyed call says nothing about
 * counting. Every board here is a stub.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const NARROW = /narrow it \(more words in query, or location, country, companies or maxAgeDays\)/;
const COUNTED = "This try was counted against the keyless allowance.";
const REACHED = "The job board could not be reached just now";
const GIVEN_BACK = "A failure like this should not count";
const FALLBACK = /hit an internal error\. Try again shortly\./;
const KEY = { authorization: "Bearer rb_live_harness_key" };

let m: KeylessMcp;
let status = 500;
beforeAll(async () => { m = await bootKeylessMcp(); }, 120_000);
beforeEach(() => {
  m.rpcs.length = 0;
  status = 500;
  delete m.answers.api_key_check;
  m.board = () => new Response(JSON.stringify({ error: "Job board temporarily unavailable" }), { status });
});
const keyed = () => {
  m.answers.api_key_check = { data: { is_allowed: true, deny_reason: "", api_key_id: "key-1", key_tier: "free", rate_limit: 60, rate_used: 1, quota_limit: 1000, quota_used: 1 }, error: null };
};
const call = async (name: string, args: Record<string, unknown>, headers: Record<string, string> = {}) => {
  const r = await m.rpc("tools/call", { name, arguments: args }, headers);
  const res = r.result as { isError?: boolean; content: Array<{ text: string }> };
  return { isError: res.isError === true, text: res.content[0].text };
};
const refunds = () => m.rpcs.filter((r) => r.name === "mcp_anon_refund");

describe("keyless", () => {
  it.each([500, 546, 504])("a search the board answered %i says to narrow it, that the try was counted, and gives nothing back", async (s) => {
    status = s;
    const r = await call("search_jobs", { query: "manager" });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(NARROW);
    expect(r.text).toContain(COUNTED);
    expect(r.text).not.toMatch(FALLBACK);
    expect(refunds()).toEqual([]);
  });
  it.each([["search_jobs", { query: "manager" }], ["get_job", { id: "greenhouse:acme:1" }]] as const)("%s on a 503 says the board was not reached and should not count, and one is given back", async (name, args) => {
    status = 503;
    const r = await call(name, args);
    expect(r.isError).toBe(true);
    expect(r.text).toContain(REACHED);
    expect(r.text).toContain(GIVEN_BACK);
    expect(r.text).not.toMatch(NARROW);
    expect(refunds().length).toBe(1);
  });
  it("get_job on a 500 keeps the fallback, with no narrowing advice", async () => {
    const r = await call("get_job", { id: "greenhouse:acme:1" });
    expect(r.text).toMatch(FALLBACK);
    expect(r.text).not.toMatch(NARROW);
  });
  it("get_jobs on a 500 answers as today: the id with reason error, and no narrowing advice", async () => {
    const r = await call("get_jobs", { ids: ["greenhouse:acme:1"] });
    expect(r.text).not.toMatch(NARROW);
    expect(r.text).not.toContain(COUNTED);
    expect(JSON.parse(r.text).unavailable).toEqual([expect.objectContaining({ id: "greenhouse:acme:1", reason: "error" })]);
  });
});

describe("keyed", () => {
  it("a search on a 500 says to narrow it and nothing about counting", async () => {
    keyed();
    const r = await call("search_jobs", { query: "manager" }, KEY);
    expect(r.text).toMatch(NARROW);
    expect(r.text).not.toMatch(/counted|should not count/);
  });
  it("a 503 says the board was not reached and nothing about counting", async () => {
    keyed();
    status = 503;
    const r = await call("search_jobs", { query: "manager" }, KEY);
    expect(r.text).toContain(REACHED);
    expect(r.text).not.toMatch(/counted|should not count|given back/);
  });
});

describe("the source", () => {
  it("the fallback literal still follows both new branches", () => {
    const src = readFileSync(resolve(__dirname, "../../supabase/functions/agent-mcp/index.ts"), "utf8");
    const a = src.indexOf('if (toolName === "search_jobs" && e instanceof BoardHttpError && e.status >= 500)');
    const b = src.indexOf("if (e instanceof BoardTransportError) {", a);
    const c = src.indexOf("tool hit an internal error. Try again shortly.", b);
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
  });
});
