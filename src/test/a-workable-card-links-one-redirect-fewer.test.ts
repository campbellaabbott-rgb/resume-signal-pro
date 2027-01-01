// @vitest-environment node
/**
 * A WORKABLE CARD LINKS ONE REDIRECT FEWER (lane fix/1122-connector-r2, c1).
 *
 * The board stores https://apply.workable.com/j/<code>; Workable answers it
 * with a 301 to the address under the employer's account. The measurement of
 * 2026-11-21 (read from disk, never re-run: fixtures/workable-first-hops-
 * 2026-11-21.json) found that first hop on all 15 Workable rows; 13 ended
 * there with a 200 and 2 redirected again to the employer's own domain. The
 * card now carries the first hop's target, built from the id: one redirect
 * fewer, and nothing more is claimed.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";
import { parseJobId, workableAccountLink } from "../../supabase/functions/agent-mcp/job-link";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

type Hop = { id: string; storedLink: string; firstHopStatus: number; firstHopTarget: string; endsAtFirstHop: boolean; measuredFinalUrl: string };
const FIXTURE = JSON.parse(readFileSync(resolve(__dirname, "fixtures/workable-first-hops-2026-11-21.json"), "utf8")) as { rows: Hop[] };
const FN = resolve(__dirname, "../../supabase/functions/agent-mcp");

describe("the measured rows", () => {
  it("are 15 Workable rows: every first hop a 301, 13 ending there and 2 going on", () => {
    expect(FIXTURE.rows.length).toBe(15);
    expect(FIXTURE.rows.every((r) => r.firstHopStatus === 301 && r.id.startsWith("workable:"))).toBe(true);
    expect(FIXTURE.rows.filter((r) => r.endsAtFirstHop).length).toBe(13);
    expect(FIXTURE.rows.filter((r) => !r.endsAtFirstHop).length).toBe(2);
  });
  it.each(FIXTURE.rows.map((r) => [r.id, r] as const))("%s links to its first hop's target", (_id, r) => {
    expect(workableAccountLink(r.id, r.storedLink)).toBe(r.firstHopTarget);
  });
  it("for the two rows that redirect again, the link is the first hop and never the measured end", () => {
    const on = FIXTURE.rows.filter((r) => !r.endsAtFirstHop);
    for (const r of on) {
      const link = workableAccountLink(r.id, r.storedLink);
      expect(link).toBe(r.firstHopTarget);
      expect(link).not.toBe(r.measuredFinalUrl);
    }
  });
  it("every built link reads back to its id", () => {
    for (const r of FIXTURE.rows) expect(parseJobId(workableAccountLink(r.id, r.storedLink))).toBe(r.id);
  });
});

describe("any other link is answered unchanged", () => {
  it.each([
    ["a custom-domain link", "workable:acme:ABC123", "https://careers.acme.com/j/ABC123"],
    ["a different code", "workable:acme:ABC123", "https://apply.workable.com/j/ZZZ999"],
    ["an upper-case token", "workable:Acme:ABC123", "https://apply.workable.com/j/ABC123"],
    ["an odd token", "workable:acme_co:ABC123", "https://apply.workable.com/j/ABC123"],
    ["a non-Workable id", "greenhouse:acme:1", "https://apply.workable.com/j/ABC123"],
    ["a link already under the account", "workable:acme:ABC123", "https://apply.workable.com/acme/j/ABC123"],
    ["a link with a query", "workable:acme:ABC123", "https://apply.workable.com/j/ABC123?utm=x"],
  ])("%s", (_w, id, link) => {
    expect(workableAccountLink(id, link)).toBe(link);
  });
});

describe("no words claim more than one redirect", () => {
  it("no string in agent-mcp's tools, guide or the helper says 'final link' or 'not a redirect'", () => {
    for (const f of ["index.ts", "job-link.ts"]) {
      const src = readFileSync(resolve(FN, f), "utf8");
      expect(src, f).not.toMatch(/final link|not a redirect/i);
    }
    expect(readFileSync(resolve(__dirname, "../config/mcp-tools.ts"), "utf8")).not.toMatch(/final link|not a redirect/i);
  });
  it("the form reader is handed the stored link; the person is handed the account link", () => {
    const src = readFileSync(resolve(FN, "index.ts"), "utf8");
    expect(src).toMatch(/const storedApplyUrl = text\(j\.applyUrl\);/);
    expect(src).toMatch(/applyUrl: storedApplyUrl === null \? null : workableAccountLink\(id, storedApplyUrl\)/);
    expect(src).toMatch(/readApplicationForm\(\s*\{[^}]*applyUrl: storedApplyUrl \}/);
  });
});

describe("through the shipped handler", () => {
  const ROW = FIXTURE.rows[0];
  const job = { id: ROW.id, source: "workable", token: ROW.id.split(":")[1], company: "Fuse Energy", title: "Engineer", applyUrl: ROW.storedLink };
  let m: KeylessMcp;
  beforeAll(async () => { m = await bootKeylessMcp(); }, 120_000);
  beforeEach(() => {
    m.board = (b) => b.action === "detail"
      ? new Response(JSON.stringify({ job, description: "Engineer for energy systems." }), { status: 200 })
      : new Response(JSON.stringify({ jobs: [job], total: 1, hasMore: false }), { status: 200 });
  });
  const sc = async (name: string, args: Record<string, unknown>) => {
    const r = await m.rpc("tools/call", { name, arguments: args });
    const res = r.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(res.isError, res.content[0].text.slice(0, 300)).not.toBe(true);
    return JSON.parse(res.content[0].text) as Record<string, unknown>;
  };
  it("a search card carries the account link", async () => {
    const out = await sc("search_jobs", { query: "engineer" });
    expect((out.jobs as Array<{ applyUrl: string }>)[0].applyUrl).toBe(ROW.firstHopTarget);
  });
  it("get_job carries the account link", async () => {
    const out = await sc("get_job", { id: ROW.id });
    expect(JSON.stringify(out)).toContain(ROW.firstHopTarget);
    expect(JSON.stringify(out)).not.toContain(`"${ROW.storedLink}"`);
  });
  it("apply_myself hands the person the account link", async () => {
    const out = await sc("apply_myself", { id: ROW.id });
    expect(out.applyUrl).toBe(ROW.firstHopTarget);
  });
});
