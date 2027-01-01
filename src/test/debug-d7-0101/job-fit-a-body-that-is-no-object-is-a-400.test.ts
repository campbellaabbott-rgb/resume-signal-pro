// @vitest-environment node
/**
 * JOB-FIT: A BODY THAT IS NO OBJECT IS A 400 THE PAGE CAN READ (D7-05).
 *
 * JSON null parses without error, and the next line read body.action OUTSIDE
 * the handler's try: a TypeError, so Deno answered its own bare 500 with no
 * CORS headers and the caller could not even read why. null is the regression
 * case; a number, an array and a string already answered 400 and are guards.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { loadEdgeHandler, type EdgeHandler } from "../helpers/edge-harness";

let jobFit: EdgeHandler;

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  g.Deno = { env: { get: () => undefined }, serve: (h: unknown) => { g.__edgeHandler = h; } };
  jobFit = await loadEdgeHandler("job-fit", { "https://esm.sh/@supabase/supabase-js@2.45.0": "export const createClient = () => ({});" });
}, 60_000);

const post = async (raw: string) => {
  try {
    const res = await jobFit(new Request("https://h.supabase.co/functions/v1/job-fit", { method: "POST", headers: { "content-type": "application/json" }, body: raw }));
    return { status: res.status, cors: res.headers.get("access-control-allow-origin") };
  } catch (e) {
    return { status: 500, cors: null, threw: String(e) };
  }
};

describe("job-fit with a body that is no JSON object", () => {
  for (const raw of ["null", "7", "[]", '"fit-terms"']) {
    it(`${raw}: 400 with CORS, not a throw`, async () => {
      const r = await post(raw);
      expect(r.status, JSON.stringify(r)).toBe(400);
      expect(r.cors).toBe("*");
    });
  }
  it("a real request is unchanged: a short résumé is still its own 400", async () => {
    const r = await post(JSON.stringify({ action: "fit-terms", resumeText: "too short" }));
    expect(r.status).toBe(400);
  });
});
