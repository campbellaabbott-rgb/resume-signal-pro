// @vitest-environment node
/**
 * A FIT ANSWER SAYS BACK HOW IT READ THE COUNTRY (lane fix/1122-connector-r2,
 * L2).
 *
 * POST /v1/fit read country "Ireland" as IE since round 1 and said nothing;
 * /v1/jobs says it in disclosures.countryRead. The fit answer now carries the
 * same disclosures, with the board's own ignoredFilters and droppedTerms. The
 * scorer is a stub: no model call.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ALLOWED, RecordingDb, callApi, loadPublicApi, useDb } from "./helpers/public-api-harness";
import type { EdgeHandler } from "./helpers/edge-harness";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const CV = "Registered nurse with eight years on acute medical wards, IV therapy, patient assessment and discharge planning. ".repeat(3);
let handler: EdgeHandler;
let board: Record<string, unknown> = {};
beforeAll(async () => {
  ({ handler } = await loadPublicApi((f) => {
    if (f.url.endsWith("/functions/v1/job-board")) {
      return new Response(JSON.stringify({ jobs: [{ id: "greenhouse:acme:1", source: "greenhouse", title: "Nurse", company: "Acme", token: "acme" }], total: 1, hasMore: false, ...board }), { status: 200 });
    }
    if (f.url.endsWith("/functions/v1/job-fit")) return new Response(JSON.stringify({ fits: { "greenhouse:acme:1": 70 }, matched: {}, missing: {} }), { status: 200 });
    return new Response("{}", { status: 404 });
  }));
}, 120_000);
beforeEach(() => {
  board = {};
  const db = new RecordingDb();
  db.rpcs.api_key_check = () => ({ data: { ...ALLOWED, key_tier: "builder" }, error: null });
  db.rpcs.v1_withheld_company_tokens = () => ({ data: [], error: null });
  db.rpcs.api_key_fit_allowance = () => ({ data: [{ fa_user_id: null, fa_confirmed: true, fa_proven: false, fa_used: 3 }], error: null });
  db.rpcs.api_key_fit_unscored = () => ({ data: true, error: null });
  useDb(db);
});
const fit = (body: Record<string, unknown>) => callApi(handler, "/v1/fit", { method: "POST", body: { resumeText: CV, q: "nurse", ...body } });

describe("POST /v1/fit's disclosures", () => {
  it("country 'Ireland' is said back as IE in disclosures.countryRead", async () => {
    const r = await fit({ country: "Ireland" });
    expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBe(200);
    expect((r.body.disclosures as Record<string, unknown>).countryRead).toEqual({ read: { Ireland: "IE" } });
  });
  it("the board's ignoredFilters and droppedTerms are echoed", async () => {
    board = { ignoredFilters: ["remote"], droppedTerms: ["urgent"] };
    const r = await fit({ country: "IE" });
    const d = r.body.disclosures as Record<string, unknown>;
    expect(d.ignoredFilters).toEqual(["remote"]);
    expect(d.droppedTerms).toEqual(["urgent"]);
    expect(d).not.toHaveProperty("countryRead");
  });
  it("names the withheld hiring systems, and an answer with nothing to say back says only that", async () => {
    const r = await fit({});
    const d = r.body.disclosures as Record<string, { sources: string[] }>;
    expect(Object.keys(d)).toEqual(["excludedSources"]);
    expect(d.excludedSources.sources).toEqual(["smartrecruiters"]);
  });
});
