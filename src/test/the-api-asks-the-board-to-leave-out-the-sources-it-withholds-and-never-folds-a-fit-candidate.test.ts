// @vitest-environment node
/**
 * THE /v1 BOARD BODIES ASK THE BOARD TO LEAVE OUT THE WITHHELD SOURCE, AND A
 * FIT CANDIDATE READ NEVER FOLDS POSTINGS (lane fix/1122-connector-r2, a2 and
 * N5).
 *
 * Round 1's commit said every board body carried excludeSources; no /v1 body
 * did, and /v1/fit sent no groupSimilar, so the board folded an employer's
 * same-title postings into one card and fit scored different candidates from
 * /v1/jobs. The board ignores excludeSources until it reads it; rows are still
 * dropped after the read either way.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ALLOWED, RecordingDb, callApi, loadPublicApi, useDb, type Fetched } from "./helpers/public-api-harness";
import type { EdgeHandler } from "./helpers/edge-harness";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const CV = "Registered nurse with eight years on acute medical wards, IV therapy, patient assessment and discharge planning. ".repeat(3);
const WITHHELD_CLAUSE = /Postings from the withheld hiring systems/;
let handler: EdgeHandler;
let fetched: Fetched[];
let echo = false;
let db: RecordingDb;

beforeAll(async () => {
  ({ handler, fetched } = await loadPublicApi((f) => {
    if (f.url.endsWith("/functions/v1/job-board")) {
      return new Response(JSON.stringify({
        jobs: [{ id: "greenhouse:acme:1", source: "greenhouse", title: "Nurse", company: "Acme", token: "acme", applyUrl: "https://boards.greenhouse.io/acme/jobs/1" }],
        total: 1, hasMore: false,
        ...(echo ? { excludedSources: ["smartrecruiters"] } : {}),
      }), { status: 200 });
    }
    if (f.url.endsWith("/functions/v1/job-fit")) return new Response(JSON.stringify({ fits: { "greenhouse:acme:1": 70 }, matched: {}, missing: {} }), { status: 200 });
    return new Response("{}", { status: 404 });
  }));
}, 120_000);
beforeEach(() => {
  fetched.length = 0;
  echo = false;
  db = new RecordingDb();
  db.rpcs.api_key_check = () => ({ data: { ...ALLOWED, key_tier: "builder" }, error: null });
  db.rpcs.v1_withheld_company_tokens = () => ({ data: [], error: null });
  db.rpcs.api_key_fit_allowance = () => ({ data: [{ fa_user_id: null, fa_confirmed: true, fa_proven: false, fa_used: 3 }], error: null });
  db.rpcs.api_key_fit_unscored = () => ({ data: true, error: null });
  useDb(db);
});
const boardBodies = () => fetched.filter((f) => f.url.endsWith("/functions/v1/job-board")).map((f) => f.body as Record<string, unknown>);

describe("the bodies /v1 sends the board", () => {
  it("engine=ranked asks the board to leave out smartrecruiters", async () => {
    const r = await callApi(handler, "/v1/jobs?engine=ranked&q=nurse");
    expect(r.status, JSON.stringify(r.body).slice(0, 200)).toBe(200);
    const [body] = boardBodies();
    expect(body.excludeSources).toEqual(["smartrecruiters"]);
    expect(body.groupSimilar).toBe(false);
  });
  it("/v1/fit asks the same, and never folds an employer's postings", async () => {
    const r = await callApi(handler, "/v1/fit", { method: "POST", body: { resumeText: CV, q: "nurse" } });
    expect(r.status, JSON.stringify(r.body).slice(0, 200)).toBe(200);
    const [body] = boardBodies();
    expect(body.excludeSources).toEqual(["smartrecruiters"]);
    expect(body.groupSimilar).toBe(false);
  });
});

describe("the total's note names the withheld systems only while the board has not said it left them out", () => {
  it("with no echo the clause is kept", async () => {
    const r = await callApi(handler, "/v1/jobs?engine=ranked&q=nurse");
    expect(String((r.body.total as { note: string }).note)).toMatch(WITHHELD_CLAUSE);
    expect(String((r.body.total as { note: string }).note)).toMatch(/federal announcements whose who-may-apply statement is not stored yet/);
  });
  it("when the board echoes excludedSources the clause goes and the federal half stays", async () => {
    echo = true;
    const r = await callApi(handler, "/v1/jobs?engine=ranked&q=nurse");
    const note = String((r.body.total as { note: string }).note);
    expect(note).not.toMatch(WITHHELD_CLAUSE);
    expect(note).toMatch(/Federal announcements whose who-may-apply statement is not stored yet are counted here and not returned\./);
  });
});
