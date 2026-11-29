// @vitest-environment node
/**
 * AN iCIMS CARD TELLS THE AGENT TO HAND THE PERSON THE LINK (lane
 * fix/1122-connector-r2, c2).
 *
 * iCIMS career sites on *.icims.com ask automated readers not to open their
 * pages, so an agent that opens the link to check it gets nothing and may
 * tell the person the posting is gone. An answer that holds a card on such a
 * host now says, once and naming the host, to give the person applyUrl; no
 * card carries the sentence, so a page of ten iCIMS cards stays inside the
 * slim page's 8 KB. An answer with only custom-domain iCIMS sites or other
 * systems says nothing. The tool listing does not grow.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const OPEN_YOURSELF = "Cards linking to *.icims.com: those sites ask automated readers to stay out, so give the person applyUrl to open it themselves.";
const ICIMS = { id: "icims:acme:1234", source: "icims", token: "acme", company: "Acme", title: "Nurse", applyUrl: "https://careers-acme.icims.com/jobs/1234/nurse/job" };
const ICIMS2 = { id: "icims:acme:1235", source: "icims", token: "acme", company: "Acme", title: "Nurse", applyUrl: "https://careers-acme.icims.com/jobs/1235/nurse/job" };
const CUSTOM = { id: "icims:beta:77", source: "icims", token: "beta", company: "Beta", title: "Nurse", applyUrl: "https://jobs.beta.com/jobs/77/nurse/job" };
const OTHER = { id: "greenhouse:acme:1", source: "greenhouse", token: "acme", company: "Acme", title: "Nurse", applyUrl: "https://boards.greenhouse.io/acme/jobs/1" };
const LOOKALIKE = { id: "greenhouse:acme:2", source: "greenhouse", token: "acme", company: "Acme", title: "Nurse", applyUrl: "https://careers-acme.icims.com/jobs/2/job" };

let m: KeylessMcp;
let page: Array<Record<string, unknown>> = [];
let details: Record<string, Record<string, unknown>> = {};
beforeAll(async () => { m = await bootKeylessMcp(); }, 120_000);
beforeEach(() => {
  page = [ICIMS, ICIMS2, CUSTOM, OTHER, LOOKALIKE];
  details = Object.fromEntries([ICIMS, ICIMS2, CUSTOM, OTHER, LOOKALIKE].map((j) => [j.id, j]));
  m.board = (b) => b.action === "detail"
    ? new Response(JSON.stringify({ job: details[String(b.id)] ?? ICIMS, description: "Nurse for patient care." }), { status: 200 })
    : new Response(JSON.stringify({ jobs: page, total: page.length, hasMore: false }), { status: 200 });
});
const sc = async (name: string, args: Record<string, unknown>) => {
  const r = await m.rpc("tools/call", { name, arguments: args });
  const res = r.result as { isError?: boolean; content: Array<{ text: string }> };
  expect(res.isError, res.content[0].text.slice(0, 300)).not.toBe(true);
  return { body: JSON.parse(res.content[0].text) as Record<string, unknown>, text: res.content[0].text };
};
const cardsOf = (body: Record<string, unknown>) => body.jobs as Array<Record<string, unknown>>;

describe("openYourself", () => {
  it("is said once on a search page that holds an iCIMS card on *.icims.com, and on no card", async () => {
    const { body, text } = await sc("search_jobs", { query: "nurse" });
    expect(body.openYourself).toBe(OPEN_YOURSELF);
    expect(text.split('"openYourself"')).toHaveLength(2);
    for (const c of cardsOf(body)) expect(c, String(c.id)).not.toHaveProperty("openYourself");
    expect(cardsOf(body).find((c) => c.id === ICIMS.id)!.applyUrl).toBe(ICIMS.applyUrl);
  });
  it("is not said on a page whose only iCIMS cards are on their own domain, or whose cards are another system's", async () => {
    page = [CUSTOM, OTHER, LOOKALIKE];
    const { body } = await sc("search_jobs", { query: "nurse" });
    expect(cardsOf(body)).toHaveLength(3);
    expect(body).not.toHaveProperty("openYourself");
    for (const c of cardsOf(body)) expect(c, String(c.id)).not.toHaveProperty("openYourself");
  });
  it("get_job says it for the iCIMS posting, and not for another", async () => {
    expect((await sc("get_job", { id: ICIMS.id })).body.openYourself).toBe(OPEN_YOURSELF);
    expect((await sc("get_job", { id: CUSTOM.id })).body).not.toHaveProperty("openYourself");
    expect((await sc("get_job", { id: OTHER.id })).body).not.toHaveProperty("openYourself");
  });
  it("get_jobs says it once for the answer, and on no card", async () => {
    const { body, text } = await sc("get_jobs", { ids: [ICIMS.id, OTHER.id, ICIMS2.id] });
    expect(body.openYourself).toBe(OPEN_YOURSELF);
    expect(text.split('"openYourself"')).toHaveLength(2);
    expect(cardsOf(body)).toHaveLength(3);
    for (const c of cardsOf(body)) expect(c, String(c.id)).not.toHaveProperty("openYourself");
    expect((await sc("get_jobs", { ids: [OTHER.id, CUSTOM.id] })).body).not.toHaveProperty("openYourself");
  });
  it("apply_myself carries it for the iCIMS posting, and not for another", async () => {
    expect((await sc("apply_myself", { id: ICIMS.id })).body.openYourself).toBe(OPEN_YOURSELF);
    expect((await sc("apply_myself", { id: OTHER.id })).body).not.toHaveProperty("openYourself");
  });
  it("the guide names it", async () => {
    const r = await m.rpc("resources/read", { uri: "resumebooster://guide" });
    const text = JSON.stringify(r.result);
    expect(text).toMatch(/`openYourself` on an answer names the cards whose career site asks automated readers not to open its pages \(those linking to \*\.icims\.com\)/);
  });
  it("the tool listing does not carry it", async () => {
    const r = await m.rpc("tools/list", {});
    expect(JSON.stringify(r.result)).not.toContain("openYourself");
  });
});
