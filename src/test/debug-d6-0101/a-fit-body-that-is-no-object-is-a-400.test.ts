// @vitest-environment node
/**
 * A /v1/fit BODY THAT IS NO OBJECT IS A 400, AND A BOARD OR SCORER THAT DOES
 * NOT ANSWER IS SAID AS ONE (full debug D6-04, D6-05).
 *
 * D6-04. POST /v1/fit with the JSON body null (or 5, or "x") parsed, then
 * body.resumeText threw, and the caller's own mistake answered 500
 * internal_error. D6-05. A board read that threw in /v1/fit reached the same
 * catch-all 500, and a job-fit fetch that timed out did too; /v1/jobs says
 * query_failed for the board, and the documented code for the scorer is 502
 * scorer_unavailable. Neither spends the fit allowance (no scoring happened).

 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadEdgeHandler, type EdgeHandler } from "../helpers/edge-harness";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

let api: EdgeHandler;
let boardFails = false;
let scorerHangs = false;
let rpcs: string[] = [];

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = { SUPABASE_URL: "https://harness.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service_harness_0123456789abcdef0123456789", SUPABASE_ANON_KEY: "anon_harness", RESEND_API_KEY: "re_harness" };
  g.Deno = { env: { get: (k: string) => env[k] }, serve: (fn: unknown) => { g.__edgeHandler = fn; } };
  g.fetch = async (url: string) => {
    const u = String(url);
    if (u.endsWith("/functions/v1/job-board")) {
      if (boardFails) return new Response("upstream", { status: 500 });
      return new Response(JSON.stringify({ jobs: [{ id: "greenhouse:acme:1", source: "greenhouse", token: "acme", company: "Acme", title: "Nurse", applyUrl: "https://x" }] }), { status: 200 });
    }
    if (u.endsWith("/functions/v1/job-fit")) {
      if (scorerHangs) throw new DOMException("The signal has been aborted", "TimeoutError");
      return new Response(JSON.stringify({ fits: { "greenhouse:acme:1": 71 }, matched: {}, missing: {} }), { status: 200 });
    }
    throw new Error(`unexpected fetch ${u}`);
  };
  const empty = { data: [], error: null, count: 0 };
  const chain: unknown = new Proxy({}, {
    get(_t, prop) {
      if (prop === "then") return (ok: (v: unknown) => unknown) => Promise.resolve(empty).then(ok);
      if (prop === "maybeSingle" || prop === "single") return () => Promise.resolve({ data: null, error: null });
      return () => chain;
    },
  });
  g.__d6FitDb = {
    rpc: (name: string) => {
      rpcs.push(name);
      const r = Promise.resolve(
        name === "api_key_check"
          ? { data: { is_allowed: true, deny_reason: "", api_key_id: "key-1", key_tier: "free", rate_limit: 60, rate_used: 1, quota_limit: 1000, quota_used: 1 }, error: null }
          : name === "api_key_fit_allowance" ? { data: [{ fa_user_id: null, fa_confirmed: true, fa_proven: false, fa_used: 1 }], error: null }
          : { data: [], error: null },
      );
      return Object.assign(r, { maybeSingle: () => r });
    },
    from: () => chain,
  };
  api = await loadEdgeHandler("public-api", {
    "https://esm.sh/@supabase/supabase-js@2.45.0": "export function createClient() { return globalThis.__d6FitDb; }",
  });
});
beforeEach(() => { boardFails = false; scorerHangs = false; rpcs = []; });

const fit = (raw: string) => api(new Request("https://harness.supabase.co/functions/v1/public-api/v1/fit", {
  method: "POST",
  headers: { authorization: "Bearer rb_live_harness_key_0123456789", "content-type": "application/json" },
  body: raw,
}));
const RESUME = "Registered nurse with eight years of triage, emergency department care, patient education and charting experience. ".repeat(2);

describe("D6-04: POST /v1/fit with JSON that is no object", () => {
  it.each(["null", "5", "\"x\"", "[]"])("%s is 400 invalid_json, with CORS", async (raw) => {
    const res = await fit(raw);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("invalid_json");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
  });
});

describe("D6-05: an upstream that does not answer", () => {
  it("a board read that fails is 500 query_failed, not internal_error, and gives the fit call back", async () => {
    boardFails = true;
    const res = await fit(JSON.stringify({ resumeText: RESUME, q: "nurse" }));
    expect(res.status).toBe(500);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("query_failed");
    await new Promise((r) => setTimeout(r, 20));
    expect(rpcs).toContain("api_key_fit_unscored");
  });

  it("a scorer that times out is 502 scorer_unavailable", async () => {
    scorerHangs = true;
    const res = await fit(JSON.stringify({ resumeText: RESUME, q: "nurse" }));
    expect(res.status).toBe(502);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("scorer_unavailable");
  });
});
