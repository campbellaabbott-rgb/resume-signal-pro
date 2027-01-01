// @vitest-environment node
/**
 * ONE JOB ID SENT UNDER THE OTHER TOOL'S NAME IS READ, AND A CALL THAT
 * ANSWERS TODAY STILL ANSWERS (lane fix/1122-connector-r2, N2).
 *
 * get_jobs takes ids and get_job takes id. An agent that sent get_jobs {id}
 * was told "ids is required" and gave up on a posting it held. The other
 * tool's name is now read as the one meant and said back (argumentsRead,
 * counted corrected); two ids sent to get_job are refused naming get_jobs,
 * before anything is counted. A call that sent both names answers exactly as
 * it does today, the extra name said not applied (D3).
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const X = "greenhouse:acme:1";
const Y = "greenhouse:acme:2";
const Z = "greenhouse:acme:3";
const LINK_Y = `https://resumebooster.work/jobs?job=${encodeURIComponent(Y)}`;
const job = (id: string) => ({ id, source: "greenhouse", token: "acme", company: "Acme", title: `Nurse ${id.split(":")[2]}`, applyUrl: `https://boards.greenhouse.io/acme/jobs/${id.split(":")[2]}` });

let m: KeylessMcp;
beforeAll(async () => { m = await bootKeylessMcp(); }, 120_000);
beforeEach(() => {
  m.rpcs.length = 0;
  m.boardCalls.length = 0;
  m.board = (b) => {
    if (b.action === "detail") return new Response(JSON.stringify({ job: job(String(b.id)), description: "Nurse." }), { status: 200 });
    if (b.action === "open" || Array.isArray(b.ids)) {
      const ids = (b.ids as string[]) ?? [];
      return new Response(JSON.stringify({ open: ids, closed: [], unknown: [], results: ids.map((id) => ({ id, open: true })) }), { status: 200 });
    }
    return new Response(JSON.stringify({ jobs: [], total: 0, hasMore: false }), { status: 200 });
  };
});
const call = async (name: string, args: Record<string, unknown>) => {
  const r = await m.rpc("tools/call", { name, arguments: args });
  // A call sent a name it does not take opens with the notApplied line (D3);
  // the answer's fields are its structuredContent.
  const res = r.result as { isError?: boolean; content: Array<{ text: string }>; structuredContent?: Record<string, unknown> };
  const text = res.content.map((c) => c.text).join("\n");
  let body: Record<string, unknown> = res.structuredContent ?? {};
  if (!res.structuredContent) try { body = JSON.parse(res.content[0].text) as Record<string, unknown>; } catch { /* an error line */ }
  return { isError: res.isError === true, text, body };
};
const outcome = () => m.rpcs.filter((r) => r.name === "mcp_count_call").map((r) => r.args.p_outcome);
const detailIds = () => m.boardCalls.filter((b) => b.action === "detail").map((b) => b.id);
const ids = (body: Record<string, unknown>) => ((body.jobs ?? []) as Array<{ id: string }>).map((j) => j.id);

describe("get_jobs reads one id sent under another name", () => {
  it.each([["id"], ["job_id"], ["url"]])("get_jobs {%s: x} reads ids [x], says argumentsRead, and is counted corrected", async (name) => {
    const r = await call("get_jobs", { [name]: X });
    expect(r.isError, r.text.slice(0, 300)).toBe(false);
    expect(detailIds()).toEqual([X]);
    expect(ids(r.body)).toEqual([X]);
    expect((r.body.argumentsRead as Record<string, string>)[name]).toBe("ids");
    expect(outcome()).toEqual(["corrected"]);
  });
  it("get_jobs {id: x, url: y} reads ids [x, y]", async () => {
    const r = await call("get_jobs", { id: X, url: LINK_Y });
    expect(r.isError, r.text.slice(0, 300)).toBe(false);
    expect(detailIds().sort()).toEqual([X, Y]);
    expect(ids(r.body).sort()).toEqual([X, Y]);
  });
  it("check_jobs_open {url: x} reads ids [x]", async () => {
    const r = await call("check_jobs_open", { url: X });
    expect(r.isError, r.text.slice(0, 300)).toBe(false);
    expect((r.body.argumentsRead as Record<string, string>).url).toBe("ids");
    expect(JSON.stringify(r.body)).toContain(X);
    expect(outcome()).toEqual(["corrected"]);
  });
});

describe("get_job reads one id sent as a list", () => {
  it.each([["ids"], ["job_ids"]])("get_job {%s: [x]} reads id x", async (name) => {
    const r = await call("get_job", { [name]: [X] });
    expect(r.isError, r.text.slice(0, 300)).toBe(false);
    expect(detailIds()).toEqual([X]);
    expect(r.body.id).toBe(X);
    expect((r.body.argumentsRead as Record<string, string>)[name]).toBe("id");
    expect(outcome()).toEqual(["corrected"]);
  });
  it("get_job {ids: [x, y]} is refused naming get_jobs, and nothing is counted against the allowance", async () => {
    const r = await call("get_job", { ids: [X, Y] });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/get_job takes one id; get_jobs takes up to 10\./);
    expect(r.text).toMatch(/send the list to get_jobs as ids/);
    expect(m.rpcs.filter((x) => x.name === "mcp_anon_check_v2")).toEqual([]);
    expect(m.boardCalls).toEqual([]);
  });
});

describe("the three calls that answer today still answer, the extra name said not applied", () => {
  it("get_jobs {ids: [a, b], id: c} answers a and b, ignoredArguments ['id']", async () => {
    const r = await call("get_jobs", { ids: [X, Y], id: Z });
    expect(ids(r.body).sort()).toEqual([X, Y]);
    expect(r.body.ignoredArguments).toEqual(["id"]);
    expect((r.body.notApplied as string[])[0]).toMatch(/"id" was not applied: get_jobs was sent ids\./);
  });
  it("get_job {id: x, ids: [y]} answers x, ignoredArguments ['ids']", async () => {
    const r = await call("get_job", { id: X, ids: [Y] });
    expect(r.body.id).toBe(X);
    expect(r.body.ignoredArguments).toEqual(["ids"]);
  });
  it("get_jobs {ids: [a], url: u} answers a, ignoredArguments ['url']", async () => {
    const r = await call("get_jobs", { ids: [X], url: LINK_Y });
    expect(ids(r.body)).toEqual([X]);
    expect(r.body.ignoredArguments).toEqual(["url"]);
  });
});
