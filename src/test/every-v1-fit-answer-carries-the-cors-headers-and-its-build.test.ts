// @vitest-environment node
/**
 * EVERY /v1/fit ANSWER CARRIES THE CORS HEADERS AND ITS BUILD (lane
 * fix/1122-connector-r2, N1).
 *
 * The no-occupation answer and the success answer were built with a bare
 * Response, so a browser page that passed the preflight could not read the
 * answer it was counted for, and neither said which build answered it.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ALLOWED, RecordingDb, callApi, loadPublicApi, useDb } from "./helpers/public-api-harness";
import type { EdgeHandler } from "./helpers/edge-harness";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const CV = "Registered nurse with eight years on acute medical wards, IV therapy, patient assessment and discharge planning. ".repeat(3);
const NO_OCCUPATION = "zzq qqz xqz zqx ".repeat(10);
let handler: EdgeHandler;
beforeAll(async () => {
  ({ handler } = await loadPublicApi((f) => {
    if (f.url.endsWith("/functions/v1/job-board")) return new Response(JSON.stringify({ jobs: [{ id: "greenhouse:acme:1", source: "greenhouse", title: "Nurse" }], total: 1, hasMore: false }), { status: 200 });
    if (f.url.endsWith("/functions/v1/job-fit")) return new Response(JSON.stringify({ fits: { "greenhouse:acme:1": 70 }, matched: {}, missing: {} }), { status: 200 });
    return new Response("{}", { status: 404 });
  }));
}, 120_000);
beforeEach(() => {
  const db = new RecordingDb();
  db.rpcs.api_key_check = () => ({ data: { ...ALLOWED, key_tier: "builder" }, error: null });
  db.rpcs.v1_withheld_company_tokens = () => ({ data: [], error: null });
  db.rpcs.api_key_fit_allowance = () => ({ data: [{ fa_user_id: null, fa_confirmed: true, fa_proven: false, fa_used: 3 }], error: null });
  db.rpcs.api_key_fit_unscored = () => ({ data: true, error: null });
  useDb(db);
});
const carries = (h: Headers) => {
  expect(h.get("access-control-allow-origin")).toBe("*");
  expect(h.get("access-control-expose-headers")).toMatch(/X-Api-Version/);
  expect(h.get("x-fn-build")).toMatch(/^public-api\.\d{4}-\d{2}-\d{2}\.\d+$/);
};

describe("POST /v1/fit", () => {
  it("the no-occupation answer carries CORS, the exposed headers and the build", async () => {
    const r = await callApi(handler, "/v1/fit", { method: "POST", body: { resumeText: NO_OCCUPATION } });
    expect(r.status).toBe(200);
    expect(r.body.query).toBeNull();
    carries(r.headers);
  });
  it("the success answer carries them too", async () => {
    const r = await callApi(handler, "/v1/fit", { method: "POST", body: { resumeText: CV, q: "nurse" } });
    expect(r.status, JSON.stringify(r.body).slice(0, 200)).toBe(200);
    expect(Array.isArray(r.body.data)).toBe(true);
    carries(r.headers);
  });
});
