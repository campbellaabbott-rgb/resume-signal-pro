// @vitest-environment node
/**
 * AN iCIMS CARD TELLS THE AGENT TO HAND THE PERSON THE LINK (lane
 * fix/1122-connector-r2, c2).
 *
 * iCIMS career sites on *.icims.com ask automated readers not to open their
 * pages, so an agent that opens the link to check it gets nothing and may
 * tell the person the posting is gone. A card on such a host now says to give
 * the person applyUrl. A custom-domain iCIMS site and every other system say
 * nothing. The tool listing does not grow.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const OPEN_YOURSELF = "This employer's career site asks automated readers not to open its pages: give the person applyUrl to open in their own browser.";
const ICIMS = { id: "icims:acme:1234", source: "icims", token: "acme", company: "Acme", title: "Nurse", applyUrl: "https://careers-acme.icims.com/jobs/1234/nurse/job" };
const CUSTOM = { id: "icims:beta:77", source: "icims", token: "beta", company: "Beta", title: "Nurse", applyUrl: "https://jobs.beta.com/jobs/77/nurse/job" };
const OTHER = { id: "greenhouse:acme:1", source: "greenhouse", token: "acme", company: "Acme", title: "Nurse", applyUrl: "https://boards.greenhouse.io/acme/jobs/1" };
const LOOKALIKE = { id: "greenhouse:acme:2", source: "greenhouse", token: "acme", company: "Acme", title: "Nurse", applyUrl: "https://careers-acme.icims.com/jobs/2/job" };

let m: KeylessMcp;
let detail: Record<string, unknown> = ICIMS;
beforeAll(async () => { m = await bootKeylessMcp(); }, 120_000);
beforeEach(() => {
  m.board = (b) => b.action === "detail"
    ? new Response(JSON.stringify({ job: detail, description: "Nurse for patient care." }), { status: 200 })
    : new Response(JSON.stringify({ jobs: [ICIMS, CUSTOM, OTHER, LOOKALIKE], total: 4, hasMore: false }), { status: 200 });
});
const sc = async (name: string, args: Record<string, unknown>) => {
  const r = await m.rpc("tools/call", { name, arguments: args });
  const res = r.result as { isError?: boolean; content: Array<{ text: string }> };
  expect(res.isError, res.content[0].text.slice(0, 300)).not.toBe(true);
  return JSON.parse(res.content[0].text) as Record<string, unknown>;
};

describe("openYourself", () => {
  it("rides only on an iCIMS card whose link is on *.icims.com", async () => {
    const jobs = (await sc("search_jobs", { query: "nurse" })).jobs as Array<Record<string, unknown>>;
    const by = Object.fromEntries(jobs.map((j) => [j.id, j]));
    expect(by[ICIMS.id].openYourself).toBe(OPEN_YOURSELF);
    expect(by[ICIMS.id].applyUrl).toBe(ICIMS.applyUrl);
    expect(by[CUSTOM.id]).not.toHaveProperty("openYourself");
    expect(by[OTHER.id]).not.toHaveProperty("openYourself");
    expect(by[LOOKALIKE.id]).not.toHaveProperty("openYourself");
  });
  it("apply_myself carries it for the iCIMS posting, and not for another", async () => {
    detail = ICIMS;
    expect((await sc("apply_myself", { id: ICIMS.id })).openYourself).toBe(OPEN_YOURSELF);
    detail = OTHER;
    expect(await sc("apply_myself", { id: OTHER.id })).not.toHaveProperty("openYourself");
    detail = ICIMS;
  });
  it("the guide names it", async () => {
    const r = await m.rpc("resources/read", { uri: "resumebooster://guide" });
    const text = JSON.stringify(r.result);
    expect(text).toMatch(/`openYourself` on a card means the employer's career site asks automated readers not to open its pages/);
  });
  it("the tool listing does not carry it", async () => {
    const r = await m.rpc("tools/list", {});
    expect(JSON.stringify(r.result)).not.toContain("openYourself");
  });
});
