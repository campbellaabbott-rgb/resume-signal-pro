// @vitest-environment node
/**
 * A FIT ROW CARRIES THE CALLER'S EDITION IN ITS LINKS (lane
 * fix/1122-connector-r2, N7).
 *
 * fit_resume built its rows with the shared keyed context, so a Claude
 * caller's rows carried the other edition's siteUrl tag while its search
 * cards carried Claude's. The scorer is a stub: no model call.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const KEY = { authorization: "Bearer rb_live_harness_key" };
/** In Anthropic's published egress range: the Claude edition. */
const CLAUDE_ADDR = "160.79.105.10";
const CV = "Registered nurse with eight years on acute medical wards, IV therapy, patient assessment and discharge planning. ".repeat(3);
const ROWS = [
  { id: "greenhouse:acme:1", source: "greenhouse", token: "acme", company: "Acme", title: "Nurse" },
  { id: "lever:acme:c7cedda0-0650-4d31-8f36-a279ef6cba12", source: "lever", token: "acme", company: "Acme", title: "Charge Nurse" },
];
let m: KeylessMcp;
beforeAll(async () => {
  m = await bootKeylessMcp();
  const inner = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (String(url).endsWith("/functions/v1/job-fit")) {
      const ids = (JSON.parse(String(init?.body ?? "{}")) as { ids: string[] }).ids;
      return new Response(JSON.stringify({ fits: Object.fromEntries(ids.map((id) => [id, 60])), matched: {}, missing: {} }), { status: 200 });
    }
    return inner(url, init);
  }) as typeof fetch;
}, 120_000);
beforeEach(() => {
  m.answers.api_key_check = { data: { is_allowed: true, deny_reason: "", api_key_id: "key-1", key_tier: "builder", rate_limit: 60, rate_used: 1, quota_limit: 1000, quota_used: 1 }, error: null };
  m.board = () => new Response(JSON.stringify({ jobs: ROWS, total: 2, hasMore: false }), { status: 200 });
});
const rows = async (name: string, args: Record<string, unknown>, address: string) => {
  const r = await m.rpc("tools/call", { name, arguments: args }, { ...KEY, "x-forwarded-for": address });
  const res = r.result as { isError?: boolean; content: Array<{ text: string }> };
  expect(res.isError, res.content[0].text.slice(0, 300)).not.toBe(true);
  return (JSON.parse(res.content[0].text) as { jobs: Array<Record<string, unknown>> }).jobs;
};

describe("fit_resume rows", () => {
  it("a Claude caller's fit rows carry the Claude edition's siteUrl and applyForm, as its search cards do", async () => {
    const fit = await rows("fit_resume", { resumeText: CV, query: "nurse" }, CLAUDE_ADDR);
    const cards = await rows("search_jobs", { query: "nurse" }, CLAUDE_ADDR);
    expect(fit.length).toBe(2);
    for (const row of fit) {
      expect(String(row.siteUrl)).toContain("utm_content=claude");
      const card = cards.find((c) => c.id === row.id)!;
      expect(row.siteUrl).toBe(card.siteUrl);
      expect(row.applyForm).toBe(card.applyForm);
      expect(row.applyForm).toBe(true);
    }
  });
  it("any other caller's rows carry the other edition's tag", async () => {
    const fit = await rows("fit_resume", { resumeText: CV, query: "nurse" }, "203.0.113.7");
    for (const row of fit) expect(String(row.siteUrl)).toContain("utm_content=other");
  });
});
