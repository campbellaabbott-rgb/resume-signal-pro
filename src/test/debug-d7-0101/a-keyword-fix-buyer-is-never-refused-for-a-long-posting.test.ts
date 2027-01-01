// @vitest-environment node
//
// Node, not jsdom: the handlers are bundled with esbuild (helpers/edge-harness.ts).
/**
 * A KEYWORD FIX BUYER IS NEVER REFUSED FOR THE LENGTH OF THE JOB (D7-04).
 *
 * store_temp_resume keeps a posting of up to 50,000 characters, and the
 * webhook, the retry sweep and verify-product-purchase hand that posting to
 * generate-keyword-fix whole. The generator refused anything past 20,000 with
 * a 400, so a paid Keyword Fix whose posting was long failed on EVERY attempt
 * ("Generation failed: 400") and never delivered. The other paid writers cut
 * the posting to the cap instead; so does this one now. The résumé cap still
 * refuses, and a body that is no JSON object is a 400, never the catch-all 500
 * (D7-06).
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "../helpers/edge-harness";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 180_000 });

const SERVE = "export function serve(h) { globalThis.__edgeHandler = h; }";
const CLIENT =
  "export function createClient() { const db = globalThis.__d7Db; return { rpc: (n, a) => db.rpc(n, a), from: (t) => db.from(t), auth: { getUser: async () => ({ data: { user: null }, error: null }) } }; }";
const STUBS: Record<string, string> = {
  "https://deno.land/std@0.190.0/http/server.ts": SERVE,
  "https://esm.sh/@supabase/supabase-js@2": CLIENT,
};

const RESUME = "Jane Doe -- Senior software engineer with ten years of TypeScript, Postgres and payments work. Led a team of five. ".repeat(3);
const SERVICE_KEY = "service-role-harness-key-0123456789abcdef";
const GOOD = JSON.stringify({ overallScore: 71, missingKeywords: [{ keyword: "Kafka", importance: "high", category: "tools", suggestion: "Name it." }] });

let handler: EdgeHandler;
let db: FakeDb;
let aiBodies: Array<Record<string, unknown>>;

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = {
    SUPABASE_URL: "https://harness.supabase.co",
    SUPABASE_ANON_KEY: "anon_harness",
    SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
    LOVABLE_API_KEY: "lovable_harness",
  };
  g.Deno = { env: { get: (k: string) => env[k] }, serve: (h: unknown) => { g.__edgeHandler = h; } };
  g.EdgeRuntime = { waitUntil: () => undefined };
  g.fetch = async (url: string, init?: { body?: string }) => {
    if (String(url).includes("ai.gateway.lovable.dev")) {
      aiBodies.push(JSON.parse(String(init?.body ?? "{}")));
      return new Response(JSON.stringify({ choices: [{ message: { content: GOOD } }] }), { status: 200 });
    }
    return new Response("{}", { status: 200 });
  };
  handler = await loadEdgeHandler("generate-keyword-fix", STUBS);
}, 180_000);

beforeEach(() => {
  db = new FakeDb({ used_stripe_sessions: ["session_id"] });
  db.rows("used_stripe_sessions").push({ session_id: "cs_fix", product_type: "basic_keyword_fix" });
  db.rpcs.check_rate_limit = () => ({ data: true, error: null });
  (globalThis as Record<string, unknown>).__d7Db = db;
  aiBodies = [];
});

async function call(raw: string, bearer = SERVICE_KEY) {
  const res = await handler(new Request("https://harness.supabase.co/functions/v1/generate-keyword-fix", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${bearer}`, apikey: bearer, "cf-connecting-ip": "198.51.100.7" },
    body: raw,
  }));
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  try { parsed = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, body: parsed, cors: res.headers.get("access-control-allow-origin") };
}

const promptOf = (b: Record<string, unknown>) => JSON.stringify(b.messages ?? "");

describe("generate-keyword-fix and a stored posting past 20,000 characters", () => {
  it("the webhook's delivery reaches the model with the posting cut to the cap, and delivers", async () => {
    const posting = "We hire engineers to own checkout end to end. ".repeat(700) + "TAIL_MARKER_PAST_THE_CAP";
    expect(posting.length).toBeGreaterThan(30_000);
    const r = await call(JSON.stringify({ resumeText: RESUME, jobDescription: posting, jobTitle: "Engineer", sessionId: "cs_fix" }));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.success).toBe(true);
    expect(aiBodies.length).toBe(1);
    const prompt = promptOf(aiBodies[0]);
    expect(prompt).toContain("We hire engineers to own checkout");
    expect(prompt).not.toContain("TAIL_MARKER_PAST_THE_CAP");
  });

  it("a résumé past its cap is still refused before the model", async () => {
    const r = await call(JSON.stringify({ resumeText: "x ".repeat(26_000), jobDescription: "Engineer", sessionId: "cs_fix" }));
    expect(r.status).toBe(400);
    expect(aiBodies).toEqual([]);
  });
});

describe("generate-keyword-fix and a body that is no JSON object", () => {
  for (const raw of ["null", "5", "[]", "not json"]) {
    it(`${raw} is a 400 with CORS, before the model`, async () => {
      const r = await call(raw);
      expect(r.status).toBe(400);
      expect(r.cors).toBe("*");
      expect(aiBodies).toEqual([]);
    });
  }
});
