// @vitest-environment node
/**
 * A COUNTRY NAME WITH A COMMA TAKES ONE OF FIVE PLACES ON /v1 (lane
 * fix/1122-connector-r2, a7).
 *
 * /v1 counted comma pieces against the cap of five before the country table
 * read them, so "Korea, Republic of" took two places, and six spellings of
 * one country were refused as six countries. The cap is now countryArg's: the
 * countries read, never the pieces.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ALLOWED, RecordingDb, callApi, loadPublicApi, useDb, type Fetched } from "./helpers/public-api-harness";
import type { EdgeHandler } from "./helpers/edge-harness";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

let handler: EdgeHandler;
let fetched: Fetched[];
let db: RecordingDb;
beforeAll(async () => {
  ({ handler, fetched } = await loadPublicApi((f) =>
    f.url.endsWith("/functions/v1/job-board")
      ? new Response(JSON.stringify({ jobs: [], total: 0, hasMore: false }), { status: 200 })
      : new Response("{}", { status: 404 })));
}, 120_000);
beforeEach(() => {
  fetched.length = 0;
  db = new RecordingDb();
  db.rpcs.api_key_check = () => ({ data: { ...ALLOWED, key_tier: "builder" }, error: null });
  db.rpcs.v1_withheld_company_tokens = () => ({ data: [], error: null });
  useDb(db);
});
const q = (country: string, extra = "") => `/v1/jobs?country=${encodeURIComponent(country)}${extra}`;
const boundCountries = () => db.queriesOf("job_board_postings").flat().filter(([, a]) => (a as unknown[])[0] === "country").map(([, a]) => (a as unknown[])[1]);

describe("/v1 caps countries, never comma pieces", () => {
  it("'Korea, Republic of' plus four other countries answers 200 and binds five codes", async () => {
    const r = await callApi(handler, q("Korea, Republic of,DE,FR,ES,IT"));
    expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBe(200);
    expect(JSON.stringify(boundCountries())).toContain(JSON.stringify(["KR", "DE", "FR", "ES", "IT"]));
    expect((r.body.disclosures as Record<string, unknown>).countryRead).toEqual({ read: { "Korea, Republic of": "KR" } });
  });
  it("the same five on engine=ranked reach the board as five codes", async () => {
    const r = await callApi(handler, q("Korea, Republic of,DE,FR,ES,IT", "&engine=ranked&q=nurse"));
    expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBe(200);
    const body = fetched.find((f) => f.url.endsWith("/functions/v1/job-board"))?.body as Record<string, unknown>;
    expect(body.country).toBe("KR,DE,FR,ES,IT");
  });
  it("six spellings of Ireland answer 200 bound to IE alone", async () => {
    const r = await callApi(handler, q("Ireland,IE,IRL,Eire,Éire,Republic of Ireland"));
    expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBe(200);
    const bound = boundCountries();
    expect(bound.length).toBeGreaterThan(0);
    for (const b of bound) expect([b].flat()).toEqual(["IE"]);
  });
  it("six distinct countries still answer 400 with countryArg's words", async () => {
    const r = await callApi(handler, q("IE,DE,FR,ES,IT,PT"));
    expect(r.status).toBe(400);
    expect((r.body.error as { message: string }).message).toMatch(/country names 6 countries; one search takes up to 5\./);
    expect(boundCountries()).toEqual([]);
  });
  it("every other list filter keeps its own cap of comma pieces", async () => {
    const r = await callApi(handler, "/v1/jobs?company_token=a,b,c,d,e,f,g,h,i,j,k,l,m,n,o,p,q,r,s,t,u,v,w,x,y,z");
    expect(r.status).toBe(400);
    expect((r.body.error as { message: string }).message).toMatch(/company_token accepts at most \d+ comma-separated values/);
  });
});
