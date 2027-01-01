// @vitest-environment node
/**
 * A REVOKED KEY IS TOLD THE THREE WAYS A KEY IS RETIRED (lane
 * fix/1122-connector-r2, d9).
 *
 * The words said "a newer key replaced it". Keys are not replaced one for
 * one: a mailbox holds three confirmed keys and a fourth retires the least
 * recently used (migration 20261004100000, c_max_active = 3), a key unused
 * for 30 days is retired, and a free key issued before keys needed a
 * confirmed mailbox (2026-10-04) was retired. Every surface now says the same
 * three.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";
import { RecordingDb, callApi, loadPublicApi, useDb } from "./helpers/public-api-harness";
import type { EdgeHandler } from "./helpers/edge-harness";
import { MCP_TROUBLESHOOTING } from "@/config/mcp-tools";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const FN = resolve(__dirname, "../../supabase/functions");
const THREE = (s: string) => {
  expect(s).toMatch(/fourth key confirmed for the same mailbox/);
  expect(s).toMatch(/least recently used of (its )?three/);
  expect(s).toMatch(/unused for 30 days/);
  expect(s).toMatch(/confirmed (email|mailbox)/);
  expect(s).not.toMatch(/newer key replaced it/i);
};
const REVOKED = { is_allowed: false, deny_reason: "revoked", api_key_id: "key-1", key_tier: "free", rate_limit: 60, rate_used: 0, quota_limit: 1000, quota_used: 0 };

describe("/v1", () => {
  let handler: EdgeHandler;
  let apiGlobals: { Deno: unknown; fetch: unknown };
  beforeAll(async () => {
    ({ handler } = await loadPublicApi(() => new Response("{}", { status: 404 })));
    const g = globalThis as Record<string, unknown>;
    apiGlobals = { Deno: g.Deno, fetch: g.fetch };
  }, 120_000);
  beforeEach(() => {
    Object.assign(globalThis as Record<string, unknown>, apiGlobals);
    const db = new RecordingDb();
    db.rpcs.api_key_check = () => ({ data: REVOKED, error: null });
    useDb(db);
  });
  it("the router's message keeps its prefix and names the three", async () => {
    const r = await callApi(handler, "/v1/jobs?q=nurse");
    expect(r.status).toBe(403);
    const msg = (r.body.error as { code: string; message: string }).message;
    expect((r.body.error as { code: string }).code).toBe("key_revoked");
    expect(msg.startsWith("This key has been revoked. Get a new one at")).toBe(true);
    THREE(msg);
  });
  it("the openapi document's key_revoked says the same three", async () => {
    const r = await callApi(handler, "/v1/openapi.json", { auth: false });
    const text = JSON.stringify(r.body);
    const at = text.indexOf("The key was revoked:");
    expect(at).toBeGreaterThan(-1);
    THREE(text.slice(at, at + 400));
  });
});

describe("the connector", () => {
  let m: KeylessMcp;
  beforeAll(async () => { m = await bootKeylessMcp(); }, 120_000);
  beforeEach(() => { m.answers.api_key_check = { data: REVOKED, error: null }; });
  const text = async (name: string) => {
    const r = await m.rpc("tools/call", { name, arguments: name === "search_jobs" ? { query: "nurse" } : {} }, { authorization: "Bearer rb_live_harness_key" });
    return (r.result as { content: Array<{ text: string }> }).content[0].text;
  };
  it("key_status with a revoked key says the three (KEY_REFUSALS)", async () => {
    THREE(await text("key_status"));
  });
  it("a keyless tool run without the revoked key says the three (REVOKED_KEY_NOTE)", async () => {
    const t = await text("search_jobs");
    expect(t).toMatch(/The key sent has been revoked/);
    THREE(t.slice(t.indexOf("The key sent has been revoked")));
  });
});

describe("the mirror and every source", () => {
  it("the troubleshooting row says the three", () => {
    const row = MCP_TROUBLESHOOTING.find((r) => r.id === "key-revoked")!;
    THREE(row.why);
  });
  it("no surface says a newer key replaced it", () => {
    for (const f of ["agent-mcp/index.ts", "public-api/index.ts", "public-api/openapi.ts"]) {
      expect(readFileSync(resolve(FN, f), "utf8"), f).not.toMatch(/newer key replaced it/i);
    }
    expect(readFileSync(resolve(__dirname, "../config/mcp-tools.ts"), "utf8")).not.toMatch(/newer key replaced it/i);
  });
});
