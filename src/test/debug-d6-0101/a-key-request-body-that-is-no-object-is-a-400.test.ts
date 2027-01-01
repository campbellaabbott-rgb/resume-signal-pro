// @vitest-environment node
/**
 * A KEY REQUEST WHOSE BODY IS NO OBJECT IS A 400 WITH CORS (full debug D6-06).
 * api-key-request read body.action off a null body outside any try,
 * so the runtime answered a bare 500 with no CORS headers.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "../helpers/edge-harness";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

let keys: EdgeHandler;

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = { SUPABASE_URL: "https://harness.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service_harness_0123456789abcdef0123456789", RESEND_API_KEY: "re_harness" };
  g.Deno = { env: { get: (k: string) => env[k] }, serve: (fn: unknown) => { g.__edgeHandler = fn; } };
  g.fetch = async (url: string) => { throw new Error(`unexpected fetch ${url}`); };
  g.__klDb = new FakeDb();
  keys = await loadEdgeHandler("api-key-request", {
    "https://esm.sh/@supabase/supabase-js@2.45.0": "export const createClient = () => globalThis.__klDb;",
  });
});

describe("D6-06: api-key-request with JSON that is no object", () => {
  it.each(["null", "7", "[]"])("%s is 400 bad_json with CORS", async (raw) => {
    const res = await keys(new Request("https://harness.supabase.co/functions/v1/api-key-request", {
      method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "198.51.100.30" }, body: raw,
    }));
    expect(res.status).toBe(400);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("bad_json");
  });
});
