// @vitest-environment node
/**
 * ONE CONNECTOR CALL LOOKS UP NO MORE THAN IT CAN READ (full debug D6-01, D6-02, D6-03).
 *
 * D6-01 (HIGH). check_jobs_open and get_jobs read every entry of `ids` that is
 * a link or a requisition number through job-board's resolve, ten a board
 * call, BEFORE the list was cut to what the call reads. The list itself had
 * no length bound, so one keyless call with twenty thousand requisition
 * numbers was two thousand board calls, counted once. Now no more refs are
 * looked up than the call can read (get_jobs 10; the open check 50 keyless);
 * the rest are named back as not read, never as unknown.
 *
 * D6-02 (latent while sign-in is off). In a 2025-03-26 batch, a keyed tool
 * with no credential while sign-in is on drew the 401 challenge, and the
 * batch put its body ({"error":"invalid_token"}) in a 200 array: no jsonrpc,
 * no id, no WWW-Authenticate. The 401 is now the batch's answer.
 *
 * D6-03. An initialize NOTIFICATION inside a batch was answered with an
 * error; a notification is never answered.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadEdgeHandler, type EdgeHandler } from "../helpers/edge-harness";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

let handler: EdgeHandler;
let boardBodies: Array<Record<string, unknown>>;
let signInOn = false;

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = { SUPABASE_URL: "https://harness.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service_harness", SUPABASE_ANON_KEY: "anon_harness", MCP_BUCKET_SECRET: "harness-secret" };
  g.Deno = { env: { get: (k: string) => env[k] }, serve: (h: unknown) => { g.__edgeHandler = h; } };
  g.fetch = async (url: string, init: { body?: string } = {}) => {
    const u = String(url);
    if (u.endsWith("/functions/v1/job-board")) {
      const body = JSON.parse(String(init.body ?? "{}")) as Record<string, unknown>;
      boardBodies.push(body);
      if (body.action === "resolve") return new Response(JSON.stringify({ resolved: {} }), { status: 200 });
      if (body.action === "exists") return new Response(JSON.stringify({ open: {}, rowTest: "served" }), { status: 200 });
      return new Response(JSON.stringify({ jobs: [], total: 0 }), { status: 200 });
    }
    if (u.includes("/.well-known/oauth-authorization-server")) {
      return signInOn
        ? new Response(JSON.stringify({ registration_endpoint: "https://x/register", code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"] }), { status: 200 })
        : new Response(JSON.stringify({ error_code: "feature_disabled" }), { status: 404 });
    }
    return new Response("{}", { status: 404 });
  };
  g.__d6Db = {
    rpc: (name: string) => {
      const data = name === "mcp_anon_check_v2"
        ? { allowed: true, refused_by: null, bucket_used: 1, bucket_cap: 100, share_used: 1, share_cap: 4000, overall_used: 1, overall_cap: 20000, minute_used: 1, minute_cap: 15 }
        : null;
      const r = Promise.resolve({ data, error: null });
      return Object.assign(r, { maybeSingle: () => r, single: () => r });
    },
    from: () => ({ insert: () => Promise.resolve({ error: null }) }),
  };
  handler = await loadEdgeHandler("agent-mcp", {
    "https://esm.sh/@supabase/supabase-js@2.45.0": "export class SupabaseClient {} export function createClient() { return globalThis.__d6Db; }",
  });
});
beforeEach(() => { boardBodies = []; });

const post = (body: unknown) => handler(new Request("https://harness.supabase.co/functions/v1/agent-mcp", {
  method: "POST",
  headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9" },
  body: JSON.stringify(body),
}));
const call = async (name: string, args: Record<string, unknown>) => {
  const res = await post({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
  return ((await res.json()) as { result: { structuredContent?: Record<string, unknown> } }).result.structuredContent ?? {};
};
const reqNumbers = (n: number) => Array.from({ length: n }, (_, i) => `R${100000 + i}`);
const resolvedRefs = () => boardBodies.filter((b) => b.action === "resolve").flatMap((b) => b.refs as string[]);

describe("D6-01: the lookups a call sends the board are bounded by what it reads", () => {
  it("a keyless check_jobs_open of 2,000 requisition numbers looks up 50, not 2,000, and names the rest as not checked", async () => {
    const sc = await call("check_jobs_open", { ids: reqNumbers(2000) });
    expect(resolvedRefs().length, "every ref went to the board's resolve").toBeLessThanOrEqual(50);
    expect(boardBodies.filter((b) => b.action === "resolve").length).toBeLessThanOrEqual(5);
    expect((sc.notChecked as string[] | undefined)?.length).toBe(1950);
    expect((sc.unknown as string[] | undefined)?.length ?? 0, "a ref never looked up was called unknown").toBe(50);
  });

  it("get_jobs of 300 requisition numbers looks up 10 and names the other 290 as not fetched", async () => {
    const sc = await call("get_jobs", { ids: reqNumbers(300) });
    expect(resolvedRefs().length).toBeLessThanOrEqual(10);
    expect((sc.notFetched as string[] | undefined)?.length).toBe(290);
    expect((sc.unavailable as unknown[]).length).toBe(10);
  });

  it("plain ids take read slots first: 50 ids and 50 requisition numbers look nothing up keyless", async () => {
    const ids = Array.from({ length: 50 }, (_, i) => `greenhouse:acme:${1000 + i}`);
    const sc = await call("check_jobs_open", { ids: [...ids, ...reqNumbers(50)] });
    expect(resolvedRefs()).toEqual([]);
    expect(sc.checked).toBe(50);
    expect((sc.notChecked as string[]).length).toBe(50);
  });

  it("a short list is looked up whole, as before", async () => {
    await call("check_jobs_open", { ids: reqNumbers(12) });
    expect(resolvedRefs().sort()).toEqual(reqNumbers(12).sort());
  });
});

describe("D6-02 / D6-03: batches", () => {
  it("a batch whose keyed call draws the sign-in challenge answers the 401 with WWW-Authenticate", async () => {
    signInOn = true;
    try {
      const res = await post([
        { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
        { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "key_status", arguments: {} } },
      ]);
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate") ?? "").toMatch(/Bearer/i);
    } finally {
      signInOn = false;
    }
  });

  it("an initialize notification in a batch is not answered", async () => {
    const res = await post([
      { jsonrpc: "2.0", method: "initialize", params: {} },
      { jsonrpc: "2.0", id: 7, method: "ping" },
    ]);
    const body = await res.json() as Array<{ id: unknown }>;
    expect(body.map((m) => m.id)).toEqual([7]);
  });

  it("an initialize request in a batch is still refused under its id", async () => {
    const res = await post([{ jsonrpc: "2.0", id: 3, method: "initialize", params: {} }, { jsonrpc: "2.0", id: 4, method: "ping" }]);
    const body = await res.json() as Array<{ id: unknown; error?: { code: number } }>;
    expect(body[0]).toMatchObject({ id: 3, error: { code: -32600 } });
  });
});
